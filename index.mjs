/* DigiFlix self-host — Worker entry point (v3: origin-tolerant admin routes).
 *
 * WHY THIS FILE EXISTS
 * The v16.49 site code in ./site/ is used byte-for-byte unchanged. This entry
 * imports the original worker and hands every request to it, so the look and
 * every business rule (fees, escrow, KYC, suspension, payments, roles) are
 * literally the same code that runs on the live site today.
 *
 * Three additive things sit in front of the original worker, each on its own
 * new routes — the site's own routing, auth and admin checks are untouched:
 *
 *   1) cloudflare/codeupd.mjs  — the admin code updater (unchanged, as before)
 *        /admin/code
 *        /api/admin/code/...
 *
 *   2) cloudflare/alerts.mjs   — the owner-alert split
 *        /admin/alerts                     owner-only setup page
 *        /api/admin/alerts                 owner-only read / save
 *        /api/admin/alerts/test            owner-only test card
 *        /api/admin/alerts/webhook-set     owner-only Telegram setWebhook
 *        /api/tg/support/<secret>          Telegram reply webhook (Telegram → site chat)
 *
 *   3) alertsInstall(env, ctx) — installs ONE module-scope wrapper over
 *      globalThis.fetch that redirects the site's support/KYC/suspension owner
 *      alerts to the owner's DigiFlixSupportBot and mirrors every owner alert
 *      by email. It must be called before site.fetch() so the wrapper already
 *      knows this request's env/ctx when the site fires an alert.
 *
 * The ASSETS binding is still wrapped so a file the owner published from the
 * Admin panel is served instead of the uploaded copy; every other binding
 * (DB, FILES if enabled, ctx, ...) is passed through untouched.
 *
 * v3 CHANGE — why the admin routes suddenly said "Bad origin"
 * ---------------------------------------------------------------------------
 * The original site worker (site/worker.mjs:2609) accepts a write request when
 * its Origin is EITHER the request's own origin OR its public origin, where the
 * public origin is built from the x-forwarded-host header against
 * PUB_HOSTS = {digiflix.co.in, www.digiflix.co.in} (site/worker.mjs:347-348).
 * That is what lets the owner save settings from the public domain.
 *
 * The two additive route groups here applied the same CSRF rule but compared
 * against url.origin ONLY. On the public domain the self-host worker answers on
 * its own *.workers.dev origin, so a save coming from https://digiflix.co.in
 * carried Origin: https://digiflix.co.in while url.origin was the workers.dev
 * host — the check refused it with 403 {"error":"Bad origin"} and the setup page
 * could never be saved (the same reason the code editor could not save).
 *
 * Fix: for these additive admin routes ONLY, when the request's Origin is one of
 * the operator's own public hosts it is normalised to url.origin before the
 * route handler sees it. That is exactly as strict as the site's own rule — the
 * allow-listed hosts are the owner's own domain(s) — and it changes nothing
 * else: no route, no auth, no business rule, no site code.
 */
import site from "./site/worker.mjs";
import { handleCodeAdmin, assetsShim, restampHtml } from "./cloudflare/codeupd.mjs";
import { alertsInstall, handleAlertRoutes, handleSupportWebhook } from "./cloudflare/alerts.mjs";

/* v3: the site's own public-host allow-list and its pubOrigin() rule. */
const PUB_HOSTS = new Set(["digiflix.co.in", "www.digiflix.co.in"]);

function pubOrigin(req, url) {
  const fh = String((req && req.headers && req.headers.get("x-forwarded-host")) || "")
    .trim()
    .toLowerCase();
  return PUB_HOSTS.has(fh) ? "https://" + fh : url.origin;
}

/* True when this write request's Origin is the worker's own origin, its public
   origin, or one of the owner's own public hosts. */
function originAllowed(req, url) {
  const o = String((req && req.headers && req.headers.get("origin")) || "").trim();
  if (!o) return false;
  if (o === url.origin || o === pubOrigin(req, url)) return true;
  try {
    return PUB_HOSTS.has(new URL(o).host.toLowerCase());
  } catch (e) {
    return false;
  }
}

/* Normalise an allow-listed Origin to url.origin so the additive routes' own
   same-origin check passes. Any other request is handed over untouched. */
function sameOriginReq(req, url) {
  if (req.headers.get("origin") === url.origin) return req;
  if (!originAllowed(req, url)) return req;
  const h = new Headers(req.headers);
  h.set("origin", url.origin);
  return new Request(req, { headers: h });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);

    /* 0) Owner-alert split: install / refresh the Telegram sendMessage wrapper
          for THIS request before the site worker can send any alert. Fail-safe:
          a failure here never stops the request. */
    try {
      alertsInstall(env, ctx);
    } catch (e) {
      console.log("alertsInstall", (e && e.message) || e);
    }

    /* 1) Admin code updater routes (additive, owner-only, handled here so the
          original worker never sees them and needs no edit). */
    if (url.pathname === "/admin/code" || url.pathname.startsWith("/api/admin/code")) {
      return await handleCodeAdmin(sameOriginReq(req, url), env, ctx, url);
    }

    /* 2) Alert setup page + its API (additive, owner-only). */
    if (url.pathname === "/admin/alerts" || url.pathname.startsWith("/api/admin/alerts")) {
      try {
        const r = await handleAlertRoutes(sameOriginReq(req, url), env, ctx, url);
        if (r) return r;
      } catch (e) {
        console.log("alerts route", (e && e.stack) || e);
      }
    }

    /* 3) Telegram reply webhook — before the site worker, and always answered
          with 200 so Telegram does not retry a message we cannot route. */
    if (url.pathname.startsWith("/api/tg/support/")) {
      try {
        return await handleSupportWebhook(req, env, ctx, url);
      } catch (e) {
        console.log("alerts webhook", (e && e.stack) || e);
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
        });
      }
    }

    /* 4) Everything else: the untouched v16.49 worker. ASSETS is wrapped so a
          published override wins over the uploaded file; every other binding
          (DB, FILES if enabled, ctx, ...) is passed through untouched. */
    const env2 = new Proxy(env, {
      get(target, key) {
        if (key === "ASSETS") return assetsShim(target);
        return target[key];
      },
      has(target, key) {
        if (key === "ASSETS") return true;
        return key in target;
      },
    });

    const res = await site.fetch(req, env2, ctx);

    /* 5) When the owner has published a new index.html, re-stamp the ?v= tokens
          on its <script>/<link> URLs with the publish counter so returning
          visitors do not keep the old 1-year-cached file. No-op when nothing has
          been published. */
    return await restampHtml(res, env, url);
  },
};
