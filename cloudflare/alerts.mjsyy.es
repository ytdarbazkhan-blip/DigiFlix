/* DigiFlix — owner-alert split (ADDITIVE).
 *
 * WHAT IT DOES
 * The v16.49 site sends every owner alert to ONE Telegram chat through ONE bot,
 * using `oaSendNow()` in site/worker.mjs:742, which does exactly one thing:
 *
 *     fetch("https://api.telegram.org/bot<TOKEN>/sendMessage", {JSON body})
 *
 * This module installs one module-scope wrapper over `globalThis.fetch` that
 * watches ONLY that call. It reads `chat_id` and `text` from the JSON body
 * (cloning, never consuming the original request), classifies the alert from its
 * leading emoji, and then either
 *
 *   • passes the request through COMPLETELY UNTOUCHED (business alerts), or
 *   • rebuilds it for the owner's new DigiFlixSupportBot, re-rendered as an
 *     HTML "premium card" with emoji (support tickets, KYC, suspensions,
 *     contact-rule violations, complaints).
 *
 * Every alert — business and support — is also mirrored by email to the site's
 * own `settings.owner_emails`, using the site's own provider config
 * (`notif_cfg`) and the same Resend / Brevo calls as site/worker.mjs:712.
 *
 * WHY A FETCH WRAPPER
 * `site/worker.mjs` must not be edited (it ships inside a zip and is rebuilt on
 * every deploy). A fetch wrapper changes the destination of an alert without
 * touching one byte of the site's server code, and it covers all 12
 * `ownerAlert(env,"<type>",…)` call sites at once — including any future ones
 * that reuse the same emoji.
 *
 * SAFETY RULES OBEYED
 *  - Nothing in site/worker.mjs is edited; this file is only reachable through
 *    the new routes and through the wrapper.
 *  - Every path is fail-safe: any error here is swallowed, logged and the
 *    original request (or a plain-text fallback alert) is used instead. A
 *    Telegram or email failure can never affect a user's request, because
 *    worker.mjs already sends owner alerts fire-and-forget via `bg()` /
 *    `ctx.waitUntil` (worker.mjs:752 ownerAlert, worker.mjs:278 bg).
 *  - No alert is ever dropped: if the support bot is not configured, or the
 *    HTML card is rejected by Telegram, the alert is forwarded to the existing
 *    destination (with a short `[support bot not set]` / `[card failed]` note).
 *  - The support bot token is write-only: it is stored in the D1 `config` row
 *    `alert_cfg` and never returned to a browser (GET reports `has_token` only).
 *  - Owner-only routes reuse the same gate as cloudflare/codeupd.mjs: a live
 *    session whose user role is "owner" and whose account is not banned, plus
 *    the site's own CSRF rule (Origin match + `x-dfx: 1`). Non-owners get a
 *    plain 404. Every change is written to the site's existing `audit` table.
 *  - Dependency-free, Cloudflare Workers + nodejs_compat.
 *
 * The owner gate / CSRF check / audit writer below are copies of the same three
 * functions in cloudflare/codeupd.mjs (that file is not modified, so they are
 * re-stated here rather than imported).
 */

const ORIGIN = "https://digiflix.co.in";
const ADMIN = ORIGIN + "/#/admin";
const TG = "https://api.telegram.org/bot";
const WEBHOOK_BASE = ORIGIN + "/api/tg/support/";
const DIV = "─────────────";
const MAX_CARD = 3900; /* worker.mjs:742 slices its own text at 3900 */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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

function html(body, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "x-frame-options": "DENY",
    },
  });
}

/* Telegram HTML parse_mode: only &, < and > must be escaped. */
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/* Same escaping as worker.mjs:717 escH, used for the email card. */
const escH = (s) =>
  String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function istStamp(t) {
  const d = new Date(Number(t || now()) + 19800000); /* IST, like worker.mjs istTime */
  const p = (n) => String(n).padStart(2, "0");
  return p(d.getUTCDate()) + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear() + ", " + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes()) + " IST";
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

function randHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* Our own outbound sends get their own timeout, never the site's 4 s one, so a
   slow Telegram never cancels an alert mid-flight. */
function ownSignal(ms) {
  try {
    if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms || 7000);
  } catch (e) {}
  return undefined;
}

/* ------------------------------------------------------------ module state */

const S = { installed: false, orig: null, env: null, ctx: null };

/* The original fetch, always used by our own outbound calls so the wrapper can
   never call itself. */
function orig(input, init) {
  const f = S.orig || globalThis.fetch;
  return f(input, init);
}

/* Fire-and-forget: never awaited by a request, never throws. */
function fire(p) {
  const pr = Promise.resolve(p).catch((e) => {
    try {
      console.log("alerts bg", (e && e.message) || e);
    } catch (_) {}
  });
  try {
    if (S.ctx && typeof S.ctx.waitUntil === "function") {
      S.ctx.waitUntil(pr);
      return pr;
    }
  } catch (e) {}
  return pr;
}

function urlOf(input) {
  try {
    if (input && typeof input === "object" && typeof input.url === "string") return input.url;
    return String(input);
  } catch (e) {
    return "";
  }
}

/* Read the JSON body WITHOUT consuming the original request. */
async function peekBody(input, init) {
  try {
    if (init && typeof init.body === "string") return init.body;
    if (init && init.body && !(input instanceof Request)) {
      const s = String(init.body);
      if (s && s !== "[object ReadableStream]") return s;
    }
    if (input instanceof Request) return await input.clone().text();
  } catch (e) {}
  return null;
}

async function postJson(url, obj, signal) {
  try {
    const init = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(obj) };
    if (signal) init.signal = signal;
    return await orig(url, init);
  } catch (e) {
    return null;
  }
}

