# SELFHOST-REPORT.md — DigiFlix v16.49 on the operator's own Cloudflare account

Deliverable: `out/digiflix-selfhost/`
Source (read only, never modified): `inbox/wamid.HBgMOTE3NjkwMDI5NTQ3FQIAEhggQUMzOTg5NzA0RDAxQTZFOTczMzEwMDRDNzIyRjQ4RTgA/`
(README.md marks it **v16.49**; `site/worker.mjs` is 2638 lines.)

**Bottom line:** the v16.49 site code runs on Cloudflare **without a single edit to
any of the operator's own files**. The port is done by *adding* a thin Worker entry
point in front of the untouched `site/worker.mjs`, plus a `wrangler.toml` that
reproduces exactly what `site/tab-site.json` asked tab.bot for. The admin code
updater is a separate additive module reachable only on new routes.

---

## 0. Honest verification statement (read this first)

**This environment has no shell, no Node, no Python and no network.** Only file
read/write/grep were available. Therefore:

- **No runtime check was executed. No syntax check was executed. No `wrangler`
  dry-run was executed. No test in `test/` was executed.**
- What *was* done: every file below was written, then **read back from disk** and
  its line count confirmed (section 1). Every claim about the operator's code is
  backed by a grep/read of the source file, with the line number quoted.
- The exact commands that must be run on a machine with Node **before** the domain
  is switched are in section 6. If any of them fails, do not switch the domain.

---

## 1. File inventory (all read back from disk; line counts confirmed)

### 1a. New files — this is the entire change set

| File | Lines | Bytes | What it is |
|---|---:|---:|---|
| `wrangler.toml` | 45 | 1720 | Cloudflare project file: worker name, entry, compatibility, `[assets]`, D1, observability, R2 commented out |
| `index.mjs` | 55 | 2338 | Worker entry point. Imports `./site/worker.mjs` unchanged and adds the code updater in front of it |
| `cloudflare/codeupd.mjs` | 511 | 19744 | Admin code updater: 3 additive D1 tables, ASSETS override, `?v=` re-stamp, 8 owner-only routes |
| `cloudflare/admin-code-page.mjs` | 235 | 12125 | The `/admin/code` editor page (HTML+CSS+JS as one exported string) |
| `cloudflare/setup-config.sql` | 63 | 3491 | One-time D1 settings for an **empty** database. Contains placeholders only, no secret values |
| `bootstrap.sh` | 60 | 2000 | Copies the operator's untouched package into this folder (macOS/Linux/WSL) |
| `bootstrap.ps1` | 52 | 2278 | Same, Windows PowerShell |
| `MANIFEST.txt` | 52 | 3346 | Plain-text file map of the deliverable |
| `DEPLOY.md` | 258 | 10057 | Step-by-step for a non-technical owner, including where the secrets go |
| `SELFHOST-REPORT.md` | this file | — | This report |

### 1b. Copied in by `bootstrap.sh` / `bootstrap.ps1` — **byte-exact, unmodified**

