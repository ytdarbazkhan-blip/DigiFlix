-- ===========================================================================
-- DigiFlix self-host — ONE-TIME settings for the D1 database
-- ===========================================================================
--
-- WHEN YOU NEED THIS
--   Only when the D1 database is EMPTY / brand new. If you point this deploy at
--   the same database your live site already uses (database_id
--   4ab4bd4a-499a-4066-b905-15b3b62e69d8), these rows already exist and you must
--   NOT run this file: a wrong value here breaks Google login for everybody.
--
-- CHECK FIRST (safe, read-only):
--   npx wrangler d1 execute digiflix --remote \
--     --command "SELECT k, length(v) AS len FROM config"
--
--   * rows listed  -> your database is already configured, stop here.
--   * no rows      -> replace the two placeholders below and run the file.
--
-- HOW TO RUN (after replacing the placeholders):
--   npx wrangler d1 execute digiflix --remote --file cloudflare/setup-config.sql
--
-- WHY THIS FILE EXISTS AT ALL
--   In v16.49 the only way to write these two rows is POST /api/setup, which
--   needs a setup token (a SHA-256 hash, not the plaintext). The plaintext is not
--   in the package, so nobody can call that endpoint. This file writes the same
--   two rows straight through your own Cloudflare login instead. No code and no
--   auth check is changed by doing this.
--
-- NO SECRET IS STORED IN THIS REPOSITORY. The placeholders below are text you
-- replace by hand; keep the filled-in copy out of any chat or public folder.
-- ===========================================================================

-- 1) Google OAuth pair (Google Cloud Console -> Credentials -> OAuth client ID)
--    Authorised redirect URI must be:  https://<your-domain>/api/auth/google/callback
INSERT OR IGNORE INTO config(k, v) VALUES('google_client_id', 'PASTE_GOOGLE_CLIENT_ID_HERE');
INSERT OR IGNORE INTO config(k, v) VALUES('google_client_secret', 'PASTE_GOOGLE_CLIENT_SECRET_HERE');

-- 2) YouTube Data API key (optional — used by the channel-details checks).
--    Leave the value empty if you do not have one.
INSERT OR IGNORE INTO config(k, v) VALUES('youtube_api_key', '');

-- 3) NEVER set 'test_login' in production. If a row for it exists, remove it:
DELETE FROM config WHERE k = 'test_login';

-- 4) Sanity check — should list google_client_id, google_client_secret,
--    youtube_api_key and nothing secret in plain sight:
SELECT k, length(v) AS value_length FROM config ORDER BY k;

-- ---------------------------------------------------------------------------
-- IF YOU TYPED A VALUE WRONG (this DOES overwrite — use it deliberately):
-- UPDATE config SET v = 'correct-client-id'     WHERE k = 'google_client_id';
-- UPDATE config SET v = 'correct-client-secret' WHERE k = 'google_client_secret';
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- TELEGRAM BOT TOKENS ARE NOT SET HERE.
-- They live in the config rows 'oa_cfg' (owner/business alerts) and
-- 'notif_cfg' (member notifications) and are written from the Admin panel:
--   Admin -> Settings -> Telegram alerts          (oa_cfg: bot token, chat id)
--   Admin -> Settings -> Notifications / push     (notif_cfg: tg_token, email)
-- Set them there, not in SQL, so the panel's validation and VAPID key
-- generation run normally.
-- ---------------------------------------------------------------------------
