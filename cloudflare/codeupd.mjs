/* DigiFlix self-host — admin code updater (ADDITIVE).
 *
 * WHAT IT DOES
 * Lets the owner edit the site's own files from the Admin panel — draft, preview,
 * publish, rollback — without GitHub and without a redeploy, after the first
 * upload. Published files are stored in D1 and served instead of the uploaded
 * asset; the uploaded asset stays as the fallback and as the "base" version.
 *
 * SAFETY RULES OBEYED
 *  - Nothing in the original worker is edited. This module is only reachable
 *    through the new routes /admin/code and /api/admin/code/*.
 *  - Every route requires an existing, unexpired session whose user role is
 *    "owner" and whose account is not banned — the same tests the site applies
 *    (isOwner + the banned gate). No existing auth or admin check is relaxed,
 *    replaced or bypassed.
 *  - Non-GET requests need the site's own CSRF header (x-dfx: 1) and a
 *    same-origin Origin, exactly like the rest of the API (worker.mjs:2609).
 *  - worker.mjs is NOT editable from the browser: a bad edit there would take
 *    the whole site down and could not be rolled back from the site itself.
 *  - Every action is written to the existing audit table.
 *  - Tables are created with CREATE TABLE IF NOT EXISTS only (additive). If they
 *    do not exist yet, every read fails soft and the site behaves exactly as
 *    v16.49 does today.
 */
import { ADMIN_CODE_HTML } from "./admin-code-page.mjs";

const MAX_BYTES = 512 * 1024;

/* Files the owner may edit from the Admin panel (the real files in site/).
   v/v_cvdet.js is listed even though the package did not include it: build.py
   generates it, and the owner can paste it in from the panel if it is missing. */
const EDITABLE = [
  "index.html",
  "styles.css",
  "live.css",
  "theme.js",
  "app.js",
  "sw.js",
  "contact.html",
  "privacy.html",
  "refund.html",
  "terms.html",
  "v/qrgen.js",
  "v/v_ann.js",
  "v/v_cfg.js",
  "v/v_core.js",
  "v/v_cvdet.js",
  "v/v_demo.js",
  "v/v_direct.js",
  "v/v_escrow.js",
  "v/v_extra.js",
  "v/v_fast.js",
  "v/v_fbank.js",
  "v/v_money.js",
  "v/v_notif.js",
  "v/v_owner.js",
  "v/v_safety.js",
  "v/v_sell.js",
  "v/v_sus.js",
  "v/v_trade.js",
];
const EDITABLE_SET = new Set(EDITABLE);

const DDL = [
  "CREATE TABLE IF NOT EXISTS code_files(path TEXT PRIMARY KEY, content TEXT, bytes INTEGER, draft TEXT, draft_at INTEGER, draft_by TEXT, pub_ver INTEGER DEFAULT 0, pub_at INTEGER, pub_by TEXT, updated_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS code_versions(id INTEGER PRIMARY KEY AUTOINCREMENT, ver INTEGER, path TEXT, content TEXT, bytes INTEGER, note TEXT, by_user TEXT, created_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS code_meta(k TEXT PRIMARY KEY, v TEXT)",
];

/* ------------------------------------------------------------------ helpers */

const now = () => Date.now();

function J(d, s = 200, h = {}) {
  return new Response(JSON.stringify(d), {
    status: s,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...h },
  });
}