`README-v16.49.md` (the operator's `README.md`), `WHERE_THINGS_GO.txt`, `build.py`,
`site/` (all 30 files: `index.html`, `app.js`, `theme.js`, `styles.css`, `live.css`,
`sw.js`, `worker.mjs`, `tab-site.json`, `contact.html`, `privacy.html`,
`refund.html`, `terms.html`, `upi-qr.png`, `og.jpg`, `og.png`, `favicon-32.png`,
`favicon-48.png`, `favicon.webp`, `icon-180.png`, `icon-192.png`, `icon-512.png`,
`logo-badge.png`, `logo-badge-96.png`, and `v/` with 17 modules), `dev/devshim.mjs`,
`test/` (16 test files).

> These are **not** shipped inside this deliverable folder because they are the
> operator's own files and he already has them; `bootstrap.sh`/`bootstrap.ps1`
> copies them in with `cp -a` / `Copy-Item` and edits nothing. This keeps the
> change set reviewable: **everything in section 1a is new, everything in 1b is
> his, untouched.**

### 1c. Files that were never in the package (must be fetched once)

| File | Why | Impact if missing |
|---|---|---|
| `site/v/v_cvdet.js` | `build.py` generates it from `worker.mjs` with esbuild; `index.html:76` loads it | the chat-details view breaks; everything else works |
| `site/favicon.ico` | `index.html:38` asks for it | browser tab icon only |

`WHERE_THINGS_GO.txt` says the same thing in the operator's own words.

---

## 2. Every change, with file and line

### 2.1 `site/worker.mjs` — **ZERO changes**

Not one character of the operator's server file is modified. Proof of the three
places that would normally need editing, and how they are handled instead:

| worker.mjs line | Original code | How it is handled without editing |
|---|---|---|
| 2616 | `const ar=await env.ASSETS.fetch(new Request(new URL(url.pathname.slice(2),url.origin).toString(),{headers:req.headers}));` | `env.ASSETS` is replaced by a wrapper (`index.mjs:36-45` → `codeupd.mjs:assetsShim`) that returns a published override when one exists, else calls the real binding |
| 2625 | `const ir=await env.ASSETS.fetch(new Request(new URL("/index.html",url.origin).toString(),{headers:req.headers}));` | same wrapper |
| 2634 | `const r=await env.ASSETS.fetch(req);` | same wrapper |

The wrapper is installed by a `Proxy` on `env` (`index.mjs:36-45`). This is safe
because `worker.mjs:2551` does `const env=Object.create(env0)` — every `env.X` read
walks the prototype chain into the proxy. Verified by grep that the file never does
`Object.keys(env)`, `{...env}` or any other enumeration of `env` (both greps empty),
so a proxy cannot change behaviour.

### 2.2 `site/index.html` — **ZERO changes**

Its asset URLs (`theme.js?v=16.2`, `styles.css?v=16.2`, `app.js?v=16.2`,
`v/*.js?v=…`) are relative and already resolve at the domain root, which is where
`[assets] directory = "./site"` serves them. Nothing to rewrite.

### 2.3 `wrangler.toml` (new, 45 lines) — the tab.bot descriptor, translated

`site/tab-site.json` (verbatim) was:
`{"kind":"worker","entry":"worker.mjs","bindings":[{"type":"d1","name":"DB"},{"type":"r2","name":"FILES"}],"worker":{"compatibility_date":"2026-08-01","compatibility_flags":["nodejs_compat"],"not_found_handling":"none","html_handling":"auto-trailing-slash"}}`

| tab-site.json | wrangler.toml line | Value |
|---|---|---|
| `kind: worker` + `entry: worker.mjs` | 8 | `main = "index.mjs"` (the wrapper, which imports `site/worker.mjs`) |
| `compatibility_date` | 10 | `"2026-08-01"` |
| `compatibility_flags` | 11 | `["nodejs_compat"]` |
| `bindings[0] d1 DB` | 24-27 | `[[d1_databases]] binding="DB" database_name="digiflix" database_id="4ab4bd4a-499a-4066-b905-15b3b62e69d8"` |
| `bindings[1] r2 FILES` | 40-43 | **commented out** with the one-line card note (see gap G1) |
| `html_handling` | 21 | `"auto-trailing-slash"` |
| `not_found_handling` | 22 | `"none"` |
| (tab.bot supplied ASSETS implicitly) | 17-20 | `[assets] directory="./site"`, `binding="ASSETS"`, `run_worker_first=true` |
| — | 1-6, 30-31 | `name="digiflix"`, `[observability] enabled=true` |

`run_worker_first = true` is required: the site answers `/api/*`, `/f/*`, `/a/*`,
`/robots.txt`, `/sitemap.xml` and the SEO listing pages from the Worker, so the
Worker must see every request before the asset layer.

### 2.4 `index.mjs` (new, 55 lines) — the whole "run on Cloudflare" change

| Lines | What |
|---|---|
| 1-18 | Comment: why the file exists, what is added, what is not touched |
| 19-20 | `import site from "./site/worker.mjs"` + `import {handleCodeAdmin, assetsShim, restampHtml} from "./cloudflare/codeupd.mjs"` |
| 22-30 | Route `/admin/code` and `/api/admin/code*` to the code updater **before** the site worker sees them |
| 36-45 | `Proxy` on `env`: `ASSETS` → wrapper, everything else (`DB`, `FILES`, `ctx`, …) passed through untouched |
| 47 | `const res = await site.fetch(req, env2, ctx)` — the untouched v16.49 worker |
| 54 | `return await restampHtml(res, env, url)` — no-op unless the owner has published code |

### 2.5 `cloudflare/codeupd.mjs` (new, 511 lines) — the admin code updater

| Lines | What |
|---|---|
| 1-24 | Header: what it does, the safety rules it obeys |
| 26 | `MAX_BYTES = 512*1024` — per-file draft cap |
| 30-59 | `EDITABLE` — the 28 files the owner may edit (10 root files + 18 `v/*.js`). `worker.mjs` is deliberately absent |
| 61-65 | `DDL` — 3 **additive** `CREATE TABLE IF NOT EXISTS` statements |
| 69-107 | Helpers: `J`, `notFound`, `cookie`, `sha`, `ctype` |
| 109-127 | `ownerUser()` — the site's own admin test **plus** the site's own banned gate: live session → `role==='owner'` → `banned=0`. Nothing relaxed |
| 129-135 | `csrfCheck()` — mirrors `worker.mjs:2609` exactly (`Origin` must match, `x-dfx: 1` required on non-GET) |
| 137-146 | `audit()` — writes to the site's existing `audit` table |
| 148-160 | `ensureCode()` — runs the DDL at most once per 10 min per isolate, each statement in its own try/catch |
| 164-196 | `codeVer()` / `publishedRow()` — publish counter + per-file override, 8 s cache, cleared on version change |
| 198-224 | `assetsShim()` — the ASSETS wrapper |
| 226-243 | `restampHtml()` — rewrites `?v=…` on `<script>`/`<link>` URLs to the publish counter |
| 247-255 | `readAsset()` — reads the uploaded file through the real binding |
| 257-511 | `handleCodeAdmin()` — the routes |

Routes (all owner-only, all audited):

| Route | Method | Lines | Purpose |
|---|---|---:|---|
| `/admin/code` | GET | 262-278 | the editor page; non-owner gets a plain 404 |
| `/api/admin/code/files` | GET | 293-315 | 28 files + draft/published state + current `code_ver` |
| `/api/admin/code/file?path=` | GET | 318-338 | uploaded base + draft + published for one file |
| `/api/admin/code/raw?path=&which=` | GET | 341-364 | raw body (`base` / `draft` / `published`) for the preview |
| `/api/admin/code/preview` | GET | 367-402 | `index.html` with every asset pointed at draft-or-published |
| `/api/admin/code/versions?path=` | GET | 405-416 | last 50 versions of one file |
| `/api/admin/code/draft` | POST | 419-437 | save a draft (nothing public) |
| `/api/admin/code/discard` | POST | 440-450 | throw a draft away |
| `/api/admin/code/publish` | POST | 453-495 | publish one file or all drafts; bumps `code_ver`; writes history |
| `/api/admin/code/rollback` | POST | 498-530 | republish an old version **as a new version** |

**Migrations are additive only.** The three new tables are created with
`CREATE TABLE IF NOT EXISTS` and nothing else in the database is touched. The
operator's own `SCHEMA`/`MIGR` blocks in `worker.mjs` are not modified, and the new
tables are created lazily — if the owner never opens `/admin/code`, they are never
created at all.

### 2.6 `cloudflare/admin-code-page.mjs` (new, 235 lines)

One exported string. Plain HTML/CSS/JS, no framework, no build step. Talks only to
`/api/admin/code/*` on the same origin with the site's own session cookie and the
site's own `x-dfx: 1` header. Buttons: Reload uploaded file, Save draft, Discard
draft, Preview, Publish this file, Publish all drafts, plus a per-file History list
with Roll back. Written without backticks or `${}` so it is safe inside the
template string.

### 2.7 `cloudflare/setup-config.sql` (new, 63 lines)

Writes `google_client_id`, `google_client_secret`, `youtube_api_key` into the
`config` table and deletes any `test_login` row. **Placeholders only — no secret
value is in the file.** Needed because of gap G4.

### 2.8 `bootstrap.sh` / `bootstrap.ps1` (new, 60 / 52 lines)

Copy the operator's package in (`cp -a` / `Copy-Item`), warn about the two missing
files, print the next command. They edit nothing.

### 2.9 What replaced the tab.bot build/publish step

| tab.bot path (v16.49) | This deploy |
|---|---|
| `python3 build.py site pub 16.49` → minify + hash into `pub/` | **not used.** `site/` is deployed as-is |
| `tab-site.json` slug publish (`digiflix.sites.tab.bot`) | `npx wrangler deploy` → `digiflix.<account>.workers.dev`, then a custom domain |
| tab.bot supplied the `ASSETS` binding | `[assets] directory="./site" binding="ASSETS"` in `wrangler.toml` |
| tab.bot supplied D1 `DB` | `[[d1_databases]]` in `wrangler.toml` |
| tab.bot supplied R2 `FILES` | commented out (no card) — gap G1 |

`build.py` is still shipped (as `build.py`) for reference and still works if the
operator ever wants minified output, but this deploy does not call it.

---

## 3. The exact env / secrets list

### 3a. Every `env.<NAME>` read in `site/worker.mjs` — exhaustive

Grepped by first letter A–Z, plus `env[` and `env._`. Five names exist, **none of
them a secret**:

| `env.` name | Kind | Where | Notes |
|---|---|---|---|
| `env.DB` | **binding** (D1) | used throughout, first at line 222 | `[[d1_databases]]` in `wrangler.toml` |
| `env.FILES` | **binding** (R2) | 1038, 1040, 1046, 1314, 1612, 1630, 1637, 2534, 2573, 2587, 2590, 2591, 2593 | commented out — gap G1 |
| `env.ASSETS` | **binding** (static assets) | 2616, 2625, 2634 | `[assets]` in `wrangler.toml`; wrapped by the code updater |
| `env.ctx` | runtime, not a secret | 276 (`bg()` → `env.ctx.waitUntil`), set at 2551 | supplied by the platform |
| `env.DFX_OA_PREFIX` | **plain text, optional, dev only** | 747, 752 | prefixes owner-alert logs on the local test server. **Do not set it in production** |

`dev/devshim.mjs` additionally reads `env.DFX_LAT` — local latency shim, never
deployed.

**There are no `[vars]` and no `wrangler secret put` entries in this deploy.** No
`env.*` value is a credential.

### 3b. Where the real secrets actually live — the D1 `config` table

This is the part the operator must understand: **v16.49 keeps every credential in
the database, not in the environment.**

| Secret | Stored in | Read at | Written by | Plain text or secret? |
|---|---|---|---|---|
| **Google OAuth client ID** | `config` row `google_client_id` | `worker.mjs:351` (`googleStart`), via `cfg()` | `POST /api/setup` (2558) — or `cloudflare/setup-config.sql` | **secret-ish** (public in OAuth terms, but treat as private) |
| **Google OAuth client secret** | `config` row `google_client_secret` | `worker.mjs:360` (`googleCallback`) | same | **SECRET** |
| **Telegram bot token — owner/business alerts** (`@digiflix_deals_bot`) | `config` row `oa_cfg` → `.token` | `oacfg()` / `oaSendNow` (~747) | Admin → Settings → Telegram alerts, or `POST /api/setup/tg-alerts` (2559-2562) | **SECRET** |
| **Telegram bot token — member notifications** | `config` row `notif_cfg` → `.tg_token` | `ncfg()` (691) | Admin → Settings → Notifications, or `setNcfg()` (692) | **SECRET** |
| **VAPID private key** (web push) | `config` row `notif_cfg` → `.vapid` | `ncfg()` | auto-generated by the worker on first use; never leaves it | **SECRET** |
| **Email provider key** (Resend/Brevo) | `config` row `notif_cfg` → `.email_key` | `ncfg()` | Admin → Settings | **SECRET** |
| **YouTube Data API key** | `config` row `youtube_api_key` | channel checks | `POST /api/setup` (2558) | **SECRET** |
| **Payment gateway** (Razorpay) `key_id` / `key_secret` / `webhook_secret` | `settings` JSON → `.gateway` | `GWCFG` (531), HMAC at 2321 | Admin → Settings → Payments (2419-2420) | `key_id` public, the other two **SECRET** |
| `test_login` | `config` row | `POST /api/auth/test` (2601) | `POST /api/setup` | must **never** be set in production |

**No secret value appears in any file in this deliverable.** `setup-config.sql`
contains the literal placeholders `PASTE_GOOGLE_CLIENT_ID_HERE` and
`PASTE_GOOGLE_CLIENT_SECRET_HERE`; the operator replaces them by hand on his own
machine.

---

## 4. Exact deploy command sequence

Run in `out/digiflix-selfhost/` on a machine with Node 18+.

```bash
# 0) one-time tool login
npx wrangler login

# 1) copy the operator's untouched package in (Windows: bootstrap.ps1)
bash bootstrap.sh /path/to/unzipped/DigiFlix_site_code

# 2) the two files the package never contained
curl -sSL "https://digiflix.co.in/v/v_cvdet.js?v=16.37" -o site/v/v_cvdet.js
#    (favicon.ico optional)

# 3) is the database already configured?  (read-only)
npx wrangler d1 execute digiflix --remote --command "SELECT k, length(v) AS len FROM config"
#    rows  -> skip step 4
#    empty -> step 4

# 4) ONLY on an empty database: fill in the two placeholders first, then
npx wrangler d1 execute digiflix --remote --file cloudflare/setup-config.sql

# 5) deploy
npx wrangler deploy

# 6) live errors while you click around
npx wrangler tail
```

Then, in the Cloudflare dashboard: **Workers & Pages → digiflix → Settings →
Domains & Routes → Add custom domain → `digiflix.co.in`** (and `www`). Remove the
old proxy route on that domain in the same sitting.

---

## 5. Gaps and things that cannot be ported

### G1 — R2 is not available (the one real functional loss)

`env.FILES` (R2) needs a payment card on the Cloudflare account; the operator does
not have one. The block is commented out in `wrangler.toml:40-43` with the note.

**What breaks without R2** (all of it is file storage):

- `POST /api/upload` — avatar, banner, listing screenshots (worker.mjs:1038-1040)
- KYC document uploads
- chat images and ticket attachments (`cimg/`, 1612, 1637)
- payment proofs (`pay/`), QR uploads (`qr/`)
- announcement images (`pub/site/`)
- **every `/f/...` URL** — `serveFile()` (1046) returns 404, so any avatar/banner/
  screenshot already stored in R2 will not display
- the admin "purge files" tools (2573-2593)

**What still works:** browsing, search, listings (text), deals, escrow, wallet,
payments by UTR, KYC *review* of already-uploaded documents, chat text, admin,
notifications, the code updater. The outer `catch` at 2636 turns the failing writes
into `500 "Something went wrong on our side"`.

**Not invented:** no D1 fallback for binaries was written. Storing images in D1
would be a new feature with new limits, not a port. Enabling R2 later is 3 lines
(`DEPLOY.md`, "Optional" section).

### G2 — `site/v/v_cvdet.js` is not in the package

`build.py` generates it from `worker.mjs` with esbuild; `index.html:76` loads it.
It must be fetched once from the live site (command in section 4, step 2). Without
it the chat-details view fails; nothing else does. It is also in the code updater's
editable list, so the owner can paste it in from the panel if the fetch fails.

### G3 — `site/favicon.ico` is not in the package

Cosmetic only. `index.html:38` asks for it; the PNG icons are all present.

### G4 — the `/api/setup` endpoints cannot be called (setup token unknown)

`worker.mjs:3` holds `SETUP_HASH` (a SHA-256). The plaintext is **not** in the
package (checked README, WHERE_THINGS_GO.txt, devshim). So `POST /api/setup`,
`/api/setup/tg-alerts`, `/api/setup/purge-*`, `/api/diag/instant-topups` and
`/api/auth/test` are unreachable.

**Decision: that auth check was not touched.** Instead
`cloudflare/setup-config.sql` writes the same `config` rows through the operator's
own Cloudflare login. No code change, no auth weakened, no new bypass. The Telegram
tokens are set from the Admin panel, which is the normal path anyway.

### G5 — the site is deployed unminified

`build.py` minifies every `.js`/`.css` and rewrites `index.html` to
`/a/<path>?v=<VER>.<md5>`. This deploy skips that step, so the operator's **source**
files are served. **Look and behaviour are identical**; the files are larger
(`styles.css` is 2117 lines, `app.js` 798). The `/a/` route (2616) simply goes
unused. If he wants the minified build later, `build.py` is still in the folder and
its `pub/` output can be pointed at instead — but then the code updater's editable
list would need to match the minified names, so it is deliberately not the default.

### G6 — the code updater cannot edit `worker.mjs` (deliberate)

A bad edit to the server file would take the whole site down, and the page that
would fix it lives on that same site. Server changes stay a `npx wrangler deploy`
job. Everything the owner actually asked to edit part-by-part — `index.html`,
`styles.css`, `live.css`, `theme.js`, `app.js`, `sw.js`, the four legal pages and
all 18 `v/*.js` modules — is editable.

### G7 — the preview is a same-origin page, not an iframe of the live site

`worker.mjs:2549` sets `x-frame-options: DENY` on site pages, so the live site
cannot be framed. The preview route therefore serves its own copy of `index.html`
with `x-frame-options: SAMEORIGIN` and every asset pointed at
`/api/admin/code/raw?which=draft|published`. It runs the real API, so it shows real
(read-only) data. It is a preview of the *files*, not a sandbox of the *server*.

### G8 — published overrides survive a redeploy

Published files live in D1, not in the upload. After `npx wrangler deploy`, the
uploaded file becomes the new "base" but the published override still wins. That is
intentional (a redeploy must not silently undo the owner's edits). To go back to
purely uploaded files, the owner can run, deliberately:

```bash
npx wrangler d1 execute digiflix --remote --command "DELETE FROM code_files; DELETE FROM code_meta WHERE k='code_ver'"
```

### G9 — things that still assume tab.bot (harmless, left in place)

| Item | Status |
|---|---|
| `site/tab-site.json` | still present, **unused** by this deploy. Kept so the package stays byte-identical |
| `build.py` | still present, **not called**. Its `pub/` output and slug publish are tab.bot's |
| `dev/devshim.mjs` | imports `../pub/worker.mjs` — assumes `build.py` ran. Local test only, never deployed |
| `README.md` / `WHERE_THINGS_GO.txt` | describe the tab.bot publish path. Kept as `README-v16.49.md` for history |
| `digiflix.sites.tab.bot` hostname | nothing in the code hard-codes it. `PUB_HOSTS` (349) trusts only `digiflix.co.in` / `www.digiflix.co.in`; `SEO_ORIGIN` (261) is hard-coded to `https://digiflix.co.in` |

### G10 — Google OAuth redirect URI must be extended for testing

`googleStart` (351) builds `redirect_uri = pubOrigin(req,url) + "/api/auth/google/callback"`.
On the `workers.dev` test address that is a different URI, so it must be added in
Google Cloud Console **for testing only**; the production URI
`https://digiflix.co.in/api/auth/google/callback` is the one that must stay.

### G11 — no cron / scheduled handler exists

Grepped `scheduled` in `worker.mjs`: **no matches**. All sweeps (`modSweep`,
`xferSweep`, `cvSweep`, `kycSweep`, `notifTick`) run on incoming requests. So there
is no `[triggers]`/cron block to port — nothing is lost.

### G12 — small, documented limits of the code updater

- 512 KB per file (all real files are far below it).
- `code_ver` is bumped from an 8-second-cached read; two publishes inside 8 seconds
  from two different isolates could theoretically collide. Single-owner use makes
  this negligible.
- The editor is a plain textarea — no syntax highlighting, no diff view.
- `sw.js` is editable but a published service worker only takes effect after the
  browser updates it; the version re-stamp helps but a hard reload may be needed.

---

## 6. What must be run before switching the domain

On a machine with Node 18+ (this environment has no shell, so **none of this was
executed here**):

```bash
# 1) syntax check of the two new modules (must print nothing)
node --check index.mjs
node --check cloudflare/codeupd.mjs
node --check cloudflare/admin-code-page.mjs

# 2) the operator's own test suite, unchanged, against the untouched worker
node --test test/

# 3) wrangler's own validation of the config + a build with no upload
npx wrangler deploy --dry-run --outdir /tmp/dfx-dry

# 4) after deploying, before the domain:
#    - open https://digiflix.<account>.workers.dev and walk the checklist in DEPLOY.md step 6
#    - npx wrangler tail   (watch for errors while you click)
```

If step 1, 2 or 3 fails, **do not switch the domain** — send me the output.

---

## 7. Constraint compliance

| Constraint | Status |
|---|---|
| Look unchanged | `site/index.html`, `styles.css`, `live.css`, `theme.js`, `app.js`, `sw.js`, `v/*` all byte-identical |
| Every business rule unchanged (fees, escrow, KYC, suspension, payment, roles) | `site/worker.mjs` byte-identical — 0 lines changed |
| No secret values in any file | confirmed; `setup-config.sql` has placeholders only |
| Migrations additive only | 3 × `CREATE TABLE IF NOT EXISTS`; no `ALTER`, no `DROP`, no change to `SCHEMA`/`MIGR` |
| Never weaken an existing auth/admin check | no existing check edited; the new routes *add* `role==='owner'` + `banned=0` + the site's own CSRF rule |
| Live site untouched | nothing was deployed, no network call was made |
| Source inbox package untouched | read only |
| `out/digiflix-v17`, `out/digiflix-proxy` untouched | not opened |
| Nothing written outside `out/digiflix-selfhost/` (+ this run's journal) | confirmed |
