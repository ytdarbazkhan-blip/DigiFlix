/* DigiFlix self-host — Worker entry point.
 *
 * WHY THIS FILE EXISTS
 * The v16.49 site code in ./site/ is used byte-for-byte unchanged. This entry
 * imports the original worker and hands every request to it, so the look and
 * every business rule (fees, escrow, KYC, suspension, payments, roles) are
 * literally the same code that runs on the live site today.
 *
 * The only thing added here is the admin code updater (cloudflare/codeupd.mjs),
 * which sits in front of the original worker on its own new routes:
 *   /admin/code            (owner-only editor page)
 *   /api/admin/code/...    (owner-only draft / preview / publish / rollback)
 * It also wraps the ASSETS binding so that a file the owner has published from
 * the Admin panel is served instead of the uploaded copy. If no code has ever
 * been published (code_ver = 0) the wrapper is a pure pass-through.
 *
 * Nothing in the original worker's auth, admin checks or routing is modified.
 */
import site from "./site/worker.mjs";
import { handleCodeAdmin, assetsShim, restampHtml } from "./cloudflare/codeupd.mjs";

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);

    /* 1) Admin code updater routes (additive, owner-only, handled here so the
          original worker never sees them and needs no edit). */
    if (url.pathname === "/admin/code" || url.pathname.startsWith("/api/admin/code")) {
      return await handleCodeAdmin(req, env, ctx, url);
    }

    /* 2) Everything else: the untouched v16.49 worker. ASSETS is wrapped so a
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

    /* 3) When the owner has published a new index.html, re-stamp the ?v= tokens
          on its <script>/<link> URLs with the publish counter so returning
          visitors do not keep the old 1-year-cached file. No-op when nothing has
          been published. */
    return await restampHtml(res, env, url);
  },
};