function notFound() {
  return new Response("Not found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

function cookie(req, name) {
  const c = req.headers.get("cookie") || "";
  for (const p of c.split(/;\s*/)) {
    const i = p.indexOf("=");
    if (i > 0 && p.slice(0, i) === name) return decodeURIComponent(p.slice(i + 1));
  }
  return null;
}

async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function ctype(p) {
  if (/\.css$/i.test(p)) return "text/css; charset=utf-8";
  if (/\.html?$/i.test(p)) return "text/html; charset=utf-8";
  if (/\.json$/i.test(p)) return "application/json; charset=utf-8";
  if (/\.svg$/i.test(p)) return "image/svg+xml";
  return "text/javascript; charset=utf-8";
}

/* The site's own admin test, plus the site's own banned gate:
   live session -> user role must be "owner" and the account must not be banned. */
async function ownerUser(req, env) {
  try {
    const t = cookie(req, "dfx_s");
    if (!t) return null;
    const h = await sha(t);
    const r = await env.DB.prepare(
      "SELECT u.id, u.email, u.role, u.banned FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>?"
    )
      .bind(h, now())
      .first();
    if (!r) return null;
    if (r.role !== "owner") return null;
    if (Number(r.banned || 0) !== 0) return null;
    return r;
  } catch (e) {
    return null;
  }
}

/* Mirrors the site's own CSRF rule (worker.mjs:2609). */
function csrfCheck(req, url) {
  if (req.method === "GET" || req.method === "HEAD") return null;
  const o = req.headers.get("origin");
  if (o && o !== url.origin) return J({ error: "Bad origin" }, 403);
  if (req.headers.get("x-dfx") !== "1") return J({ error: "Bad request" }, 400);
  return null;
}

async function audit(env, u, action, target, detail) {
  try {
    await env.DB.prepare("INSERT INTO audit(actor,action,target,detail,created_at) VALUES(?,?,?,?,?)")
      .bind((u && u.id) || "", action, String(target || ""), detail ? JSON.stringify(detail).slice(0, 2000) : null, now())
      .run();
  } catch (e) {
    console.log("codeupd audit", e && e.message);
  }
}

let _ddlAt = 0;
async function ensureCode(env) {
  if (_ddlAt && now() - _ddlAt < 600000) return;
  for (const q of DDL) {
    try {
      await env.DB.prepare(q).run();
    } catch (e) {
      console.log("codeupd ddl", e && e.message);
    }
  }
  _ddlAt = now();
}

/* ------------------------------------------------- published-code overrides */

let _cv = { v: 0, at: 0 };
const _rows = new Map();

async function codeVer(env) {
  const t = now();
  if (t - _cv.at < 8000) return _cv.v;
  let v = 0;
  try {
    const r = await env.DB.prepare("SELECT v FROM code_meta WHERE k='code_ver'").first();
    v = Number((r && r.v) || 0) || 0;
  } catch (e) {
    v = 0;
  }
  if (v !== _cv.v) _rows.clear();
  _cv = { v, at: t };
  return v;
}

async function publishedRow(env, path) {
  const ver = await codeVer(env);
  if (!ver) return null;
  if (_rows.has(path)) return _rows.get(path);
  let row = null;
  try {
    const r = await env.DB.prepare("SELECT content, pub_ver FROM code_files WHERE path=? AND pub_ver>0").bind(path).first();
    if (r && typeof r.content === "string") row = { content: r.content, ver: Number(r.pub_ver) || 0 };
  } catch (e) {
    /* table not created yet -> behave exactly like v16.49 */
  }
  _rows.set(path, row);
  return row;
}

/* Wraps the ASSETS binding: a published override wins, everything else is the
   uploaded file, untouched. */
export function assetsShim(env) {
  return {
    async fetch(input, init) {
      try {
        const u = input instanceof Request ? new URL(input.url) : new URL(String(input));
        const p = u.pathname.replace(/^\/+/, "");
        if (EDITABLE_SET.has(p)) {
          const row = await publishedRow(env, p);
          if (row) {
            return new Response(row.content, {
              status: 200,
              headers: {
                "content-type": ctype(p),
                "cache-control": "no-cache",
                "x-content-type-options": "nosniff",
              },
            });
          }
        }
      } catch (e) {
        console.log("codeupd asset", e && e.message);
      }
      return env.ASSETS.fetch(input, init);
    },
  };
}

/* Re-stamps ?v= on <script>/<link> URLs of a published index.html so returning
   visitors do not keep the old 1-year-cached file. No-op when code_ver is 0. */
export async function restampHtml(res, env, url) {
  try {
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (!ct.includes("text/html") || res.status !== 200) return res;
    const ver = await codeVer(env);
    if (!ver) return res;
    const text = await res.text();
    const out = text.replace(/(\s(?:src|href)=")([^"?#]+)\?v=[^"#]*(")/g, (m, a, p, b) => a + p + "?v=" + ver + b);
    if (out === text) return res;
    const h = new Headers(res.headers);
    h.delete("content-length");
    h.delete("content-encoding");
    h.delete("etag");
    return new Response(out, { status: res.status, statusText: res.statusText, headers: h });
  } catch (e) {
    return res;
  }
}

/* --------------------------------------------------------------- the routes */

async function readAsset(env, url, path) {
  try {
    const r = await env.ASSETS.fetch(new Request(new URL("/" + path, url.origin), { method: "GET" }));
    if (!r || r.status !== 200) return null;
    return await r.text();
  } catch (e) {
    return null;
  }
}

export async function handleCodeAdmin(req, env, ctx, url) {
  const p = url.pathname;
  const M = req.method;

  /* The editor page itself. Owner only; anyone else gets a plain 404 so the
     page's existence is not advertised. */
  if (p === "/admin/code") {
    if (M !== "GET" && M !== "HEAD") return J({ error: "Method not allowed" }, 405);
    const u = await ownerUser(req, env);
    if (!u) return notFound();
    return new Response(ADMIN_CODE_HTML, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
        "x-frame-options": "DENY",
      },
    });
  }

  const bad = csrfCheck(req, url);
  if (bad) return bad;

  const u = await ownerUser(req, env);
  if (!u) return J({ error: "Not found" }, 404);

  await ensureCode(env);

  const sub = p.slice("/api/admin/code/".length).replace(/\/+$/, "");

  try {
    /* ---- list of editable files + their state ---- */
    if (sub === "files" && M === "GET") {
      const r = await env.DB.prepare(
        "SELECT path, bytes, draft_at, pub_ver, pub_at, (draft IS NOT NULL) AS has_draft FROM code_files"
      ).all();
      const by = new Map(((r && r.results) || []).map((x) => [x.path, x]));
      const ver = await codeVer(env);
      return J({
        code_ver: ver,
        files: EDITABLE.map((path) => {
          const x = by.get(path) || {};
          return {
            path,
            has_draft: !!x.has_draft,
            draft_at: x.draft_at || 0,
            pub_ver: x.pub_ver || 0,
            pub_at: x.pub_at || 0,
            bytes: x.bytes || 0,
          };
        }),
      });
    }

    /* ---- one file: uploaded base + draft + published ---- */
    if (sub === "file" && M === "GET") {
      const path = String(url.searchParams.get("path") || "");
      if (!EDITABLE_SET.has(path)) return J({ error: "Not an editable file" }, 400);
      const base = await readAsset(env, url, path);
      const r = await env.DB.prepare("SELECT content, draft, pub_ver, pub_at, bytes FROM code_files WHERE path=?")
        .bind(path)
        .first();
      return J({
        path,
        base,
        draft: r && typeof r.draft === "string" ? r.draft : null,
        published: r && typeof r.content === "string" ? r.content : null,
        pub_ver: (r && r.pub_ver) || 0,
        pub_at: (r && r.pub_at) || 0,
        bytes: (r && r.bytes) || 0,
      });
    }

    /* ---- raw file body (used by the preview page) ---- */
    if (sub === "raw" && M === "GET") {
      const path = String(url.searchParams.get("path") || "");
      const which = String(url.searchParams.get("which") || "published");
      if (!EDITABLE_SET.has(path)) return notFound();
      let text = null;
      if (which === "base") {
        text = await readAsset(env, url, path);
      } else {
        const r = await env.DB.prepare("SELECT content, draft FROM code_files WHERE path=?").bind(path).first();
        if (r) {
          if (which === "draft") text = typeof r.draft === "string" ? r.draft : null;
          else text = typeof r.content === "string" ? r.content : null;
        }
        if (text === null && which !== "draft") text = await readAsset(env, url, path);
      }
      if (text === null) return notFound();
      return new Response(text, {
        status: 200,
        headers: { "content-type": ctype(path), "cache-control": "no-store", "x-content-type-options": "nosniff" },
      });
    }

    /* ---- preview: index.html with every asset pointed at draft-or-published ---- */
    if (sub === "preview" && M === "GET") {
      const r = await env.DB.prepare("SELECT content, draft FROM code_files WHERE path='index.html'").first();
      let html = null;
      if (r && typeof r.draft === "string") html = r.draft;
      else if (r && typeof r.content === "string") html = r.content;
      if (html === null) html = await readAsset(env, url, "index.html");
      if (html === null) return new Response("index.html not found", { status: 404 });
      const dr = await env.DB.prepare("SELECT path FROM code_files WHERE draft IS NOT NULL").all();
      const drafts = new Set(((dr && dr.results) || []).map((x) => x.path));
      const ts = now();
      html = html.replace(/(\s(?:src|href)=")([^"?#]+)(\?[^"#]*)?(")/g, (m, a, pth, q, b) => {
        if (/^[a-z]+:\/\//i.test(pth) || pth.startsWith("//")) return m;
        const clean = pth.replace(/^\.?\//, "");
        if (EDITABLE_SET.has(clean)) {
          const which = drafts.has(clean) ? "draft" : "published";
          return a + "/api/admin/code/raw?path=" + encodeURIComponent(clean) + "&which=" + which + "&pv=" + ts + b;
        }
        return a + "/" + clean + (q || "") + b;
      });
      return new Response(html, {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer",
          "x-frame-options": "SAMEORIGIN",
          "content-security-policy": "frame-ancestors 'self'",
        },
      });
    }

    /* ---- version history for one file ---- */
    if (sub === "versions" && M === "GET") {
      const path = String(url.searchParams.get("path") || "");
      if (!EDITABLE_SET.has(path)) return J({ error: "Not an editable file" }, 400);
      const r = await env.DB.prepare(
        "SELECT id, ver, bytes, note, by_user, created_at FROM code_versions WHERE path=? ORDER BY id DESC LIMIT 50"
      )
        .bind(path)
        .all();
      return J({ path, versions: (r && r.results) || [] });
    }

    /* ---- save a draft ---- */
    if (sub === "draft" && M === "POST") {
      const x = await req.json().catch(() => ({}));
      const path = String(x.path || "");
      if (!EDITABLE_SET.has(path)) return J({ error: "Not an editable file" }, 400);
      const content = typeof x.content === "string" ? x.content : "";
      const bytes = new TextEncoder().encode(content).length;
      if (bytes > MAX_BYTES) return J({ error: "File too large (max " + Math.round(MAX_BYTES / 1024) + " KB)" }, 413);
      const t = now();
      await env.DB.prepare(
        "INSERT INTO code_files(path, draft, draft_at, draft_by, bytes, updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET draft=excluded.draft, draft_at=excluded.draft_at, draft_by=excluded.draft_by, bytes=excluded.bytes, updated_at=excluded.updated_at"
      )
        .bind(path, content, t, u.email || u.id, bytes, t)
        .run();
      await audit(env, u, "code_draft", path, { bytes });
      return J({ ok: true, path, bytes, draft_at: t });
    }

    /* ---- throw a draft away ---- */
    if (sub === "discard" && M === "POST") {
      const x = await req.json().catch(() => ({}));
      const path = String(x.path || "");
      if (!EDITABLE_SET.has(path)) return J({ error: "Not an editable file" }, 400);
      await env.DB.prepare("UPDATE code_files SET draft=NULL, draft_at=NULL, draft_by=NULL, updated_at=? WHERE path=?")
        .bind(now(), path)
        .run();
      await audit(env, u, "code_discard", path, null);
      return J({ ok: true, path });
    }

    /* ---- publish drafts (one file or all) ---- */
    if (sub === "publish" && M === "POST") {
      const x = await req.json().catch(() => ({}));
      const note = String(x.note || "").slice(0, 300);
      let paths = Array.isArray(x.paths) ? x.paths.map(String).filter((z) => EDITABLE_SET.has(z)) : [];
      if (!paths.length) {
        const r = await env.DB.prepare("SELECT path FROM code_files WHERE draft IS NOT NULL").all();
        paths = ((r && r.results) || []).map((z) => z.path).filter((z) => EDITABLE_SET.has(z));
      }
      if (!paths.length) return J({ error: "Nothing to publish — save a draft first" }, 400);
      const ver = (await codeVer(env)) + 1;
      const t = now();
      const done = [];
      for (const path of paths) {
        const r = await env.DB.prepare("SELECT draft FROM code_files WHERE path=?").bind(path).first();
        if (!r || typeof r.draft !== "string") continue;
        const bytes = new TextEncoder().encode(r.draft).length;
        await env.DB.prepare(
          "UPDATE code_files SET content=?, bytes=?, pub_ver=?, pub_at=?, pub_by=?, updated_at=? WHERE path=?"
        )
          .bind(r.draft, bytes, ver, t, u.email || u.id, t, path)
          .run();
        await env.DB.prepare(
          "INSERT INTO code_versions(ver, path, content, bytes, note, by_user, created_at) VALUES(?,?,?,?,?,?,?)"
        )
          .bind(ver, path, r.draft, bytes, note, u.email || u.id, t)
          .run();
        done.push(path);
      }
      if (!done.length) return J({ error: "Nothing to publish — save a draft first" }, 400);
      await env.DB.prepare("INSERT INTO code_meta(k, v) VALUES('code_ver', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v")
        .bind(String(ver))
        .run();
      _cv = { v: ver, at: now() };
      _rows.clear();
      await audit(env, u, "code_publish", done.join(","), { ver, note });
      return J({ ok: true, ver, published: done });
    }

    /* ---- roll back one file to an earlier version (as a NEW version) ---- */
    if (sub === "rollback" && M === "POST") {
      const x = await req.json().catch(() => ({}));
      const path = String(x.path || "");
      const id = Number(x.id || 0);
      if (!EDITABLE_SET.has(path)) return J({ error: "Not an editable file" }, 400);
      if (!id) return J({ error: "Pick a version to roll back to" }, 400);
      const old = await env.DB.prepare("SELECT ver, content FROM code_versions WHERE id=? AND path=?")
        .bind(id, path)
        .first();
      if (!old || typeof old.content !== "string") return J({ error: "Version not found" }, 404);
      const ver = (await codeVer(env)) + 1;
      const t = now();
      const bytes = new TextEncoder().encode(old.content).length;
      await env.DB.prepare(
        "UPDATE code_files SET content=?, bytes=?, pub_ver=?, pub_at=?, pub_by=?, updated_at=? WHERE path=?"
      )
        .bind(old.content, bytes, ver, t, u.email || u.id, t, path)
        .run();
      await env.DB.prepare(
        "INSERT INTO code_versions(ver, path, content, bytes, note, by_user, created_at) VALUES(?,?,?,?,?,?,?)"
      )
        .bind(ver, path, old.content, bytes, "rollback to v" + old.ver, u.email || u.id, t)
        .run();
      await env.DB.prepare("INSERT INTO code_meta(k, v) VALUES('code_ver', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v")
        .bind(String(ver))
        .run();
      _cv = { v: ver, at: now() };
      _rows.clear();
      await audit(env, u, "code_rollback", path, { ver, from: old.ver });
      return J({ ok: true, ver, path });
    }

    return J({ error: "Not found" }, 404);
  } catch (e) {
    console.log("codeupd", (e && e.stack) || e);
    return J({ error: "Code updater error: " + String((e && e.message) || e).slice(0, 200) }, 500);
  }
}