function failRes(msg) {
  return new Response(JSON.stringify({ ok: false, description: String(msg || "alerts error").slice(0, 160) }), {
    status: 502,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/* --------------------------------------------------------------- classify */

/* Leading marker → the worker's own OA_TYPES (worker.mjs:734) plus a set.
   The EARLIEST marker in the first 40 chars wins. */
const MARKERS = [
  ["💰", "pay", "business"],
  ["🏦", "wd", "business"],
  ["🤝", "deal", "business"],
  ["✅", "deal", "business"],
  ["📢", "listing", "business"],
  ["💬", "support", "support"],
  ["🎫", "ticket", "support"],
  ["🪪", "kyc", "support"],
  ["🚫", "suspension", "support"],
  ["⚠", "viol", "support"], /* matches "⚠️" and "⚠" */
];

function classify(text) {
  const t = String(text || "");
  if (!t) return null;
  /* Not alerts: the two user-facing notification shapes from worker.mjs:726
     tgSend ("🔔 "+title and "💬 Message from "+name). Never redirected. */
  if (/^\s*(🔔|💬 Message from )/.test(t)) return null;

  const head = t.slice(0, 120);
  let best = null;
  for (const [mk, type, set] of MARKERS) {
    const i = head.indexOf(mk);
    if (i < 0 || i > 40) continue; /* a marker buried deep is not a heading marker */
    if (!best || i < best.i) best = { i, mk, type, set };
  }
  if (!best) return null;
  /* worker.mjs:2184 sends a ticket REPLY as "💬 Ticket reply T-<id>" — that is a
     ticket, and the number is what makes it routable. */
  if (best.type === "support" && /Ticket reply T-\d+/.test(t)) best.type = "ticket";
  return best;
}

/* Belt-and-braces: the owner chat comes from `oa_cfg` (worker.mjs:739). If that
   read fails we still recognise an owner alert by its own shape. A user's own
   notification matches neither, so it is never redirected. */
function looksOwnerAlert(text) {
  const t = String(text || "");
  return (
    /\n[ \t]*Admin → /.test(t) ||
    /\/#\/admin\b/.test(t) ||
    (/\nSeller: /.test(t) && /\/#\/listing\//.test(t)) ||
    /\nChat: C-\d+/.test(t) ||
    /\nKya share kiya: /.test(t) ||
    /\nKyun: /.test(t)
  );
}

async function oaChat(env) {
  try {
    const r = await env.DB.prepare("SELECT v FROM config WHERE k='oa_cfg'").first();
    const o = r && r.v ? JSON.parse(r.v) : {};
    return String(o && o.chat != null && String(o.chat).trim() !== "" ? o.chat : "");
  } catch (e) {
    return "";
  }
}

async function isOwnerAlert(env, chatId, text) {
  try {
    const want = await oaChat(env);
    if (want && String(chatId) === want) return true;
  } catch (e) {}
  return looksOwnerAlert(text);
}

/* ---------------------------------------------------------- alert_cfg (D1) */

/* The new config row: {"support_token","support_chat","email_to",
   "webhook_secret","bot","webhook_ok","updated_at","updated_by"}.
   Read FRESH on every use (no cache), as required. */
async function alertCfg(env) {
  try {
    const r = await env.DB.prepare("SELECT v FROM config WHERE k='alert_cfg'").first();
    const o = r && r.v ? JSON.parse(r.v) : {};
    return o && typeof o === "object" ? o : {};
  } catch (e) {
    return {};
  }
}

async function saveAlertCfg(env, o) {
  await env.DB.prepare("INSERT INTO config(k,v) VALUES('alert_cfg',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v")
    .bind(JSON.stringify(o))
    .run();
}

async function auditRow(env, actorId, action, target, detail) {
  try {
    await env.DB.prepare("INSERT INTO audit(actor,action,target,detail,created_at) VALUES(?,?,?,?,?)")
      .bind(String(actorId || ""), action, String(target || ""), detail ? JSON.stringify(detail).slice(0, 2000) : null, now())
      .run();
  } catch (e) {
    console.log("alerts audit", e && e.message);
  }
}

/* --------------------------------------------------------- route markers */

/* A reply in Telegram carries no conversation id, so every support card ends
   with a marker the webhook can read back:
     #dfx-c-<conv id>   → post straight into that conversation
     #dfx-t-<msg id>    → ticket number → its conversation
     #dfx-u-<user id>   → KYC alert (no conversation exists; the webhook says so)
*/
const emailOf = (t) => {
  const m = String(t || "").match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  return m ? m[0].toLowerCase() : "";
};

async function userByEmail(db, email) {
  if (!email) return null;
  try {
    return await db.prepare("SELECT id,name,email FROM users WHERE lower(email)=? LIMIT 1").bind(email).first();
  } catch (e) {
    return null;
  }
}

async function supportConvOf(db, email) {
  const u = await userByEmail(db, email);
  if (!u) return null;
  try {
    const r = await db
      .prepare("SELECT id FROM convs WHERE kind='support' AND buyer_id=? ORDER BY COALESCE(last_at,created_at) DESC LIMIT 1")
      .bind(u.id)
      .first();
    return r ? r.id : null;
  } catch (e) {
    return null;
  }
}

async function resolveMarker(env, cls, text) {
  try {
    const db = env && env.DB;
    if (!db) return "";
    const email = emailOf(text);
    if (cls.type === "ticket") {
      const m = String(text).match(/T-(\d+)/);
      if (m) {
        const r = await db.prepare("SELECT conv_id FROM messages WHERE id=?").bind(Number(m[1])).first().catch(() => null);
        return (r && r.conv_id ? "#dfx-c-" + r.conv_id + " " : "") + "#dfx-t-" + m[1];
      }
    }
    if (cls.type === "support") {
      const cv = await supportConvOf(db, email);
      if (cv) return "#dfx-c-" + cv;
    }
    if (cls.type === "viol" || cls.type === "suspension") {
      const m = String(text).match(/C-(\d+)/);
      if (m) {
        const r = await db.prepare("SELECT id FROM convs WHERE id=?").bind(Number(m[1])).first().catch(() => null);
        if (r) return "#dfx-c-" + r.id;
      }
    }
    if (cls.type === "kyc") {
      const u = await userByEmail(db, email);
      if (u) return "#dfx-u-" + u.id;
    }
  } catch (e) {
    console.log("alerts marker", (e && e.message) || e);
  }
  return "";
}

/* ------------------------------------------------------- the premium card */

const CASE_TITLE = {
  support: ["💬", "Support message"],
  ticket: ["🎫", "New support ticket"],
  kyc: ["🪪", "KYC submission"],
  viol: ["⚠️", "Contact-rule violation"],
  suspension: ["🚫", "Auto-suspend"],
};

const LABEL_ICON = {
  user: "👤",
  buyer: "🛍",
  seller: "🏪",
  amount: "💵",
  method: "💳",
  country: "🌍",
  topic: "📝",
  chat: "💬",
  deal: "🤝",
  kyun: "❓",
  why: "❓",
  "kya share kiya": "🚫",
  "utr / ref": "🔖",
};

/* Re-renders the worker's own plain-text alert as an HTML card.
   Rule: every fact the original text carried is carried over — nothing is
   invented, nothing is dropped. The original heading is kept as the first
   field, the trailing admin URL becomes the link. */
function buildCard(cls, text, marker) {
  const src = String(text || "");
  const lines = src.split("\n");
  const head = String(lines.shift() || "").trim();

  const pair = CASE_TITLE[cls.type] || ["🔔", "Alert"];
  let icon = pair[0];
  let title = pair[1];
  if (cls.type === "ticket" && /ticket reply/i.test(head)) title = "Ticket reply";
  if (/auto-suspend/i.test(head)) {
    icon = "🚫";
    title = "Auto-suspend";
  }

  const fields = [];
  let link = "";
  for (const raw of lines) {
    const line = String(raw).trim();
    if (!line) continue;
    if (/^https?:\/\/\S+$/.test(line)) {
      if (!link) link = line;
      continue;
    }
    /* "Label: value" — the label must look like a label (a word), so a line
       such as "⏱ 3 min mein suspend (10:30 IST)" is not split at its colon. */
    const kv = line.match(/^([A-Za-z][A-Za-z0-9 .\/·_-]{0,24}):\s*(.+)$/);
    if (kv) fields.push({ label: kv[1].trim(), value: kv[2].trim() });
    else fields.push({ label: "", value: line });
  }

  const out = [];
  out.push(icon + " <b>" + esc(title).toUpperCase() + "</b>");
  out.push(DIV);
  if (head) out.push("📌 <b>Alert:</b> " + esc(head.slice(0, 300)));
  for (const f of fields) {
    const v = esc(String(f.value).slice(0, 600));
    if (f.label) {
      const ic = LABEL_ICON[f.label.toLowerCase()] || "▫️";
      out.push(ic + " <b>" + esc(f.label) + ":</b> " + v);
    } else {
      const ic = /^[“"']/.test(f.value) ? "💬" : "▫️";
      out.push(ic + " " + v);
    }
  }
  out.push(DIV);
  out.push("🕒 <b>Sent:</b> " + esc(istStamp()));
  out.push('🔗 <a href="' + esc(link || ADMIN) + '">Open in Admin →</a>');
  if (marker) out.push(esc(marker));
  return out.join("\n").slice(0, MAX_CARD);
}

/* --------------------------------------------------------- KYC documents */

function guessType(key) {
  const k = String(key || "").toLowerCase();
  if (/\.(jpg|jpeg)$/.test(k)) return "image/jpeg";
  if (/\.png$/.test(k)) return "image/png";
  if (/\.webp$/.test(k)) return "image/webp";
  if (/\.mp4$/.test(k)) return "video/mp4";
  if (/\.mov$/.test(k)) return "video/quicktime";
  if (/\.webm$/.test(k)) return "video/webm";
  return "application/octet-stream";
}

/* kyc.id_front / kyc.id_back / kyc.video hold R2 keys ("kyc/<uid>/kyc_front-…")
   written by the KYC upload handler (worker.mjs:1029-1041). Sends the actual
   files next to the text card. R2 not bound → skip silently, never throw. */
async function sendKycDocs(env, cfg, text) {
  try {
    if (!env || !env.FILES || typeof env.FILES.get !== "function") return;
    const tok = String(cfg.support_token || "").trim();
    const chat = String(cfg.support_chat || "").trim();
    if (!tok || !chat) return;
    const db = env.DB;
    if (!db) return;
    const u = await userByEmail(db, emailOf(text));
    if (!u) return;
    const k = await db.prepare("SELECT doc_type,id_front,id_back,video FROM kyc WHERE user_id=?").bind(u.id).first().catch(() => null);
    if (!k) return;
    const items = [
      ["id_front", "🪪 ID front"],
      ["id_back", "🪪 ID back"],
      ["video", "🎥 Face video"],
    ];
    for (const [col, label] of items) {
      const key = k[col];
      if (!key) continue;
      try {
        const obj = await env.FILES.get(key);
        if (!obj) continue;
        const buf = await obj.arrayBuffer();
        if (!buf || !buf.byteLength) continue;
        const ct = (obj.httpMetadata && obj.httpMetadata.contentType) || guessType(key);
        const isImg = /^image\//.test(ct);
        const method = isImg ? "sendPhoto" : "sendDocument";
        const field = isImg ? "photo" : "document";
        const fd = new FormData();
        fd.append("chat_id", chat);
        fd.append("caption", (label + (k.doc_type ? " · " + k.doc_type : "")).slice(0, 1000));
        fd.append(field, new Blob([buf], { type: ct }), String(key).split("/").pop() || "document");
        await orig(TG + tok + "/" + method, { method: "POST", body: fd });
      } catch (e) {
        console.log("alerts kyc doc", col, (e && e.message) || e);
      }
    }
  } catch (e) {
    console.log("alerts kyc docs", (e && e.message) || e);
  }
}

/* ------------------------------------------------------------ email mirror */

/* Same card look as worker.mjs:718 emailHTML (blue gradient header, logo,
   pill, heading, text block, button) — trimmed to what an owner alert needs. */
function emailCard(o) {
  const O = ORIGIN;
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><title>${escH(o.subject || "DigiFlix")}</title></head>
<body style="margin:0;padding:0;background:#eef3fb;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eef3fb;padding:18px 10px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #dbe6f7">
<tr><td style="background:#2563eb;background-image:linear-gradient(135deg,#2563eb,#4f46e5);padding:26px 22px;text-align:center">
<img src="${O}/logo-badge-96.png" width="52" height="52" alt="DigiFlix" style="display:inline-block;border-radius:14px;background:#fff">
<div style="color:#ffffff;font-size:24px;font-weight:800;margin-top:8px;letter-spacing:.3px">DigiFlix</div><div style="color:#dbe7ff;font-size:13px;margin-top:2px">Channel Marketplace</div></td></tr>
<tr><td style="padding:24px 24px 6px">
<span style="display:inline-block;background:#e8f0ff;color:#1d4ed8;border:1px solid #c7d8fb;border-radius:999px;padding:4px 12px;font-size:11px;font-weight:700;letter-spacing:.8px">${escH(o.pill)}</span>
<h1 style="font-size:21px;line-height:1.3;margin:14px 0 10px;color:#0f172a">${escH(o.heading)}</h1>
${o.text ? `<div style="background:#f6f9ff;border:1px solid #e1eaf8;border-radius:12px;padding:14px 16px;font-size:15px;line-height:1.55;color:#334155">${escH(o.text).replace(/\n/g, "<br>")}</div>` : ""}
<p style="margin:22px 0 8px"><a href="${escH(o.url)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 26px;border-radius:12px">${escH(o.btn || "Open in Admin")} →</a></p>
</td></tr>
<tr><td style="padding:16px 22px 22px;border-top:1px solid #eef2f7;font-size:12px;color:#94a3b8;text-align:center">© 2026 DigiFlix · owner alert, sent automatically.<br>${escH(o.foot || "")}</td></tr>
</table></td></tr></table></body></html>`;
}

/* Mirrors ONE alert to the site's owner emails. Recipients = the site's own
   settings.owner_emails (worker.mjs:7, written at worker.mjs:2526), falling back
   to alert_cfg.email_to. Provider = the site's own notif_cfg (email_provider /
   email_key / email_from) with the same calls as worker.mjs:712 sendEmail.
   Unconfigured → skip silently. */
async function emailMirror(env, cls, text) {
  try {
    const db = env && env.DB;
    if (!db) return;
    const rows = await db.prepare("SELECT k,v FROM config WHERE k IN ('settings','notif_cfg','alert_cfg')").all().catch(() => ({ results: [] }));
    const map = {};
    for (const r of (rows && rows.results) || []) map[r.k] = r.v;
    let s = {};
    let n = {};
    let ac = {};
    try {
      s = JSON.parse(map.settings || "{}") || {};
    } catch (e) {}
    try {
      n = JSON.parse(map.notif_cfg || "{}") || {};
    } catch (e) {}
    try {
      ac = JSON.parse(map.alert_cfg || "{}") || {};
    } catch (e) {}

    if (!(n.email_provider && n.email_key && n.email_from)) return; /* skip silently */

    let to = Array.isArray(s.owner_emails) ? s.owner_emails.filter((x) => typeof x === "string" && /@/.test(x)) : [];
    if (!to.length && ac.email_to) to = String(ac.email_to).split(/[,;\s]+/).filter((x) => /@/.test(x));
    to = [...new Set(to.map((x) => String(x).trim().toLowerCase()))].slice(0, 5);
    if (!to.length) return;

    const fromAddr = String(n.email_from).replace(/.*<([^>]+)>.*/, "$1").trim();
    const lines = String(text || "").split("\n");
    const heading = String(lines.shift() || "").trim() || "DigiFlix owner alert";
    const bodyText = lines.join("\n").trim();
    const link = (String(text).match(/https?:\/\/\S+/) || [""])[0] || ADMIN;
    const pill = cls.set === "support" ? "SUPPORT ALERT" : "BUSINESS ALERT";
    const subject = (cls.set === "support" ? "Support · " : "") + heading.replace(/^[^\w₹]+/u, "").slice(0, 120);
    const body = emailCard({
      subject,
      pill,
      heading,
      text: bodyText,
      url: link,
      btn: "Open in Admin",
      foot: "Support bot: " + (ac.bot ? "@" + ac.bot : "not set"),
    });

    const brevo = n.email_provider === "brevo";
    const url = brevo ? "https://api.brevo.com/v3/smtp/email" : "https://api.resend.com/emails";
    const headers = brevo
      ? { "api-key": n.email_key, "content-type": "application/json", accept: "application/json" }
      : { Authorization: "Bearer " + n.email_key, "content-type": "application/json" };

    for (const addr of to) {
      const payload = brevo
        ? { sender: { name: "DigiFlix", email: fromAddr }, to: [{ email: addr }], subject, htmlContent: body }
        : { from: "DigiFlix <" + fromAddr + ">", to: [addr], subject, html: body };
      try {
        await orig(url, { method: "POST", headers, body: JSON.stringify(payload), signal: ownSignal(9000) });
      } catch (e) {
        console.log("alerts email", addr, (e && e.message) || e);
      }
    }
  } catch (e) {
    console.log("alerts email mirror", (e && e.message) || e);
  }
}

/* --------------------------------------------------------------- the hook */

async function routeTelegram(input, init) {
  const url = urlOf(input);
  const raw = await peekBody(input, init);
  if (!raw) return orig(input, init);
  let body = null;
  try {
    body = JSON.parse(raw);
  } catch (e) {
    return orig(input, init);
  }
  if (!body || typeof body.text !== "string") return orig(input, init);

  const cls = classify(body.text);
  if (!cls) return orig(input, init); /* unrecognised = business = untouched */

  const env = S.env;
  if (!env) return orig(input, init);

  if (!(await isOwnerAlert(env, body.chat_id, body.text))) return orig(input, init); /* a user's own notification */

  /* (f) every owner alert is also emailed — business and support alike */
  fire(emailMirror(env, cls, body.text));

  /* (c) business set: pay, wd, deal, listing → forwarded completely untouched */
  if (cls.set !== "support") return orig(input, init);

  /* support set: support, ticket, kyc, viol, suspension, complaint */
  const cfg = await alertCfg(env);
  const stok = String(cfg.support_token || "").trim();
  const schat = String(cfg.support_chat || "").trim();

  /* (d) not configured → forward to the existing destination, never drop */
  if (!stok || !schat) {
    const r = await postJson(url, { ...body, text: "[support bot not set]\n" + body.text }, ownSignal());
    return r || orig(input, init);
  }

  const marker = await resolveMarker(env, cls, body.text);
  const card = buildCard(cls, body.text, marker);

  const r1 = await postJson(
    TG + stok + "/sendMessage",
    { chat_id: schat, text: card, parse_mode: "HTML", disable_web_page_preview: true },
    ownSignal()
  );

  /* (i) KYC document attach — after the card, fire-and-forget, never throws */
  if (cls.type === "kyc") fire(sendKycDocs(env, cfg, body.text));

  if (r1 && r1.ok) return r1;

  /* The card was rejected (bad HTML, blocked bot, …) → plain fallback so the
     alert still arrives. */
  const r2 = await postJson(
    TG + stok + "/sendMessage",
    { chat_id: schat, text: "[card failed]\n" + body.text.slice(0, 3500), disable_web_page_preview: true },
    ownSignal()
  );
  return (r2 && r2.ok ? r2 : r1) || failRes("Could not reach Telegram");
}

/* Called once per request by index.mjs. Installs the wrapper on the first call
   (module flag) and remembers the current env / ctx for it. Never throws. */
export function alertsInstall(env, ctx) {
  try {
    if (env) S.env = env;
    if (ctx) S.ctx = ctx;
  } catch (e) {}
  if (S.installed) return;
  S.installed = true;
  try {
    S.orig = globalThis.fetch;
    globalThis.fetch = function (input, init) {
      try {
        const u = urlOf(input);
        if (typeof u === "string" && u.startsWith(TG) && u.indexOf("/sendMessage") >= 0) {
          return routeTelegram(input, init);
        }
      } catch (e) {
        /* fall through to the untouched fetch */
      }
      return orig(input, init);
    };
  } catch (e) {
    console.log("alerts install", (e && e.message) || e);
  }
}

/* ------------------------------------------------------------ owner gate */

/* The site's own session + role + banned test — the same tests as
   cloudflare/codeupd.mjs ownerUser(). */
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

/* Mirrors the site's own CSRF rule (worker.mjs:2607) — the same rule codeupd
   applies. */
function csrfCheck(req, url) {
  if (req.method === "GET" || req.method === "HEAD") return null;
  const o = req.headers.get("origin");
  if (o && o !== url.origin) return J({ error: "Bad origin" }, 403);
  if (req.headers.get("x-dfx") !== "1") return J({ error: "Bad request" }, 400);
  return null;
}

/* -------------------------------------------------------------- the page */

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DigiFlix — Owner alerts</title>
<style>
:root{--b:#2563eb;--i:#4f46e5;--g:#64748b;--l:#e2e8f4}
*{box-sizing:border-box}body{margin:0;background:#eef3fb;font:15px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a}
header{background:linear-gradient(135deg,var(--b),var(--i));color:#fff;padding:22px 18px}
header h1{margin:0;font-size:20px;font-weight:800}header p{margin:4px 0 0;font-size:13px;color:#dbe7ff}
main{max-width:720px;margin:18px auto;padding:0 14px 40px}
.card{background:#fff;border:1px solid #dbe6f7;border-radius:16px;padding:18px;margin:0 0 16px}
.card h2{margin:0 0 12px;font-size:15px;font-weight:800;letter-spacing:.2px}
label{display:block;font-size:12px;font-weight:700;color:var(--g);margin:12px 0 5px;letter-spacing:.3px}
input{width:100%;padding:11px 12px;border:1px solid var(--l);border-radius:10px;font-size:14px;background:#f8fbff}
.hint{font-size:12px;color:var(--g);margin:6px 0 0}
button{border:0;border-radius:10px;padding:12px 18px;font-size:14px;font-weight:700;cursor:pointer;background:var(--b);color:#fff}
button.ghost{background:#eef3fb;color:#1d4ed8;border:1px solid #c7d8fb}
.row{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}
.pill{display:inline-block;border-radius:999px;padding:4px 11px;font-size:11px;font-weight:800;letter-spacing:.6px}
.ok{background:#ecfdf5;color:#047857;border:1px solid #a7f3d0}.no{background:#fef2f2;color:#b91c1c;border:1px solid #fecaca}
.kv{display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-bottom:1px dashed #eef2f7;font-size:13px}
.kv b{font-weight:700}.kv span{color:var(--g);word-break:break-all;text-align:right}
pre{background:#0f172a;color:#dbe7ff;padding:12px;border-radius:10px;font-size:12px;overflow:auto;white-space:pre-wrap}
#msg,#msg2{font-size:13px;margin-top:12px;min-height:18px}
a{color:var(--b)}
</style></head><body>
<header><h1>Owner alerts — split setup</h1><p>Business alerts stay on the old bot. Support / KYC / suspension alerts go to DigiFlixSupportBot.</p></header>
<main>
<div class="card">
<h2>Current state</h2>
<div class="kv"><b>Support bot token</b><span id="s-token">…</span></div>
<div class="kv"><b>Support chat id</b><span id="s-chat">…</span></div>
<div class="kv"><b>Support bot username</b><span id="s-bot">…</span></div>
<div class="kv"><b>Alert email (fallback)</b><span id="s-email">…</span></div>
<div class="kv"><b>Email recipients (site settings)</b><span id="s-owners">…</span></div>
<div class="kv"><b>Telegram webhook</b><span id="s-hook">…</span></div>
</div>

<div class="card">
<h2>Support bot</h2>
<label>Bot token (write-only — paste a new one to change it)</label>
<input id="f-token" type="password" autocomplete="off" placeholder="1234567890:AA…  (from BotFather)">
<p class="hint">Saved in the database and never shown again. Leave empty to keep the saved one.</p>
<label>Support chat id</label>
<input id="f-chat" type="text" placeholder="-1001234567890  or  6907071318">
<p class="hint">Open DigiFlixSupportBot in Telegram, send it /start, then use your own numeric id (the same one the old bot already uses) or a group id.</p>
<label>Alert email (only used if the site's owner_emails list is empty)</label>
<input id="f-email" type="text" placeholder="owner@example.com">
<div class="row"><button id="b-save">Save</button><button id="b-test" class="ghost">Send a test card</button></div>
<div id="msg"></div>
</div>

<div class="card">
<h2>Telegram replies → site chats</h2>
<p class="hint">Reply to any support card in Telegram and it lands in that conversation on the site. This needs the webhook below.</p>
<pre id="f-hook">…</pre>
<div class="row"><button id="b-rotate" class="ghost">New secret</button><button id="b-set" class="ghost">Set webhook now</button></div>
<div id="msg2"></div>
</div>
</main>
<script>
var S={};
function el(i){return document.getElementById(i)}
function say(i,t){el(i).textContent=t||""}
function post(u,b){return fetch(u,{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json","x-dfx":"1"},body:JSON.stringify(b||{})}).then(function(r){return r.json().catch(function(){return {error:"HTTP "+r.status}})})}
function show(d){
 S=d;
 el("s-token").innerHTML=d.has_token?'<span class="pill ok">saved</span>':'<span class="pill no">not set</span>';
 el("s-chat").textContent=d.support_chat||"not set";
 el("s-bot").textContent=d.bot?("@"+d.bot):"not set";
 el("s-email").textContent=d.email_to||"not set";
 el("s-owners").textContent=(d.owner_emails&&d.owner_emails.length)?d.owner_emails.join(", "):"site settings.owner_emails not read";
 el("s-hook").innerHTML=d.webhook_ok?'<span class="pill ok">set</span>':'<span class="pill no">not set</span>';
 el("f-hook").textContent=d.webhook_url||"(save a secret first)";
 el("f-chat").value=d.support_chat||"";
 el("f-email").value=d.email_to||"";
}
function load(){fetch("/api/admin/alerts",{credentials:"same-origin"}).then(function(r){return r.json()}).then(show).catch(function(){say("msg","Could not load")})}
el("b-save").onclick=function(){
 var b={support_chat:el("f-chat").value.trim(),email_to:el("f-email").value.trim()};
 var t=el("f-token").value.trim();if(t)b.support_token=t;
 say("msg","Saving…");
 post("/api/admin/alerts",b).then(function(d){el("f-token").value="";if(d.error){say("msg","❌ "+d.error);return}if(d.warning)say("msg","⚠️ "+d.warning);else say("msg","✅ Saved");show(d)});
};
el("b-test").onclick=function(){say("msg","Sending…");post("/api/admin/alerts/test",{}).then(function(d){say("msg",d.ok?"✅ Test card sent — check DigiFlixSupportBot":"❌ "+(d.error||"failed"))})};
el("b-rotate").onclick=function(){say("msg2","Rotating…");post("/api/admin/alerts",{rotate_secret:true}).then(function(d){if(d.error){say("msg2","❌ "+d.error);return}say("msg2","✅ New secret — now press “Set webhook now”");show(d)})};
el("b-set").onclick=function(){say("msg2","Calling Telegram…");post("/api/admin/alerts/webhook-set",{}).then(function(d){say("msg2",d.ok?"✅ Webhook set: "+(d.url||""):"❌ "+(d.error||"failed"))})};
load();
</script></body></html>`;

/* ------------------------------------------------------------- the routes */

const TOKEN_RX = /^\d{5,12}:[A-Za-z0-9_-]{30,}$/;
const CHAT_RX = /^(-?\d{4,20}|@[A-Za-z][A-Za-z0-9_]{3,31})$/;

function validEmailList(s) {
  return String(s || "")
    .split(/[,;\s]+/)
    .map((x) => x.trim().toLowerCase())
    .filter((x) => /^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(x));
}

async function tgCall(tok, method, payload) {
  try {
    const r = await postJson(TG + tok + "/" + method, payload || {}, ownSignal());
    if (!r) return { ok: false, error: "Could not reach Telegram" };
    const j = await r.json().catch(() => ({}));
    return { ok: !!j.ok, result: j.result || null, error: j.description || (r.ok ? "" : "HTTP " + r.status) };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e).slice(0, 160) };
  }
}

async function publicState(env, cfg) {
  const ac = cfg || (await alertCfg(env));
  let owners = [];
  try {
    const r = await env.DB.prepare("SELECT v FROM config WHERE k='settings'").first();
    const s = r && r.v ? JSON.parse(r.v) : {};
    if (Array.isArray(s.owner_emails)) owners = s.owner_emails.filter((x) => typeof x === "string").slice(0, 10);
  } catch (e) {}
  const secret = String(ac.webhook_secret || "");
  return {
    has_token: !!String(ac.support_token || "").trim(),
    support_chat: String(ac.support_chat || ""),
    email_to: String(ac.email_to || ""),
    bot: String(ac.bot || ""),
    owner_emails: owners,
    webhook_url: secret ? WEBHOOK_BASE + secret : "",
    webhook_ok: !!String(ac.webhook_ok || ""),
    webhook_at: Number(ac.webhook_at || 0),
  };
}

async function apiAlerts(req, env, url, u) {
  const M = req.method;

  if (M === "GET" || M === "HEAD") return J(await publicState(env));
  if (M !== "POST") return J({ error: "Method not allowed" }, 405);

  const x = await req.json().catch(() => ({}));
  const cur = await alertCfg(env);
  const next = { ...cur };
  let warning = "";

  if (Object.prototype.hasOwnProperty.call(x, "support_token")) {
    const t = String(x.support_token || "").trim();
    if (!t) {
      delete next.support_token;
      delete next.bot;
      warning = "Support bot token removed.";
    } else {
      if (!TOKEN_RX.test(t)) return J({ error: "That does not look like a Telegram bot token (it looks like 1234567890:AA…)" }, 400);
      const me = await tgCall(t, "getMe", {});
      if (!me.ok && /unauthorized|not found|token/i.test(String(me.error || ""))) {
        return J({ error: "Telegram refused this token: " + (me.error || "invalid token") }, 400);
      }
      next.support_token = t;
      next.bot = (me.result && me.result.username) || "";
      warning = me.ok ? "Token saved and confirmed by Telegram as @" + next.bot : "Token saved, but Telegram did not confirm it yet: " + (me.error || "no answer");
    }
  }

  if (Object.prototype.hasOwnProperty.call(x, "support_chat")) {
    const c = String(x.support_chat || "").trim();
    if (!c) delete next.support_chat;
    else {
      if (!CHAT_RX.test(c)) return J({ error: "Chat id must be a number like -1001234567890, or @channelname" }, 400);
      next.support_chat = c;
    }
  }

  if (Object.prototype.hasOwnProperty.call(x, "email_to")) {
    const raw = String(x.email_to || "").trim();
    if (!raw) delete next.email_to;
    else {
      const list = validEmailList(raw);
      if (!list.length) return J({ error: "That is not an email address" }, 400);
      next.email_to = list.join(",");
    }
  }

  if (x.rotate_secret === true || !String(next.webhook_secret || "")) {
    next.webhook_secret = randHex(24); /* 48 hex chars */
    next.webhook_ok = "";
    next.webhook_at = 0;
  }

  next.updated_at = now();
  next.updated_by = (u && u.email) || (u && u.id) || "";
  await saveAlertCfg(env, next);
  await auditRow(env, u && u.id, "alerts.save", "alert_cfg", {
    support_token: next.support_token ? "set" : "cleared",
    support_chat: next.support_chat || "",
    email_to: next.email_to || "",
    rotated: !!x.rotate_secret,
  });

  const st = await publicState(env, next);
  if (warning) st.warning = warning;
  return J(st);
}

async function apiTest(env, u) {
  const cfg = await alertCfg(env);
  const tok = String(cfg.support_token || "").trim();
  const chat = String(cfg.support_chat || "").trim();
  if (!tok || !chat) return J({ ok: false, error: "Save the bot token and the chat id first" }, 400);
  const sample =
    "🎫 New ticket T-999999\nUser: Test User (test@example.com)\nTopic: Test card from /admin/alerts\n“Ye ek test card hai — sab kuch sahi lag raha hai.”\n\nAdmin → Support → Tickets mein reply karo\n" +
    ORIGIN +
    "/#/support";
  const card = buildCard({ type: "ticket", set: "support" }, sample, "#dfx-c-0 #dfx-t-999999");
  const r = await postJson(TG + tok + "/sendMessage", { chat_id: chat, text: card, parse_mode: "HTML", disable_web_page_preview: true }, ownSignal());
  let ok = false;
  let why = "";
  if (r) {
    const j = await r.json().catch(() => ({}));
    ok = !!j.ok;
    why = j.description || "";
  } else why = "Could not reach Telegram";
  await auditRow(env, u && u.id, "alerts.test", chat, { ok, why: String(why).slice(0, 200) });
  return ok ? J({ ok: true }) : J({ ok: false, error: why || "Telegram refused the test card" }, 400);
}

async function apiWebhookSet(env, u) {
  const cfg = await alertCfg(env);
  const tok = String(cfg.support_token || "").trim();
  if (!tok) return J({ ok: false, error: "Save the bot token first" }, 400);
  const next = { ...cfg };
  let secret = String(cfg.webhook_secret || "").trim();
  if (!secret) {
    secret = randHex(24);
    next.webhook_secret = secret;
  }
  const hookUrl = WEBHOOK_BASE + secret;
  const r = await tgCall(tok, "setWebhook", {
    url: hookUrl,
    secret_token: secret,
    allowed_updates: ["message", "edited_message"],
    drop_pending_updates: false,
  });
  next.webhook_ok = r.ok ? "1" : "";
  next.webhook_at = now();
  next.webhook_url = hookUrl;
  next.webhook_error = r.ok ? "" : String(r.error || "").slice(0, 300);
  next.updated_at = now();
  next.updated_by = (u && u.email) || (u && u.id) || "";
  await saveAlertCfg(env, next);
  await auditRow(env, u && u.id, "alerts.webhook_set", WEBHOOK_BASE + "…", { ok: r.ok, error: next.webhook_error });
  return r.ok ? J({ ok: true, url: hookUrl }) : J({ ok: false, error: r.error || "Telegram refused the webhook", url: hookUrl }, 400);
}

/* /admin/alerts and /api/admin/alerts* — called by index.mjs before the site
   worker. Returns null for anything it does not own. */
export async function handleAlertRoutes(req, env, ctx, url) {
  alertsInstall(env, ctx);
  const p = url.pathname;

  if (p === "/admin/alerts") {
    if (req.method !== "GET" && req.method !== "HEAD") return J({ error: "Method not allowed" }, 405);
    const u = await ownerUser(req, env);
    if (!u) return notFound(); /* plain 404 for non-owners */
    return html(PAGE);
  }

  const bad = csrfCheck(req, url);
  if (bad) return bad;
  const u = await ownerUser(req, env);
  if (!u) return J({ error: "Not found" }, 404);

  try {
    if (p === "/api/admin/alerts" || p === "/api/admin/alerts/") return await apiAlerts(req, env, url, u);
    if (p === "/api/admin/alerts/test") {
      if (req.method !== "POST") return J({ error: "Method not allowed" }, 405);
      return await apiTest(env, u);
    }
    if (p === "/api/admin/alerts/webhook-set") {
      if (req.method !== "POST") return J({ error: "Method not allowed" }, 405);
      return await apiWebhookSet(env, u);
    }
    return J({ error: "Not found" }, 404);
  } catch (e) {
    console.log("alerts api", (e && e.stack) || e);
    return J({ error: "Alerts error: " + String((e && e.message) || e).slice(0, 200) }, 500);
  }
}

/* ------------------------------------------------ Telegram reply webhook */

/* /api/tg/support/<webhook_secret> — a reply from the operator in
   DigiFlixSupportBot becomes an owner message in the right site conversation,
   inserted exactly like worker.mjs:1974 (the owner console reply). */
async function convFromMarker(env, src) {
  const t = String(src || "");
  const c = t.match(/#dfx-c-(\d+)/);
  if (c) {
    const r = await env.DB.prepare("SELECT id FROM convs WHERE id=?").bind(Number(c[1])).first().catch(() => null);
    if (r) return r.id;
  }
  const tk = t.match(/#dfx-t-(\d+)/);
  if (tk) {
    const r = await env.DB.prepare("SELECT conv_id FROM messages WHERE id=?").bind(Number(tk[1])).first().catch(() => null);
    if (r && r.conv_id) {
      const cv = await env.DB.prepare("SELECT id FROM convs WHERE id=?").bind(Number(r.conv_id)).first().catch(() => null);
      if (cv) return cv.id;
    }
  }
  return null;
}

async function tgReply(env, cfg, chatId, text) {
  try {
    const tok = String(cfg.support_token || "").trim();
    if (!tok || !chatId) return;
    await postJson(TG + tok + "/sendMessage", { chat_id: chatId, text: String(text).slice(0, 600), disable_web_page_preview: true }, ownSignal());
  } catch (e) {}
}

export async function handleSupportWebhook(req, env, ctx, url) {
  alertsInstall(env, ctx);
  const secret = url.pathname.slice("/api/tg/support/".length).replace(/\/+$/, "");
  const cfg = await alertCfg(env);
  const want = String(cfg.webhook_secret || "");
  if (!want || !secret || secret !== want) return notFound();

  /* optional header Telegram can send (we ask for it in setWebhook) */
  const hdr = req.headers.get("x-telegram-bot-api-secret-token");
  if (hdr && hdr !== want) return notFound();

  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { "content-type": "text/plain" } });

  let upd = null;
  try {
    upd = await req.json();
  } catch (e) {
    return J({ ok: true });
  }
  const msg = upd && (upd.message || upd.edited_message || upd.channel_post);
  if (!msg) return J({ ok: true });

  const chatId = String((msg.chat && msg.chat.id) || "");
  const allowed = String(cfg.support_chat || "");
  if (allowed && chatId !== allowed) return J({ ok: true, ignored: "chat" }); /* never a stranger */

  const text = String(msg.text || msg.caption || "").trim();
  if (!text) {
    await tgReply(env, cfg, chatId, "Only text replies can be forwarded to the site.");
    return J({ ok: true, ignored: "no-text" });
  }
  if (text.startsWith("/")) {
    await tgReply(env, cfg, chatId, "Reply to an alert card to send that message into the site chat. /start is not forwarded.");
    return J({ ok: true, ignored: "command" });
  }

  try {
    const quoted = msg.reply_to_message ? String(msg.reply_to_message.text || msg.reply_to_message.caption || "") : "";
    const conv = await convFromMarker(env, text + "\n" + quoted);
    if (!conv) {
      const kyc = /#dfx-u-[\w-]+/.test(text + "\n" + quoted);
      await tgReply(
        env,
        cfg,
        chatId,
        kyc
          ? "Could not route: this is a KYC alert (no chat on the site). Open Admin → KYC to review it."
          : "Could not route: reply directly to an alert card so I know which conversation it belongs to. Nothing was changed."
      );
      return J({ ok: true, routed: false });
    }

    const owner = await env.DB.prepare("SELECT id FROM users WHERE role='owner' ORDER BY created_at LIMIT 1").first().catch(() => null);
    const senderId = owner ? owner.id : null;
    const body = text.slice(0, 2000);
    const t = now();

    /* worker.mjs:1974 shape */
    const r = await env.DB.prepare("INSERT INTO messages(conv_id,sender_id,body,flagged,system,okind,created_at) VALUES(?,?,?,0,0,'owner',?)")
      .bind(conv, senderId, body, t)
      .run();
    await env.DB.prepare("UPDATE convs SET last_at=?,last_text=? WHERE id=?").bind(t, ("DigiFlix: " + body).slice(0, 120), conv).run();
    if (senderId) {
      await env.DB.prepare(
        "INSERT INTO conv_reads(conv_id,user_id,last_id) VALUES(?,?,?) ON CONFLICT(conv_id,user_id) DO UPDATE SET last_id=max(last_id,excluded.last_id)"
      )
        .bind(conv, senderId, r.meta.last_row_id)
        .run();
    }
    await auditRow(env, senderId, "alerts.tg_reply", conv, { msg: r.meta.last_row_id, via: "telegram" });
    await tgReply(env, cfg, chatId, "✅ Sent into chat C-" + conv + " on the site.");
    return J({ ok: true, routed: true, conv_id: conv, message_id: r.meta.last_row_id });
  } catch (e) {
    console.log("alerts webhook", (e && e.stack) || e);
    await tgReply(env, cfg, chatId, "Could not save that reply: " + String((e && e.message) || e).slice(0, 120));
    return J({ ok: true, routed: false });
  }
}
