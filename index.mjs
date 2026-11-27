/* DigiFlix self-host — Worker entry point (v2: owner-alert split).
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
 *   2) cloudflare/alerts.mjs   — the owner-alert split (NEW)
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
 */
import site from "./site/worker.mjs";
import { handleCodeAdmin, assetsShim, restampHtml } from "./cloudflare/codeupd.mjs";
import { alertsInstall, handleAlertRoutes, handleSupportWebhook } from "./cloudflare/alerts.mjs";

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
      return await handleCodeAdmin(req, env, ctx, url);
    }

    /* 2) Alert setup page + its API (additive, owner-only). */
    if (url.pathname === "/admin/alerts" || url.pathname.startsWith("/api/admin/alerts")) {
      try {
        const r = await handleAlertRoutes(req, env, ctx, url);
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
