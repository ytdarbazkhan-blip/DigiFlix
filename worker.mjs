/* DigiFlix LIVE v16 — server (Cloudflare Worker + D1 database + R2 files).
   Every rule that matters (roles, money, approvals, timers) is enforced HERE, not in the browser. */
const SETUP_HASH="ecb0821505f6b63b2159041447ea78462f63b24ee344b22bba281ac4bdf19fb3";
const VERSION="16.0";
const DAY=86400000;
const DEFAULT_SETTINGS={
 owner_emails:["arbazkhan124868@gmail.com","arbaazkhan124868@gmail.com","monthpsychology@gmail.com"],
 min_subs:{YouTube:1000,Telegram:1000,Facebook:1000},
 fees:{escrow:1,reseller:1},
 kyc_required:false,
 kyc_withdraw:true,
 alert_fx:true,
 deal:{methods:["upi","bank"],verified_discount:1,yt_direct:true},
 badge:{price:499,days:30},
 categories:[
  {k:"YouTube",label:"YouTube",on:true,auto:true,unit:"Subscribers"},
  {k:"Telegram",label:"Telegram",on:true,auto:true,unit:"Members"},
  {k:"Facebook",label:"Facebook Page",on:true,auto:false,unit:"Followers"},
  {k:"Instagram",label:"Instagram",on:false,auto:false,unit:"Followers"},
  {k:"FreeFire",label:"Free Fire ID",on:false,auto:false,unit:"Level"},
  {k:"BGMI",label:"BGMI / PUBG ID",on:false,auto:false,unit:"Level"},
  {k:"X",label:"X / Twitter",on:false,auto:false,unit:"Followers"},
  {k:"Snapchat",label:"Snapchat",on:false,auto:false,unit:"Followers"}],
 niches:["Education","Entertainment","Gaming","Music","Tech","Finance","News","Motivation","Comedy","Kids","Food","Fitness","Lifestyle","Auto","Movies","Devotional","Shorts","Vlogs","Other"],
 payment:{
  upi:{on:true,id:"9351437590@ybl",payee:"DigiFlix",qr:"upi-qr.png"},
  crypto:{on:false,USDT_TRC20:"",USDT_ERC20:"",USDT_BEP20:"",USDC_ERC20:"",USDC_BEP20:"",BTC:"",ETH:"",BNB:"",LTC:"",TRX:"",SOL:"",note:""},
  binance:{on:false,pay_id:"",qr:""},
  bank:{on:false,holder:"",account:"",ifsc:"",bank:""},
  paypal:{on:false,email:""},
  intl:{on:false,holder:"",bank:"",account:"",iban:"",swift:"",routing:"",bank_address:"",currency:"USD",note:""},
  card:{on:false,link:"",label:"Debit / Credit card",note:""}
 },
 /* v16.44 (Arbaaz 3:04–3:11 AM PT Nov 3): DigiFlix Escrow's own bank account — FASTEST deals are paid ONLY by bank transfer to this account (or the buyer's
    DigiFlix wallet). Admin → "Bank Details (Escrow)". Empty by default; never in public settings — sent only to the buyer of an unpaid Fastest deal, inside its chat. */
 escrow_bank:{holder:"",account:"",ifsc:"",bank:"",branch:""},
 min_deposit:100,min_withdraw:500,
 /* v16.43 (Arbaaz 1:38 AM PT Nov 3, testing): lowest listing price a seller may ask, in ₹. 0 = no minimum (any positive price, ₹1 or more). Admin → Settings. */
 min_listing_price:0,
 hold_days:7,
 announcement:"",
 support_email:"support@digiflix.co.in",
 site_domain:"digiflix.co.in",
 referral:{on:true,bonus:100,withdrawable:false},
 moderation:{on:true,auto_suspend:true,hours:24,check_channels:true,chat_limit:3,one_strike:true,strike_min:10},
 fx:{live:true,usd_rate:84},
 /* v16.27: owner-controlled look (empty = DigiFlix default), logo placement, display currency */
 theme:{primary:"",accent:"",ring:"",badge:"",header:"",button:""},
 logo:{header:true,support:true,login:true,splash:true,certificate:true,owner_row:true,messages:false},
 currency:{default:"inr",usd_on:true},
 promo:{pin_price:99,pin_hours:24,boost_hours:24,boost_cooldown_hours:24,pin_plans:[{label:"1 Week",days:7,price:100,off:0,best:false},{label:"2 Weeks",days:14,price:180,off:10,best:false},{label:"3 Weeks",days:21,price:250,off:17,best:true},{label:"1 Month",days:30,price:300,off:25,best:false}]}
};
const SCHEMA=[
`CREATE TABLE IF NOT EXISTS config(k TEXT PRIMARY KEY, v TEXT)`,
`CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE, google_sub TEXT, name TEXT, avatar TEXT, role TEXT DEFAULT 'user', kyc_status TEXT DEFAULT 'none', reseller_until INTEGER DEFAULT 0, banned INTEGER DEFAULT 0, suspended INTEGER DEFAULT 0, deal_pref TEXT DEFAULT 'both', city TEXT, created_at INTEGER, last_seen INTEGER)`,
`CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, user_id TEXT, created_at INTEGER, expires_at INTEGER)`,
`CREATE TABLE IF NOT EXISTS listings(id INTEGER PRIMARY KEY AUTOINCREMENT, seller_id TEXT, platform TEXT, url TEXT, channel_id TEXT, handle TEXT, title TEXT, logo TEXT, subs INTEGER DEFAULT 0, videos INTEGER DEFAULT 0, views INTEGER DEFAULT 0, country TEXT, started_at TEXT, category TEXT, price INTEGER, revenue INTEGER DEFAULT 0, monetization TEXT, strike_copyright INTEGER DEFAULT 0, strike_community INTEGER DEFAULT 0, strike_warning INTEGER DEFAULT 0, deal_pref TEXT DEFAULT 'both', description TEXT, screenshots TEXT DEFAULT '[]', verify_code TEXT, ownership_verified INTEGER DEFAULT 0, verified_at INTEGER, verify_attempts INTEGER DEFAULT 0, status TEXT DEFAULT 'unverified', reject_reason TEXT, featured INTEGER DEFAULT 0, auto_approved INTEGER DEFAULT 0, approved_by TEXT, page_views INTEGER DEFAULT 0, fetched_at INTEGER, created_at INTEGER, updated_at INTEGER)`,
`CREATE INDEX IF NOT EXISTS ix_list_status ON listings(status)`,
`CREATE INDEX IF NOT EXISTS ix_list_seller ON listings(seller_id)`,
`CREATE TABLE IF NOT EXISTS kyc(user_id TEXT PRIMARY KEY, country TEXT, email_verified INTEGER DEFAULT 0, email_code TEXT, doc_type TEXT, id_front TEXT, id_back TEXT, video TEXT, status TEXT DEFAULT 'none', reason TEXT, submitted_at INTEGER, reviewed_at INTEGER, reviewed_by TEXT)`,
`CREATE TABLE IF NOT EXISTS convs(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT DEFAULT 'listing', listing_id INTEGER, deal_id INTEGER, buyer_id TEXT, seller_id TEXT, created_at INTEGER, last_at INTEGER, last_text TEXT)`,
`CREATE INDEX IF NOT EXISTS ix_conv_b ON convs(buyer_id)`,
`CREATE INDEX IF NOT EXISTS ix_conv_s ON convs(seller_id)`,
`CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, conv_id INTEGER, sender_id TEXT, body TEXT, raw TEXT, flagged INTEGER DEFAULT 0, system INTEGER DEFAULT 0, created_at INTEGER)`,
`CREATE INDEX IF NOT EXISTS ix_msg_conv ON messages(conv_id,id)`,
`CREATE TABLE IF NOT EXISTS conv_reads(conv_id INTEGER, user_id TEXT, last_id INTEGER, PRIMARY KEY(conv_id,user_id))`,
`CREATE TABLE IF NOT EXISTS deals(id INTEGER PRIMARY KEY AUTOINCREMENT, listing_id INTEGER, buyer_id TEXT, seller_id TEXT, agent_id TEXT, type TEXT, price INTEGER, fee INTEGER, fee_pct REAL, phase TEXT, paid_at INTEGER, access_at INTEGER, hold_until INTEGER, buyer_paid_ref TEXT, buyer_paid_at INTEGER, seller_got_at INTEGER, transferred_at INTEGER, completed_at INTEGER, cancelled_at INTEGER, cancel_reason TEXT, dispute TEXT, released INTEGER DEFAULT 0, created_at INTEGER, updated_at INTEGER)`,
`CREATE INDEX IF NOT EXISTS ix_deal_b ON deals(buyer_id)`,
`CREATE INDEX IF NOT EXISTS ix_deal_s ON deals(seller_id)`,
`CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, purpose TEXT, ref_id INTEGER, method TEXT, coin TEXT, amount INTEGER, currency TEXT DEFAULT 'INR', utr TEXT, proof TEXT, status TEXT DEFAULT 'pending', reason TEXT, created_at INTEGER, reviewed_at INTEGER, reviewed_by TEXT)`,
`CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, bucket TEXT, kind TEXT, amount INTEGER, ref TEXT, note TEXT, created_at INTEGER)`,
`CREATE INDEX IF NOT EXISTS ix_led_u ON ledger(user_id)`,
`CREATE TABLE IF NOT EXISTS payout_methods(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, type TEXT, details TEXT, created_at INTEGER)`,
`CREATE TABLE IF NOT EXISTS withdrawals(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, amount INTEGER, method TEXT, status TEXT DEFAULT 'pending', note TEXT, created_at INTEGER, done_at INTEGER, done_by TEXT)`,
`CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, title TEXT, body TEXT, link TEXT, read INTEGER DEFAULT 0, created_at INTEGER)`,
`CREATE INDEX IF NOT EXISTS ix_notif_u ON notifications(user_id,id)`,
`CREATE TABLE IF NOT EXISTS rl(k TEXT PRIMARY KEY, n INTEGER, reset_at INTEGER)`,
`CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT, action TEXT, target TEXT, detail TEXT, created_at INTEGER)`
];
/* v16.1 migrations: each statement runs once per cold start; errors (e.g. column exists) are ignored. Append, never edit. */
const MIGR=[
 "ALTER TABLE users ADD COLUMN bio TEXT",
 "ALTER TABLE users ADD COLUMN nset TEXT",
 /* v16.14: Owner Message broadcast channel (announcements) */
 `CREATE TABLE IF NOT EXISTS announcements(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, text TEXT, image TEXT, pinned INTEGER DEFAULT 0, test INTEGER DEFAULT 0, created_by TEXT, created_at INTEGER, edited_at INTEGER, sent INTEGER DEFAULT 0)`,
 `CREATE TABLE IF NOT EXISTS ann_reads(user_id TEXT PRIMARY KEY, last_id INTEGER DEFAULT 0, at INTEGER)`,
 `CREATE TABLE IF NOT EXISTS ann_react(ann_id INTEGER, user_id TEXT, at INTEGER, PRIMARY KEY(ann_id,user_id))`,
 `CREATE TABLE IF NOT EXISTS ann_q(ann_id INTEGER, user_id TEXT, at INTEGER, PRIMARY KEY(ann_id,user_id))`,
 /* ===MIGR:core=== */
 `CREATE TABLE IF NOT EXISTS coupons(code TEXT PRIMARY KEY, pct INTEGER, purpose TEXT DEFAULT 'badge', active INTEGER DEFAULT 1, uses INTEGER DEFAULT 0, max_uses INTEGER DEFAULT 0, created_at INTEGER)`,
 /* ===MIGR:money=== */
 `ALTER TABLE kyc ADD COLUMN legal_name TEXT`,`ALTER TABLE kyc ADD COLUMN video_code TEXT`,
 `ALTER TABLE kyc ADD COLUMN doc_number TEXT`,
 `ALTER TABLE kyc ADD COLUMN address TEXT`,
 `ALTER TABLE listings ADD COLUMN pinned_until INTEGER DEFAULT 0`,`ALTER TABLE listings ADD COLUMN boost_at INTEGER DEFAULT 0`,`ALTER TABLE listings ADD COLUMN sold_at INTEGER`,
/* ===MIGR:sell=== */
 `CREATE TABLE IF NOT EXISTS saved(user_id TEXT, listing_id INTEGER, created_at INTEGER, PRIMARY KEY(user_id,listing_id))`,
 `ALTER TABLE deals ADD COLUMN transfer_email TEXT`,
 `CREATE TABLE IF NOT EXISTS reviews(deal_id INTEGER PRIMARY KEY, buyer_id TEXT, seller_id TEXT, stars INTEGER, text TEXT, created_at INTEGER, updated_at INTEGER)`,
 /* ===MIGR:trade=== */
 "ALTER TABLE users ADD COLUMN banner TEXT",
 "ALTER TABLE users ADD COLUMN ref_code TEXT",
 "ALTER TABLE users ADD COLUMN referred_by TEXT",
 "ALTER TABLE users ADD COLUMN dev_hash TEXT",
 "ALTER TABLE users ADD COLUMN mod_hide TEXT",
 "ALTER TABLE listings ADD COLUMN mod_hide TEXT",
 "ALTER TABLE listings ADD COLUMN mod_ch TEXT",
 "ALTER TABLE listings ADD COLUMN mod_ch_at INTEGER",
 "CREATE UNIQUE INDEX IF NOT EXISTS ux_users_ref ON users(ref_code)",
 "CREATE TABLE IF NOT EXISTS referrals(id INTEGER PRIMARY KEY AUTOINCREMENT, referrer_id TEXT, referee_id TEXT UNIQUE, email_norm TEXT, device TEXT, ip TEXT, status TEXT, bonus INTEGER DEFAULT 0, reason TEXT, created_at INTEGER)",
 "CREATE INDEX IF NOT EXISTS ix_ref_r ON referrals(referrer_id)",
 "CREATE TABLE IF NOT EXISTS mod_flags(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, target TEXT, target_id TEXT, field TEXT, label TEXT, found TEXT, excerpt TEXT, sig TEXT, contact INTEGER DEFAULT 0, fix TEXT, status TEXT DEFAULT 'open', due_at INTEGER, created_at INTEGER, updated_at INTEGER, resolved_by TEXT, note TEXT)",
 "CREATE INDEX IF NOT EXISTS ix_mod_st ON mod_flags(status,due_at)",
 "CREATE INDEX IF NOT EXISTS ix_mod_u ON mod_flags(user_id)",
 "CREATE TABLE IF NOT EXISTS mod_ocr(key TEXT PRIMARY KEY, user_id TEXT, kind TEXT, text TEXT, created_at INTEGER)",
 /* v16.3: Google profile photos are no longer used — clear them, keep photos people uploaded themselves */
 "UPDATE users SET avatar=NULL WHERE avatar IS NOT NULL AND avatar NOT LIKE '/f/pub/av/%'",
 /* ===MIGR:v163=== */
 /* v16.4: escrow ownership-transfer flow (YouTube): seller invites the DigiFlix escrow Gmail → access confirmed → 7-day Google wait → primary owner → buyer */
 "ALTER TABLE deals ADD COLUMN xfer INTEGER DEFAULT 0",
 "ALTER TABLE deals ADD COLUMN xfer_acc_at INTEGER",
 "ALTER TABLE deals ADD COLUMN xfer_prim_at INTEGER",
 "ALTER TABLE deals ADD COLUMN xfer_own_at INTEGER",
 "ALTER TABLE deals ADD COLUMN xfer_t1_note INTEGER",
 "ALTER TABLE deals ADD COLUMN pay_req_at INTEGER",
 "ALTER TABLE deals ADD COLUMN pay_det TEXT",
 "ALTER TABLE deals ADD COLUMN pay_det_at INTEGER",
 "ALTER TABLE deals ADD COLUMN pay_shot TEXT",
 "ALTER TABLE deals ADD COLUMN pay_nr_at INTEGER",
 "ALTER TABLE deals ADD COLUMN xfer_badd_at INTEGER",
 "ALTER TABLE deals ADD COLUMN xfer_bacc_at INTEGER",
 "ALTER TABLE deals ADD COLUMN xfer_t2_until INTEGER",
 "ALTER TABLE deals ADD COLUMN xfer_t2_note INTEGER",
 "ALTER TABLE messages ADD COLUMN img TEXT",
 "ALTER TABLE kyc ADD COLUMN father_name TEXT",
 "ALTER TABLE kyc ADD COLUMN dob TEXT",
 "CREATE TABLE IF NOT EXISTS buyer_reviews(deal_id INTEGER PRIMARY KEY, seller_id TEXT, buyer_id TEXT, stars INTEGER, text TEXT, created_at INTEGER, updated_at INTEGER)",
 "CREATE INDEX IF NOT EXISTS ix_brev_b ON buyer_reviews(buyer_id)",
 "CREATE TABLE IF NOT EXISTS escrow_reviews(deal_id INTEGER PRIMARY KEY, buyer_id TEXT, seller_id TEXT, stars INTEGER, text TEXT, created_at INTEGER, updated_at INTEGER)",
 "ALTER TABLE listings ADD COLUMN whatsapp TEXT",
 "ALTER TABLE listings ADD COLUMN adsense_change TEXT",
 "ALTER TABLE listings ADD COLUMN negotiable INTEGER",
 "ALTER TABLE deals ADD COLUMN fee_full INTEGER",
 "ALTER TABLE deals ADD COLUMN fee_disc REAL",
 "ALTER TABLE deals ADD COLUMN pay_methods TEXT",
 "ALTER TABLE deals ADD COLUMN xfer_paid_at INTEGER",
 "ALTER TABLE users ADD COLUMN mobile TEXT",
  /* v16.19: admin suspension reason + time */
  "ALTER TABLE users ADD COLUMN suspend_reason TEXT","ALTER TABLE users ADD COLUMN suspended_at INTEGER",
 /* v16.7: soft-deleted accounts keep their original email/name for the admin */
 "ALTER TABLE users ADD COLUMN deleted_at INTEGER",
 "ALTER TABLE users ADD COLUMN del_email TEXT",
 "ALTER TABLE users ADD COLUMN del_name TEXT",
 /* v16.10: chat Security Alert + admin Violations; QR payment page timer */
 "ALTER TABLE mod_flags ADD COLUMN reviewed INTEGER DEFAULT 0",
 "ALTER TABLE mod_flags ADD COLUMN conv_id INTEGER",
 "ALTER TABLE messages ADD COLUMN viol TEXT",
 "CREATE INDEX IF NOT EXISTS ix_mod_t ON mod_flags(target,created_at)",
 "CREATE TABLE IF NOT EXISTS qr_sessions(id TEXT PRIMARY KEY, user_id TEXT, purpose TEXT, ref_id INTEGER, amount INTEGER, created_at INTEGER, expires_at INTEGER, payment_id INTEGER)",
 "CREATE INDEX IF NOT EXISTS ix_qr_u ON qr_sessions(user_id)",
 /* v16.13 notifications */
 "ALTER TABLE users ADD COLUMN lalert TEXT",
 "ALTER TABLE users ADD COLUMN tg_chat TEXT",
 "ALTER TABLE users ADD COLUMN tg_token TEXT",
 "CREATE TABLE IF NOT EXISTS push_subs(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, endpoint TEXT, p256dh TEXT, auth TEXT, ua TEXT, created_at INTEGER)",
 "CREATE INDEX IF NOT EXISTS ix_push_u ON push_subs(user_id)",
 "CREATE TABLE IF NOT EXISTS push_last(user_id TEXT PRIMARY KEY, title TEXT, body TEXT, url TEXT, tag TEXT, at INTEGER)",
 "CREATE TABLE IF NOT EXISTS email_log(conv_id INTEGER, user_id TEXT, last_msg_id INTEGER, sent_at INTEGER, PRIMARY KEY(conv_id,user_id))",
 "CREATE TABLE IF NOT EXISTS la_sent(listing_id INTEGER PRIMARY KEY, at INTEGER)",
 /* ===MIGR:sell164=== */
 /* ===MIGR:v164=== */
 /* v16.15: YouTube direct payment (buyer pays the seller directly; seller adds the buyer as Manager → 7 days → Primary Owner) */
 "ALTER TABLE deals ADD COLUMN direct INTEGER DEFAULT 0",
 "ALTER TABLE deals ADD COLUMN dp_mgr_at INTEGER",
 "ALTER TABLE deals ADD COLUMN dp_t_note INTEGER",
 /* v16.16: YouTube direct-payment deals, Arbaaz's flow (deals.direct=2): seller → escrow (Manager, 7 days, Primary Owner, proof) → buyer pays seller → escrow → buyer */
 "ALTER TABLE deals ADD COLUMN y_inv_at INTEGER","ALTER TABLE deals ADD COLUMN y_acc_at INTEGER","ALTER TABLE deals ADD COLUMN y_t1_note INTEGER","ALTER TABLE deals ADD COLUMN y_prim_at INTEGER",
 "ALTER TABLE deals ADD COLUMN y_own_at INTEGER","ALTER TABLE deals ADD COLUMN y_proof TEXT","ALTER TABLE deals ADD COLUMN y_proof_at INTEGER","ALTER TABLE deals ADD COLUMN y_ready_at INTEGER",
 "ALTER TABLE deals ADD COLUMN y_badd_at INTEGER","ALTER TABLE deals ADD COLUMN y_bacc_at INTEGER","ALTER TABLE deals ADD COLUMN y_t2_until INTEGER","ALTER TABLE deals ADD COLUMN y_t2_note INTEGER",
 /* v16.18: pin plan chosen for a pending pin payment (JSON: label, days, coupon) */
 "ALTER TABLE payments ADD COLUMN meta TEXT",
 /* v16.21: owner console — Owner Message / warning cards in chats, user warnings + strikes, ticket open/closed state */
 "ALTER TABLE messages ADD COLUMN okind TEXT",
 "CREATE TABLE IF NOT EXISTS user_warns(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, kind TEXT, conv_id INTEGER, note TEXT, by_id TEXT, created_at INTEGER)",
 "CREATE INDEX IF NOT EXISTS ix_uw_u ON user_warns(user_id)",
 "CREATE INDEX IF NOT EXISTS ix_uw_c ON user_warns(conv_id)",
 "CREATE TABLE IF NOT EXISTS ticket_state(msg_id INTEGER PRIMARY KEY, user_id TEXT, status TEXT, at INTEGER, by_id TEXT)",
 /* v16.22: first-party visit counter for the owner "Site traffic" tile — page loads + unique visitors per day; only a salted one-way hash per visitor per day is kept (2 days), no IP, no cookies, no third-party script */
 "CREATE TABLE IF NOT EXISTS visits_daily(day TEXT PRIMARY KEY, views INTEGER DEFAULT 0, uniq INTEGER DEFAULT 0)",
 "CREATE TABLE IF NOT EXISTS visit_uniq(day TEXT, h TEXT, PRIMARY KEY(day,h))",
 /* v16.27: YouTube Channel Monitor snapshots (Fastest deals) — additive table */
 "CREATE TABLE IF NOT EXISTS yt_mon(id INTEGER PRIMARY KEY AUTOINCREMENT, deal_id INTEGER, at INTEGER, subs INTEGER, videos INTEGER, views INTEGER, vids TEXT, cid TEXT, title TEXT, src TEXT)",
 "CREATE INDEX IF NOT EXISTS ix_ytmon_deal ON yt_mon(deal_id,id)",
 /* v16.24: WhatsApp-style "typing…" in chats — one row per person per chat, only the time of their last key press (no text), read only while < 6 s old */
 "CREATE TABLE IF NOT EXISTS conv_typing(conv_id INTEGER, user_id TEXT, at INTEGER, PRIMARY KEY(conv_id,user_id))",
 /* v16.33: one-strike contact rule — a pending automatic suspension (time it lands) per user + one warning row per chat */
 "ALTER TABLE users ADD COLUMN cv_sus_at INTEGER",
 "ALTER TABLE users ADD COLUMN cv_sus_why TEXT",
 "CREATE TABLE IF NOT EXISTS cv_warn(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, conv_id INTEGER, msg_id INTEGER, sysmsg_id INTEGER, rule TEXT, created_at INTEGER, suspend_at INTEGER, status TEXT, done_at INTEGER)",
 "CREATE INDEX IF NOT EXISTS ix_cvw_u ON cv_warn(user_id,status)",
 "CREATE INDEX IF NOT EXISTS ix_cvw_c ON cv_warn(conv_id)",
 /* v16.40: instant UPI top-up (credited on a valid, unique UTR; owner verifies or reverses later) + gateway dynamic QR id — additive */
 "ALTER TABLE payments ADD COLUMN unverified INTEGER",
 "ALTER TABLE payments ADD COLUMN verified_at INTEGER",
 "ALTER TABLE payments ADD COLUMN reversed_at INTEGER",
 "ALTER TABLE qr_sessions ADD COLUMN gw_id TEXT",
 "ALTER TABLE qr_sessions ADD COLUMN gw_img TEXT",
 "CREATE INDEX IF NOT EXISTS ix_pay_utr ON payments(utr)",
 /* v16.47: the channel stays with DigiFlix Escrow after a cancel (esc_since = when escrow FIRST became Primary Owner, esc_deal = that deal) + seller rating marks — additive */
 "ALTER TABLE listings ADD COLUMN esc_since INTEGER",
 "ALTER TABLE listings ADD COLUMN esc_deal INTEGER",
 "CREATE TABLE IF NOT EXISTS seller_marks(id INTEGER PRIMARY KEY AUTOINCREMENT, seller_id TEXT, deal_id INTEGER UNIQUE, kind TEXT, stars INTEGER DEFAULT 1, created_at INTEGER, waived_at INTEGER, waived_by TEXT)",
 "CREATE INDEX IF NOT EXISTS ix_smark_s ON seller_marks(seller_id)",
 /* v16.48: "Buyer late-cancelled" marks (buyer cancelled after the 7-day hold) — additive */
 "CREATE TABLE IF NOT EXISTS buyer_marks(id INTEGER PRIMARY KEY AUTOINCREMENT, buyer_id TEXT, deal_id INTEGER UNIQUE, kind TEXT, created_at INTEGER, waived_at INTEGER, waived_by TEXT)",
 "CREATE INDEX IF NOT EXISTS ix_bmark_b ON buyer_marks(buyer_id)",
   /* v16.51 email transfer table */
 "CREATE TABLE IF NOT EXISTS email_transfers(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, old_email TEXT, new_email TEXT, listings INTEGER, channels INTEGER, absorbed TEXT, note TEXT, by_id TEXT, created_at INTEGER)",
 "CREATE INDEX IF NOT EXISTS ix_xfer_u ON email_transfers(user_id,id)",
 "CREATE INDEX IF NOT EXISTS ix_xfer_new ON email_transfers(new_email)",
];  
/* v16.22: count one app load (called from /api/boot, never blocks the response) */
async function countVisit(env,req){try{const d=new Date(Date.now()+19800000).toISOString().slice(0,10);/* IST day */
 const ua=req.headers.get("user-agent")||"";if(/bot|crawl|spider|preview|headless|lighthouse|facebookexternalhit|whatsapp/i.test(ua))return;
 const h=(await sha(d+"|"+(req.headers.get("cf-connecting-ip")||"")+"|"+ua+"|"+SETUP_HASH)).slice(0,20);
 const r=await env.DB.prepare("INSERT OR IGNORE INTO visit_uniq(day,h) VALUES(?,?)").bind(d,h).run();const nu=r.meta&&r.meta.changes?1:0;
 await env.DB.prepare("INSERT INTO visits_daily(day,views,uniq) VALUES(?,1,?) ON CONFLICT(day) DO UPDATE SET views=views+1,uniq=uniq+excluded.uniq").bind(d,nu).run();
 if(nu&&Math.random()<0.02){const old=new Date(Date.now()+19800000-2*DAY).toISOString().slice(0,10);await env.DB.prepare("DELETE FROM visit_uniq WHERE day<?").bind(old).run()}}catch(e){}}
let READY=null;
async function ensure(env){
 if(READY)return READY;
 READY=(async()=>{
  /* v16.2: one D1 round trip on a cold start when schema + migrations are already current (was 14 sequential queries ≈3 s from India) */
  const MV=VERSION+":"+MIGR.length+":"+MIGR.join("|").split("").reduce((h,c)=>(h*31+c.charCodeAt(0))|0,7);
  const rows=await env.DB.prepare("SELECT k,v FROM config WHERE k IN ('schema','migr','settings','google_client_id','kyc_sweep','kyc1614')").all().then(r=>r.results).catch(()=>[]);const cv=k=>(rows.find(r=>r.k===k)||{}).v;
  if(rows.length){for(const k of ["settings","google_client_id"])CFGC.set(k,{v:cv(k)==null?null:cv(k),at:Date.now()})}
  if(cv("schema")!==VERSION){await env.DB.batch(SCHEMA.map(s=>env.DB.prepare(s)));
   await env.DB.prepare("INSERT INTO config(k,v) VALUES('schema',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(VERSION).run();}
  if(cv("migr")!==MV){for(const q of MIGR){try{await env.DB.prepare(q).run()}catch(e){}}
   await env.DB.prepare("INSERT INTO config(k,v) VALUES('migr',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(MV).run().catch(()=>{});}
  /* v16.11: once — listings of sellers without approved KYC are paused ("Paused — seller KYC pending"); owner accounts and listings in a running deal are left alone */
  /* v16.14 (Arbaaz 9:49 AM): KYC moves from listing to withdrawal — once: "Require KYC to list" OFF, "Require KYC for withdrawal" ON; KYC-paused listings with verified ownership go live again, the rest go back to draft (verify step) */
  if(cv("kyc1614")!=="1"){try{let so={};try{so=JSON.parse(cv("settings")||"{}")}catch(_){}so.kyc_required=false;if(so.kyc_withdraw===undefined)so.kyc_withdraw=true;
   await env.DB.prepare("INSERT INTO config(k,v) VALUES('settings',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(JSON.stringify(so)).run();try{CFGC.delete("settings")}catch(_){}
   await env.DB.prepare("UPDATE listings SET status='active',updated_at=? WHERE status='kyc_hold' AND ownership_verified=1").bind(now()).run();
   await env.DB.prepare("UPDATE listings SET status='unverified',updated_at=? WHERE status='kyc_hold'").bind(now()).run();
   await env.DB.prepare("INSERT INTO config(k,v) VALUES('kyc1614','1') ON CONFLICT(k) DO UPDATE SET v='1'").run()}catch(e){console.log("kyc1614",e&&e.stack||e)}}
  if(cv("kyc_sweep")!=="1"){try{let so={};try{so=JSON.parse(cv("settings")||"{}")}catch(_){}await kycSweep(env,{kyc_required:so.kyc_required!==false});await env.DB.prepare("INSERT INTO config(k,v) VALUES('kyc_sweep','1') ON CONFLICT(k) DO UPDATE SET v='1'").run()}catch(e){}}
 })().catch(e=>{READY=null;throw e});
 return READY;
}
/* ---------- small helpers ---------- */
const now=()=>Date.now();
const J=(d,s=200,h={})=>new Response(JSON.stringify(d),{status:s,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...h}});
class HttpErr extends Error{constructor(s,m,x){super(m);this.s=s;this.x=x}}
const bad=(m,x)=>{throw new HttpErr(400,m,x)};
const deny=(m="Not allowed")=>{throw new HttpErr(403,m)};
const nf=(m="Not found")=>{throw new HttpErr(404,m)};
const rid=(n=24)=>{const a=new Uint8Array(n);crypto.getRandomValues(a);return [...a].map(b=>b.toString(36).padStart(2,"0")).join("").slice(0,n*1.5|0)};
async function sha(s){const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,"0")).join("")}
const int=(v,d=0)=>{const n=parseInt(v,10);return Number.isFinite(n)?n:d};
const str=(v,max=500)=>String(v==null?"":v).trim().slice(0,max);
const lid=id=>"DF"+(1000+Number(id));
/* v16.27 SEO */
const SEO_ORIGIN="https://digiflix.co.in";
const SEO_PAGES={"/":{t:"DigiFlix — Buy and Sell YouTube Channels in India | Secure Escrow Channel Trading",d:"DigiFlix is a trusted channel marketplace to buy and sell YouTube channels, Telegram channels and Facebook Pages in India — secure escrow channel trading, documents-verified sellers, 1% escrow fee and anti-scam chat."},
 "/escrow":{t:"How DigiFlix Escrow Works — Secure Escrow Channel Trading | DigiFlix",d:"Secure escrow channel trading on DigiFlix: the escrow agent holds the channel during the 7-day holding period, then the buyer becomes primary owner. Only 1% escrow fee."},
 "/top-sellers":{t:"Top Channel Sellers — DigiFlix Trusted Channel Marketplace",d:"Documents-verified top sellers on DigiFlix, the trusted marketplace to buy and sell YouTube channels in India."},
 "/sell":{t:"Sell Your YouTube Channel Safely in India | DigiFlix",d:"List your YouTube, Telegram or Facebook channel on DigiFlix and sell it safely with escrow protection and verified buyers."},
 "/terms":{t:"Terms of Service | DigiFlix",d:"DigiFlix terms of service for buying and selling channels with escrow."},
 "/privacy":{t:"Privacy Policy | DigiFlix",d:"How DigiFlix collects, uses and protects your data."}};

const unlid=s=>{s=String(s||"");const m=s.match(/^DF(\d+)$/i);if(m)return Number(m[1])-1000;/* v16.47: sample listings are DEMO1… (negative ids — never a database row) */const dm=s.match(/^DEMO(\d{1,2})$/i);if(dm)return -Number(dm[1]);return int(s,-1)};
const fmtN=n=>Number(n||0).toLocaleString("en-IN");
/* v16.2: config values are cached in this isolate for 20 s (saves one D1 round trip per request); a write here updates the cache at once */
const CFGC=new Map();const CFG_TTL_S=20000,CFG_TTL_O=300000;const cfgTtl=k=>k==="settings"?CFG_TTL_S:CFG_TTL_O;
async function cfg(env,k){const c=CFGC.get(k);if(c&&now()-c.at<cfgTtl(k))return c.v;const r=await env.DB.prepare("SELECT v FROM config WHERE k=?").bind(k).first();const v=r?r.v:null;CFGC.set(k,{v,at:now()});return v}
async function cfgMany(env,ks){const miss=ks.filter(k=>{const c=CFGC.get(k);return !(c&&now()-c.at<cfgTtl(k))});if(miss.length){const r=await env.DB.prepare(`SELECT k,v FROM config WHERE k IN (${miss.map(()=>"?").join(",")})`).bind(...miss).all();for(const k of miss){const x=r.results.find(y=>y.k===k);CFGC.set(k,{v:x?x.v:null,at:now()})}}return ks.map(k=>CFGC.get(k).v)}
async function setCfg(env,k,v){await env.DB.prepare("INSERT INTO config(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(k,v).run();CFGC.set(k,{v,at:now()})}
const bg=(env,p)=>{p=Promise.resolve(p).catch(()=>{});try{if(env.ctx&&env.ctx.waitUntil){env.ctx.waitUntil(p);return}}catch(e){}return p};
async function settings(env){const [s]=await cfgMany(env,["settings","google_client_id"]);let o={};try{o=s?JSON.parse(s):{}}catch(e){}
 const m=structuredClone(DEFAULT_SETTINGS);for(const k of Object.keys(o)){if(o[k]&&typeof o[k]==="object"&&!Array.isArray(o[k])&&m[k]&&typeof m[k]==="object"&&!Array.isArray(m[k]))m[k]={...m[k],...o[k]};else m[k]=o[k]}
 if(o.payment)for(const k of Object.keys(DEFAULT_SETTINGS.payment))m.payment[k]={...DEFAULT_SETTINGS.payment[k],...(o.payment[k]||{})};
 return m}
let FXBUSY=0;
async function fxRefresh(env){let prev=null;try{prev=JSON.parse(await cfg(env,"fx_live")||"null")}catch(e){}
 try{const r=await fetch("https://open.er-api.com/v6/latest/USD");const d=await r.json();const v=Number(d&&d.rates&&d.rates.INR);if(v>20&&v<300){await setCfg(env,"fx_live",JSON.stringify({rate:Math.round(v*100)/100,at:now()}));return}}catch(e){}
 /* failed: keep the old live rate, try again in ~2 hours */await setCfg(env,"fx_live",JSON.stringify({rate:prev&&prev.rate||null,at:now()-22*3600000,err:1}))}
async function fxInfo(env,s){/* v16.6: $ rate for the ₹/$ switch — live rate refreshed daily, falls back to the admin rate */const f=(s&&s.fx)||{};const adm=Number(f.usd_rate)>=20&&Number(f.usd_rate)<=300?Number(f.usd_rate):84;const live=f.live!==false;let L=null;try{L=JSON.parse(await cfg(env,"fx_live")||"null")}catch(e){}
 if(live&&(!L||now()-L.at>24*3600000)&&!FXBUSY){FXBUSY=1;bg(env,fxRefresh(env).finally(()=>{FXBUSY=0}))}
 const ok=live&&L&&L.rate>20&&L.rate<300&&now()-L.at<72*3600000;return {usd_rate:ok?L.rate:adm,src:ok?"live":"admin",admin_rate:adm,live,live_rate:L&&L.rate||null,live_at:L&&!L.err?L.at:(L&&L.at)||null}}
/* v16.18: Pin listing plans (Admin → Settings → Pin listing plans) — label, days, price ₹, discount % shown, Best Value tag */
const PIN_PLANS_DEF=[{label:"1 Week",days:7,price:100,off:0,best:false},{label:"2 Weeks",days:14,price:180,off:10,best:false},{label:"3 Weeks",days:21,price:250,off:17,best:true},{label:"1 Month",days:30,price:300,off:25,best:false}];
function pinPlans(p){const a=Array.isArray(p&&p.pin_plans)?p.pin_plans:PIN_PLANS_DEF;const out=[];for(const x of a.slice(0,8)){if(!x)continue;const days=Math.min(365,Math.max(1,int(x.days,0)));if(!int(x.days,0))continue;out.push({label:str(x.label||"",24).trim()||(days+" days"),days,price:Math.max(0,Math.min(1000000,int(x.price,0))),off:Math.max(0,Math.min(95,int(x.off,0))),best:!!x.best})}return out.length?out:PIN_PLANS_DEF.map(x=>({...x}))}
function PROMO(s){const p=(s&&s.promo)||{};return {pin_price:Math.max(0,int(p.pin_price,99)),pin_hours:Math.max(1,int(p.pin_hours,24)),boost_hours:Math.max(1,int(p.boost_hours,24)),boost_cooldown_hours:Math.max(1,int(p.boost_cooldown_hours,24)),pin_plans:pinPlans(p)}}
/* v16.43: the listing price floor — Admin "Minimum listing price ₹" (0 = none); a price is always a positive whole ₹ (≥ ₹1) */
const MINLP=s=>Math.max(1,int(s&&s.min_listing_price,0));const MINLPMSG=s=>MINLP(s)>1?"Enter a price of at least ₹"+fmtN(MINLP(s)):"Enter a price (₹1 or more)";
function publicSettings(s){return {min_listing_price:Math.max(0,int(s.min_listing_price,0)),cv1:(()=>{const C=MODCFG(s);return {on:CV1(C),min:CVMIN(C)}})(),kyc_required:s.kyc_required!==false,alert_fx:s.alert_fx!==false,demo_listings:s.demo_listings!==false,promo:PROMO(s),min_subs:s.min_subs,fees:s.fees,deal:{methods:(s.deal&&Array.isArray(s.deal.methods)&&s.deal.methods.length?s.deal.methods:["upi","bank"]),verified_discount:Number(s.deal&&s.deal.verified_discount!=null?s.deal.verified_discount:1),cancel_refund_hours:Number(s.deal&&s.deal.cancel_refund_hours!=null?s.deal.cancel_refund_hours:24),yt_direct:!(s.deal&&s.deal.yt_direct===false),auto_confirm_hours:Number(s.deal&&s.deal.auto_confirm_hours!=null?s.deal.auto_confirm_hours:48)},badge:s.badge,categories:s.categories,niches:s.niches,min_deposit:s.min_deposit,min_withdraw:s.min_withdraw,hold_days:s.hold_days,announcement:s.announcement,support_email:s.support_email,site_domain:s.site_domain||"digiflix.co.in",kyc_withdraw:s.kyc_withdraw!==false,referral:{on:!!REFCFG(s).on,bonus:int(REFCFG(s).bonus,0)},qrpay:{timer_sec:QRCFG(s).timer_sec},
 payment:{upi:{on:!!s.payment.upi.on,qr:s.payment.upi.qr,link:s.payment.upi.id?("upi://pay?pa="+encodeURIComponent(s.payment.upi.id)+"&pn="+encodeURIComponent(s.payment.upi.payee||"DigiFlix")):""},
  crypto:s.payment.crypto,binance:s.payment.binance,bank:s.payment.bank,paypal:s.payment.paypal,
  intl:{...DEFAULT_SETTINGS.payment.intl,...(s.payment.intl||{})},card:(()=>{const c={...DEFAULT_SETTINGS.payment.card,...(s.payment.card||{})};return {on:!!(c.on&&/^https:\/\//.test(c.link||"")),link:c.on?c.link:"",label:c.label,note:c.note}})()},
 theme:THEMECFG(s),logo:{...DEFAULT_SETTINGS.logo,...(s.logo||{})},currency:{...DEFAULT_SETTINGS.currency,...(s.currency||{})}}}
/* v16.27: theme colours are #rrggbb or empty (= default) */
function THEMECFG(s){const t={...DEFAULT_SETTINGS.theme,...(s.theme||{})};const o={};for(const k of Object.keys(DEFAULT_SETTINGS.theme))o[k]=/^#[0-9a-fA-F]{6}$/.test(String(t[k]||""))?String(t[k]).toLowerCase():"";return o}
async function audit(env,actor,action,target,detail){/* v16.2: audit + notifications are written after the response (waitUntil) so taps don't wait on them */return bg(env,env.DB.prepare("INSERT INTO audit(actor,action,target,detail,created_at) VALUES(?,?,?,?,?)").bind(actor||"",action,String(target||""),detail?JSON.stringify(detail).slice(0,2000):null,now()).run())}
function notify(env,uid,title,body,link){return bg(env,notifyNow(env,uid,title,body,link))}
function notifyStaff(env,title,body,link,roles){return bg(env,notifyStaffNow(env,title,body,link,roles))}
async function notifyNow(env,uid,title,body,link){if(!uid)return;try{const r=await env.DB.prepare("SELECT nset FROM users WHERE id=?").bind(uid).first();const ns=r&&r.nset?JSON.parse(r.nset):{};const L=String(link||"");const cat=/[?&]la=1/.test(L)?"newl":/#\/chat/.test(L)?"chat":/#\/deal/.test(L)?"deals":null;if(cat&&ns[cat]===false)return}catch(e){}await env.DB.prepare("INSERT INTO notifications(user_id,title,body,link,created_at) VALUES(?,?,?,?,?)").bind(uid,title,body||"",link||"",now()).run();/* v16.13: push / email / Telegram */try{await nDispatch(env,uid,title,body,link)}catch(e){}}
async function notifyStaffNow(env,title,body,link,roles=["owner"]){const r=await env.DB.prepare(`SELECT id FROM users WHERE role IN (${roles.map(()=>"?").join(",")}) AND banned=0`).bind(...roles).all();for(const u of r.results)await notifyNow(env,u.id,title,body,link)}
async function rate(env,key,max,winMs){const t=now();/* v16.2: one round trip (was up to 3); n stops at max+1, so a call is blocked when n comes back above max */
 const r=await env.DB.prepare("INSERT INTO rl(k,n,reset_at) VALUES(?1,1,?2) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN rl.reset_at<?3 THEN 1 WHEN rl.n>?4 THEN rl.n ELSE rl.n+1 END, reset_at=CASE WHEN rl.reset_at<?3 THEN excluded.reset_at ELSE rl.reset_at END RETURNING n,reset_at").bind(key,t+winMs,t,max).first();
 if(r&&r.n>max)throw new HttpErr(429,"Too many tries — please wait "+Math.max(1,Math.ceil((r.reset_at-t)/60000))+" min and try again")}
function cookie(req,name){const c=req.headers.get("cookie")||"";for(const p of c.split(/;\s*/)){const i=p.indexOf("=");if(i>0&&p.slice(0,i)===name)return decodeURIComponent(p.slice(i+1))}return null}
const isReseller=u=>!!u&&Number(u.reseller_until||0)>now();
const roleOf=u=>u?u.role:"guest";
const isOwner=u=>u&&u.role==="owner";
const isStaff=u=>u&&(u.role==="owner"||u.role==="agent");
/* v16.11 (Arbaaz): KYC is mandatory to sell — only KYC-approved sellers (owner accounts exempt) can have live listings; Admin → Settings → "Require KYC to sell" switches it off */
const kycExempt=u=>!!u&&u.role==="owner";const kycReq=s=>!s||s.kyc_required!==false;
const sellerKycOk=(s,u)=>!kycReq(s)||kycExempt(u)||!!(u&&u.kyc_status==="approved");
const KYC_HOLD_TXT="Paused — seller KYC pending";
async function kycSweep(env,s){if(kycReq(s)){const r=await env.DB.prepare("UPDATE listings SET status='kyc_hold',updated_at=? WHERE status='active' AND seller_id IN (SELECT id FROM users WHERE role!='owner' AND COALESCE(kyc_status,'none')!='approved') AND id NOT IN (SELECT listing_id FROM deals WHERE phase NOT IN ('completed','cancelled'))").bind(now()).run();return {held:r.meta.changes||0}}
 const r=await env.DB.prepare("UPDATE listings SET status='active',updated_at=? WHERE status='kyc_hold'").bind(now()).run();return {released:r.meta.changes||0}}
async function kycEarnHint(env,uid){try{const s=await settings(env);if(s.kyc_withdraw===false)return;const x=await env.DB.prepare("SELECT role,kyc_status FROM users WHERE id=?").bind(uid).first();if(!x||x.role==="owner"||x.kyc_status==="approved")return;await notifyNow(env,uid,"Your earnings are ready 💰",x.kyc_status==="pending"?"Your KYC is under review — you can withdraw to your bank as soon as it is approved. The money is safe in your DigiFlix wallet.":"To withdraw your money to your bank, please complete your KYC. The money is safe in your DigiFlix wallet.","#/kyc")}catch(e){}}
async function kycRelease(env,uid){const r=await env.DB.prepare("UPDATE listings SET status='active',updated_at=? WHERE seller_id=? AND status='kyc_hold'").bind(now(),uid).run();return r.meta.changes||0}
function kycGateErr(s,u){if(sellerKycOk(s,u))return null;/* only when Admin turned "Require KYC to list" back on */const st=u.kyc_status||"none";return st==="pending"?"KYC under review — you'll be able to list once it is approved":st==="rejected"?"Your KYC was rejected — please submit it again to start selling":"Complete KYC to start selling — every DigiFlix seller must be KYC verified"}

/* ---------- sessions & Google sign-in ---------- */
async function currentUser(req,env){const t=cookie(req,"dfx_s");if(!t)return null;const h=await sha(t);
 const r=await env.DB.prepare("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>?").bind(h,now()).first();
 if(r&&r.cv_sus_at&&Number(r.cv_sus_at)<=now()&&!r.suspended){/* v16.33: a pending one-strike suspension lands on the user's own next request */if(await cvApply(env,r.id)){const r2=await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(r.id).first();if(r2)Object.assign(r,r2)}}
 if(r&&(!r.last_seen||now()-r.last_seen>20000))/* v16.24: 20 s (was 5 min) so "online" in chats is live */bg(env,env.DB.prepare("UPDATE users SET last_seen=? WHERE id=?").bind(now(),r.id).run());
 return r||null}
async function newSession(env,uid){const t=rid(32);await env.DB.prepare("INSERT INTO sessions(id,user_id,created_at,expires_at) VALUES(?,?,?,?)").bind(await sha(t),uid,now(),now()+60*DAY).run();
 return `dfx_s=${t}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60*86400}`}
async function upsertGoogleUser(env,p,xr){
 const s=await settings(env);const email=String(p.email||"").toLowerCase();if(!email)bad("Google did not share an email address");
 const owner=s.owner_emails.map(x=>x.toLowerCase()).includes(email);
 let u=await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(email).first();
 if(!u){const id="u_"+rid(12);await env.DB.prepare("INSERT INTO users(id,email,google_sub,name,avatar,role,created_at,last_seen) VALUES(?,?,?,?,?,?,?,?)").bind(id,email,p.sub||null,str(p.name,80)||email.split("@")[0],null,owner?"owner":"user",now(),now()).run();
  u=await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(id).first();
  if(!owner)await notify(env,id,"Welcome to DigiFlix","Your account is ready. Complete KYC to get the blue tick.","#/kyc");
  /* v16.3: a new account opened through someone's invite link pays that person the referral bonus (guards inside) */
  if(xr&&xr.ref){try{await refCredit(env,u,xr.ref,xr.dev,xr.ip)}catch(e){console.log("ref",e&&e.stack||e)}}}
 else{await env.DB.prepare("UPDATE users SET google_sub=COALESCE(google_sub,?),avatar=CASE WHEN avatar LIKE '/f/pub/av/%' THEN avatar ELSE NULL END,role=CASE WHEN ? THEN 'owner' ELSE role END,last_seen=? WHERE id=?").bind(p.sub||null,owner?1:0,now(),u.id).run();
  u=await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(u.id).first()}
 if(xr&&xr.dev){const dh=(await sha("dev:"+xr.dev)).slice(0,32);if(u.dev_hash!==dh){await env.DB.prepare("UPDATE users SET dev_hash=? WHERE id=?").bind(dh,u.id).run();u.dev_hash=dh}}
 return u}
/* v16.15: custom domain — digiflix.co.in is served through a Cloudflare Worker proxy that sets X-Forwarded-Host. Only these two exact hosts are trusted;
   anything else (or no header) keeps the current host, so digiflix.sites.tab.bot behaves exactly as before. */
const PUB_HOSTS=new Set(["digiflix.co.in","www.digiflix.co.in"]);
function pubOrigin(req,url){const fh=String((req&&req.headers&&req.headers.get("x-forwarded-host"))||"").trim().toLowerCase();return PUB_HOSTS.has(fh)?"https://"+fh:url.origin}
function safeNext(n){n=String(n||"");return /^#\/[\w\-\/?=&%.]*$/.test(n)?n:"#/"}
async function googleStart(req,env,url){
 const cid=await cfg(env,"google_client_id");if(!cid)return new Response("Google sign-in is not configured yet",{status:503});
 const state=rid(16);const next=safeNext(url.searchParams.get("next"));
 const q=new URLSearchParams({client_id:cid,redirect_uri:pubOrigin(req,url)+"/api/auth/google/callback",response_type:"code",scope:"openid email profile",state,prompt:"select_account",access_type:"online"});
 return new Response(null,{status:302,headers:{location:"https://accounts.google.com/o/oauth2/v2/auth?"+q,"set-cookie":`dfx_st=${state}.${encodeURIComponent(next)}; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600`}})}
async function googleCallback(req,env,url){
 const back=(msg)=>new Response(null,{status:302,headers:{location:"/#/login?err="+encodeURIComponent(msg)}});
 if(url.searchParams.get("error"))return back("Google sign-in was cancelled");
 const sc=cookie(req,"dfx_st")||"";const [st,nx]=[sc.split(".")[0],decodeURIComponent(sc.split(".").slice(1).join("."))];
 if(!st||st!==url.searchParams.get("state"))return back("Sign-in expired — please try again");
 const cid=await cfg(env,"google_client_id"),sec=await cfg(env,"google_client_secret");
 const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code:url.searchParams.get("code")||"",client_id:cid,client_secret:sec,redirect_uri:pubOrigin(req,url)+"/api/auth/google/callback",grant_type:"authorization_code"})});
 const tk=await r.json().catch(()=>({}));if(!r.ok||!tk.id_token)return back("Google sign-in failed — please try again");
 /* id_token came straight from Google's token endpoint over TLS (OIDC §3.1.3.7 allows skipping the signature check); claims are still checked */
 let p;try{p=JSON.parse(atob(tk.id_token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")))}catch(e){return back("Google sign-in failed")}
 if(p.aud!==cid||!/accounts\.google\.com$/.test(p.iss||"")||(p.exp*1000)<now())return back("Google sign-in failed");
 if(!p.email_verified)return back("Your Google email is not verified");
 const u=await upsertGoogleUser(env,p,{ref:cookie(req,"dfx_ref"),dev:cookie(req,"dfx_dev"),ip:req.headers.get("cf-connecting-ip")});if(u.banned)return back("This account is banned. Contact support.");
 const h=new Headers({location:"/"+safeNext(nx)});h.append("set-cookie",await newSession(env,u.id));h.append("set-cookie","dfx_st=; Path=/api/auth; Max-Age=0");h.append("set-cookie","dfx_ref=; Path=/; Max-Age=0; SameSite=Lax");
 await audit(env,u.id,"login","google",{email:u.email});
 return new Response(null,{status:302,headers:h})}
function meOut(u,s){if(!u)return null;return {id:u.id,email:u.email,name:u.name,avatar:u.avatar,role:u.role,kyc_status:u.kyc_status,reseller_until:u.reseller_until||0,reseller:isReseller(u),banned:!!u.banned,suspended:!!u.suspended,suspend_reason:u.suspended?(u.suspend_reason||""):undefined,suspended_at:u.suspended?(u.suspended_at||null):undefined,deal_pref:u.deal_pref||"both",created_at:u.created_at,bio:u.bio||"",banner:u.banner||null,nset:(()=>{try{return nsOf(u)}catch(e){return {}}})()}}

/* ---------- channel auto-fetch (YouTube Data API v3 / public t.me page) ---------- */
function detectPlatform(u){u=String(u||"").trim();if(/(^|[\/.@])(m\.)?youtube\.com|youtu\.be/i.test(u)||/^(www\.|m\.)?youtube\.com/i.test(u)||/^@[\w.\-]{3,}$/.test(u))return "YouTube";if(/(^|\/\/|\.)t\.me\/|telegram\.(me|dog)\//i.test(u))return "Telegram";if(/facebook\.com|fb\.com|fb\.me/i.test(u))return "Facebook";return null}
async function yt(env,path,params){const key=await cfg(env,"youtube_api_key");if(!key)throw new HttpErr(503,"Channel auto-fetch is not configured yet");
 const q=new URLSearchParams({...params,key});const r=await fetch("https://www.googleapis.com/youtube/v3/"+path+"?"+q,{headers:{referer:"https://digiflix.sites.tab.bot/"}});const d=await r.json().catch(()=>({}));
 if(!r.ok){if(r.status===403&&/quota/i.test(JSON.stringify(d)))throw new HttpErr(503,"YouTube's daily limit is reached — try again after a few hours");throw new HttpErr(502,"YouTube did not answer — try again")}return d}
async function fetchYouTube(env,raw){
 let u=String(raw).trim();if(/^@/.test(u))u="https://www.youtube.com/"+u;if(!/^https?:/i.test(u))u="https://"+u;
 let url;try{url=new URL(u)}catch(e){bad("That doesn't look like a YouTube channel link")}
 const p=url.pathname.split("/").filter(Boolean);let q=null;
 if(/youtu\.be$/i.test(url.hostname)&&p[0])q={video:p[0]};
 else if(p[0]==="channel"&&p[1])q={id:p[1]};
 else if(p[0]&&p[0].startsWith("@"))q={forHandle:decodeURIComponent(p[0])};
 else if(p[0]==="user"&&p[1])q={forUsername:p[1]};
 else if((p[0]==="c"&&p[1])||(p[0]&&!["watch","shorts","playlist","results"].includes(p[0])))q={search:p[0]==="c"?p[1]:p[0]};
 else if(p[0]==="watch"&&url.searchParams.get("v"))q={video:url.searchParams.get("v")};
 else if(p[0]==="shorts"&&p[1])q={video:p[1]};
 if(!q)bad("Paste your channel link, e.g. https://youtube.com/@yourchannel");
 if(q.video){const v=await yt(env,"videos",{part:"snippet",id:q.video});if(!v.items||!v.items[0])bad("Video not found — paste your channel link instead");q={id:v.items[0].snippet.channelId}}
 if(q.search){for(const k of ["forHandle","forUsername"]){const t=await yt(env,"channels",{part:"id",[k]:q.search});if(t.items&&t.items[0]){q={id:t.items[0].id};break}}}
 if(q.search){const s=await yt(env,"search",{part:"snippet",type:"channel",q:q.search,maxResults:"1"});if(!s.items||!s.items[0])bad("Channel not found");q={id:s.items[0].snippet.channelId}}
 const d=await yt(env,"channels",{part:"snippet,statistics,brandingSettings",...q});const c=d.items&&d.items[0];if(!c)bad("Channel not found — check the link");
 const st=c.statistics||{},sn=c.snippet||{};const th=sn.thumbnails||{};
 return {platform:"YouTube",channel_id:c.id,handle:sn.customUrl||"",url:"https://www.youtube.com/channel/"+c.id,title:sn.title,logo:smallLogo((th.medium||th.high||th.default||{}).url||""),
  subs:st.hiddenSubscriberCount?-1:int(st.subscriberCount),videos:int(st.videoCount),views:int(st.viewCount),country:sn.country||(c.brandingSettings&&c.brandingSettings.channel&&c.brandingSettings.channel.country)||"",started_at:sn.publishedAt||"",about:(sn.description||"")+"\n"+((c.brandingSettings&&c.brandingSettings.channel&&c.brandingSettings.channel.description)||"")}}
function unhtml(s){return String(s||"").replace(/<br\s*\/?>/gi,"\n").replace(/<[^>]+>/g,"").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&#036;/g,"$").replace(/&nbsp;/g," ").trim()}
async function fetchTelegram(env,raw){
 let u=String(raw).trim().replace(/^@/,"");const m=u.match(/(?:t\.me|telegram\.me|telegram\.dog)\/(?:s\/)?([A-Za-z0-9_]{4,64})/i)||u.match(/^([A-Za-z0-9_]{5,64})$/);
 if(!m||/^(joinchat|\+)/i.test(m[1]))bad("Paste the public channel link, e.g. https://t.me/yourchannel (private invite links can't be checked)");
 const name=m[1];const r=await fetch("https://t.me/"+name,{headers:{"user-agent":"Mozilla/5.0 (compatible; DigiFlixBot/1.0)","accept-language":"en"}});const h=await r.text();
 const meta=k=>{const x=h.match(new RegExp('<meta property="'+k+'" content="([^"]*)"'));return x?unhtml(x[1]):""};
 const title=unhtml((h.match(/<div class="tgme_page_title"[^>]*>([\s\S]*?)<\/div>/)||[])[1]||"")||meta("og:title");
 const extra=unhtml((h.match(/<div class="tgme_page_extra">([\s\S]*?)<\/div>/)||[])[1]||"");
 const desc=unhtml((h.match(/<div class="tgme_page_description[^"]*"[^>]*>([\s\S]*?)<\/div>/)||[])[1]||"")||meta("og:description");
 if(!title||/^Telegram: Contact/i.test(title)&&!extra)bad("Telegram channel not found — check the link (it must be public)");
 const sm=extra.replace(/[\s,]/g,"").match(/(\d+)(subscribers|members)/i);
 if(!sm)bad("This looks like a private account or a bot, not a public channel/group");
 return {platform:"Telegram",channel_id:name.toLowerCase(),handle:"@"+name,url:"https://t.me/"+name,title,logo:meta("og:image"),subs:int(sm[1]),videos:0,views:0,country:"",started_at:"",about:desc}}
async function fetchChannel(env,raw){const pf=detectPlatform(raw);if(pf==="YouTube")return fetchYouTube(env,raw);if(pf==="Telegram")return fetchTelegram(env,raw);if(pf==="Facebook")return {platform:"Facebook",manual:true,url:String(raw).trim()};bad("Paste a YouTube or Telegram channel link (Facebook Pages are entered by hand)")}
function minError(s,pf,subs){const min=int((s.min_subs||{})[pf],0);if(min>0&&subs<min){const unit=pf==="YouTube"?"subscribers":pf==="Telegram"?"members":"followers";return `Minimum ${unit} required to list a ${pf==="Facebook"?"page":"channel"} is ${fmtN(min)}`}return null}
function makeCode(){/* v16.6: short 6-character code like OmniFluxs (e.g. DF7K2P); old DGFX-XXXXX codes still verify */const A="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";const a=new Uint8Array(4);crypto.getRandomValues(a);return "DF"+[...a].map(x=>A[x%A.length]).join("")}
function codeFound(text,code){/* v16.6: the code counts when it stands on its own (any case; DGFX-ABCDE also matches "DGFX ABCDE" or "DGFXABCDE") */code=String(code||"").toUpperCase().trim();if(!code)return false;const t=String(text||"").toUpperCase();
 const parts=code.split("-").map(x=>x.replace(/[^A-Z0-9]/g,"")).filter(Boolean);if(!parts.length)return false;const re=new RegExp("(^|[^A-Z0-9])"+parts.join("[\\s\\-\u2013\u2014_.:]*")+"(?![A-Z0-9])");return re.test(t)}

/* v16.27: one snapshot of a YouTube channel for the deal monitor — statistics from the YouTube Data API when a key is set, the latest videos from the channel's public feed */
const YTMON_EVERY=2*3600000,YTMON_MIN=10*60000;
async function ytSnap(env,l){let cid=l.channel_id||null;const key=await cfg(env,"youtube_api_key");let subs=null,videos=null,views=null,title=null,src="feed";
 const hdl=(()=>{try{const p=new URL(/^https?:/.test(l.url||"")?l.url:"https://"+l.url).pathname.split("/").filter(Boolean);if(p[0]==="channel")return {id:p[1]};if(p[0]&&p[0].startsWith("@"))return {h:decodeURIComponent(p[0])};if(p[0]==="c"||p[0]==="user")return {h:p[1]};return p[0]?{h:p[0]}:null}catch(e){return null}})()||(l.handle?{h:l.handle}:null);
 if(!cid&&hdl&&hdl.id)cid=hdl.id;
 if(key){try{const q=cid?{id:cid}:hdl&&hdl.h?{forHandle:hdl.h.startsWith("@")?hdl.h:"@"+hdl.h}:null;if(q){const d=await yt(env,"channels",{part:"snippet,statistics",...q});const ch=d.items&&d.items[0];if(ch){cid=ch.id;title=ch.snippet&&ch.snippet.title;const st=ch.statistics||{};subs=st.hiddenSubscriberCount?null:Number(st.subscriberCount);videos=Number(st.videoCount);views=Number(st.viewCount);src="api"}}}catch(e){}}
 if(!cid&&hdl&&hdl.h){try{const r=await fetch("https://www.youtube.com/"+(hdl.h.startsWith("@")?hdl.h:"@"+hdl.h)+"?hl=en",{headers:{"user-agent":"Mozilla/5.0","accept-language":"en-US,en;q=0.9","cookie":"CONSENT=YES+cb; SOCS=CAI"}});const h=await r.text();const m=h.match(/"(?:externalId|channelId)":"(UC[\w-]{22})"/);if(m)cid=m[1]}catch(e){}}
 let vids=[];if(cid){try{const r=await fetch("https://www.youtube.com/feeds/videos.xml?channel_id="+cid);if(r.ok){const x=await r.text();if(!title)title=((x.match(/<title>([^<]*)<\/title>/)||[])[1]||"").replace(/&amp;/g,"&");
   vids=[...x.matchAll(/<entry>[\s\S]*?<yt:videoId>([\w-]+)<\/yt:videoId>[\s\S]*?<title>([^<]*)<\/title>[\s\S]*?<published>([^<]+)<\/published>/g)].map(m=>({id:m[1],t:m[2].replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;/g,"'").slice(0,120),p:m[3]}))}}catch(e){}}
 if(subs==null&&videos==null&&!vids.length)throw new Error("YouTube data is not reachable right now");
 if(cid&&!l.channel_id){try{await env.DB.prepare("UPDATE listings SET channel_id=? WHERE id=? AND channel_id IS NULL").bind(cid,l.id).run()}catch(e){}}
 return {cid,title,subs,videos,views,vids,src}}
async function ytPageText(cid,handle){/* v16.6: second check straight from the channel's About page, in case the YouTube Data API copy is behind */const H={"user-agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36","accept-language":"en-US,en;q=0.9","cookie":"CONSENT=YES+cb; SOCS=CAI"};
 const urls=[];if(cid)urls.push("https://www.youtube.com/channel/"+cid+"/about");if(handle)urls.push("https://www.youtube.com/"+(String(handle).startsWith("@")?handle:"@"+handle)+"/about");let out="";
 for(const u of urls){try{const r=await fetch(u+"?hl=en&_="+Date.now(),{headers:H});if(!r.ok)continue;const h=await r.text();
   const m=[...h.matchAll(/"description":(?:\{"simpleText":)?"((?:[^"\\]|\\.)*)"/g)].map(x=>x[1]).join("\n");const og=(h.match(/<meta property="og:description" content="([^"]*)"/)||[])[1]||"";out+="\n"+m+"\n"+og;if(out.trim())break}catch(e){}}
 try{out=out.replace(/\\u([0-9a-fA-F]{4})/g,(_,x)=>String.fromCharCode(parseInt(x,16))).replace(/\\n/g,"\n").replace(/&amp;/g,"&")}catch(e){}return out}
/* ---------- listing output ---------- */
/* v16.19: a suspended seller's listings stay visible, but nobody can start a deal or a new chat with them */
const SELLER_SUS="Seller suspended — you can't buy this channel or contact this seller right now.";
async function sellerSuspended(env,uid){if(!uid)return false;const r=await env.DB.prepare("SELECT suspended FROM users WHERE id=?").bind(uid).first();return !!(r&&r.suspended)}
/* v16.20: while a seller is suspended his listings are hidden, so a paid pin should not run out unseen — on Unsuspend the pin gets back the time it had left at the moment of suspension */
async function susPinRestore(env,uid){try{const r=await env.DB.prepare("SELECT suspended,suspended_at FROM users WHERE id=?").bind(uid).first();if(!r||!r.suspended||!r.suspended_at)return;const gap=now()-Number(r.suspended_at);if(gap<=0)return;
 await env.DB.prepare("UPDATE listings SET pinned_until=pinned_until+? WHERE seller_id=? AND COALESCE(pinned_until,0)>?").bind(gap,uid,Number(r.suspended_at)).run()}catch(e){}}
function sellerOut(u,stats){if(!u)return null;const h=modHide(u);/* v16.3: contact details found by the moderation agent stay hidden publicly until fixed or reviewed */
 return {id:u.id,name:h.name?modMaskText(u.name,1):u.name,avatar:h.avatar?null:u.avatar,kyc:u.kyc_status==="approved",reseller:isReseller(u),suspended:!!u.suspended,since:u.created_at,deals:stats?stats.deals:undefined,volume:stats?stats.volume:undefined,bio:u.bio!==undefined?modMaskText(u.bio||"",h.bio):undefined,banner:u.banner!==undefined?(h.banner?null:(u.banner||null)):undefined,banner_hidden:!!(h.banner&&u.banner)}}
/* v16.2: channel logos are shown at ≤80px; ask YouTube's image server for 240px instead of 800px (≈10× fewer bytes per card) */
function smallLogo(u){u=String(u||"");return /^https:\/\/(yt\d\.ggpht\.com|yt\d\.googleusercontent\.com|lh\d\.googleusercontent\.com)\//.test(u)?u.replace(/=s(\d{3,4})-/,(m,n)=>Number(n)>240?"=s240-":m):u}
function listingOut(l,seller,viewer){const own=viewer&&(viewer.id===l.seller_id||isStaff(viewer));const mh=own?{}:modHide(l);
 const o={id:l.id,lid:lid(l.id),platform:l.platform,url:l.url,channel_id:l.channel_id,handle:l.handle,title:mh.title?modMaskText(l.title,1):l.title,logo:smallLogo(l.logo),subs:l.subs,videos:l.videos,views:l.views,country:l.country,started_at:l.started_at,category:l.category,price:l.price,revenue:l.revenue,monetization:l.monetization,
  strike_copyright:!!l.strike_copyright,strike_community:!!l.strike_community,strike_warning:!!l.strike_warning,deal_pref:l.deal_pref,description:mh.description?modMaskText(l.description,1):l.description,screenshots:JSON.parse(l.screenshots||"[]").filter(x=>!(mh.shots||[]).includes(String(x).replace(/^\/f\//,""))),ownership_verified:!!l.ownership_verified,status:l.status,featured:!!l.featured,pinned_until:Number(l.pinned_until||0),boost_at:Number(l.boost_at||0),page_views:l.page_views,created_at:l.created_at,updated_at:l.updated_at,in_deal:!!l.in_deal,seller:seller||undefined,...(own&&l.esc_since?{esc_since:l.esc_since}:{})/* v16.47: seller + staff only */};
 if(own){o.verify_code=l.verify_code;o.reject_reason=l.reject_reason;o.auto_approved=!!l.auto_approved;o.verify_attempts=l.verify_attempts;o.seller_id=l.seller_id}
 return o}
const ACTIVE_DEAL="phase NOT IN ('completed','cancelled')";
/* v16.47 (Arbaaz, voice notes 8:23–8:25 AM PT Nov 3): SAMPLE listings so the new marketplace doesn't look empty until real sellers come in.
   Made-up channels — no real channel names, no links, no real people. They are NOT database rows: ids are negative (DEMO1…DEMO8 → -1…-8), so every
   write path (deal, chat, pin, boost, save, report, edit, verify) finds no listing and refuses; deals/chats also refuse them by name (DEMO_MSG).
   Shown only while Admin → Settings → "Show demo listings" is ON (settings.demo_listings, default ON). Every one carries demo:true → "Sample listing" tag. */
const DEMO_MSG="Ye sample listing hai — asli listings jaldi aa rahi hain.";
const DEMO_L=[
 {n:1,platform:"YouTube",title:"Pixel Patang Gaming",category:"Gaming",subs:48200,videos:312,views:6100000,price:85000,revenue:9500,monetization:"monetized",age:3.2,pref:"both",desc:"Hindi mobile-gaming channel — live streams, short highlight clips and weekly tournaments. Steady Shorts traffic."},
 {n:2,platform:"YouTube",title:"TechTokri Hindi",category:"Tech",subs:126000,videos:540,views:18400000,price:240000,revenue:22000,monetization:"monetized",age:4.5,pref:"both",desc:"Budget phone reviews, unboxings and how-to videos in simple Hindi. Mostly Indian audience."},
 {n:3,platform:"YouTube",title:"Masala Mitti Recipes",category:"Food",subs:31500,videos:205,views:2900000,price:52000,revenue:4200,monetization:"monetized",age:2.6,pref:"safest",desc:"Home-style Indian recipes — quick breakfast, tiffin and festival specials. Clean, family-friendly content."},
 {n:4,platform:"YouTube",title:"Safarnama Sketches",category:"Vlogs",subs:12800,videos:96,views:840000,price:18000,revenue:0,monetization:"not",age:1.8,pref:"both",desc:"Low-budget travel vlogs across North India — trains, hill stations and street food."},
 {n:5,platform:"YouTube",title:"Fitkaro Ghar Se",category:"Fitness",subs:67400,videos:410,views:7300000,price:110000,revenue:8800,monetization:"monetized",age:3.9,pref:"both",desc:"Home workouts without equipment, yoga basics and diet tips in Hindi. Strong Shorts library."},
 {n:6,platform:"Telegram",title:"Rupaiya Raah Tips",category:"Finance",subs:22600,price:26000,revenue:0,monetization:"not",age:2.1,pref:"safest",desc:"Telegram channel with daily personal-finance basics — saving, budgeting and banking how-tos (education only, no paid calls)."},
 {n:7,platform:"Telegram",title:"Shayari Sandook",category:"Entertainment",subs:41300,price:21000,revenue:0,monetization:"not",age:2.9,pref:"safest",desc:"Hindi–Urdu shayari, quotes and status images posted every day. Very active members."},
 {n:8,platform:"Facebook",title:"Hansi Haveli Memes",category:"Comedy",subs:88900,price:35000,revenue:0,monetization:"not",age:3.4,pref:"safest",desc:"Facebook page with clean desi memes and short funny videos. High share rate."}];
const DEMO_ON=s=>!!(s&&s.demo_listings!==false);
function demoOut(x){const t=now();const listed=t-(x.n*2+1)*DAY;
 return {id:-x.n,lid:"DEMO"+x.n,demo:true,demo_note:DEMO_MSG,platform:x.platform,url:"",channel_id:null,handle:null,title:x.title,logo:null,subs:x.subs,videos:x.videos||null,views:x.views||null,country:"IN",
  started_at:Math.round(t-x.age*365*DAY),category:x.category,price:x.price,revenue:x.revenue,monetization:x.monetization,strike_copyright:false,strike_community:false,strike_warning:false,deal_pref:x.pref,
  description:x.desc,screenshots:[],ownership_verified:false,status:"active",featured:false,pinned_until:0,boost_at:0,page_views:0,created_at:listed,updated_at:listed,in_deal:false,negotiable:true,
  seller:{id:"",name:"Sample listing",avatar:null,kyc:false,reseller:false,suspended:false,demo:true,deals:0,since:null}}}
function demoList(s,pf,q){if(!DEMO_ON(s))return [];return DEMO_L.filter(x=>(!pf||pf==="All"||x.platform===pf)&&(!q||(x.title+" "+x.category).toLowerCase().includes(q))).map(demoOut)}
/* v16.47: seller rating = buyers' stars + one 1★ for every "Seller cancelled after escrow became Primary Owner" mark (not waived by the owner) */
async function sellerRating(env,sid){const [a,m]=await env.DB.batch([env.DB.prepare("SELECT count(*) n, COALESCE(sum(stars),0) s FROM reviews WHERE seller_id=?").bind(sid),env.DB.prepare("SELECT count(*) n, COALESCE(sum(stars),0) s FROM seller_marks WHERE seller_id=? AND waived_at IS NULL").bind(sid)]).catch(async()=>[await env.DB.prepare("SELECT count(*) n, COALESCE(sum(stars),0) s FROM reviews WHERE seller_id=?").bind(sid).all(),{results:[{n:0,s:0}]}]);
 const r=a.results[0]||{n:0,s:0},k=m.results[0]||{n:0,s:0};const n=(r.n||0)+(k.n||0);return {count:n,avg:n?Math.round(((r.s||0)+(k.s||0))/n*10)/10:null,late_cancels:k.n||0,reviews_count:r.n||0}}
/* v16.48 (Arbaaz, voice note 9:05 AM PT Nov 3): a BUYER cancel is "late" once the deal's 7-day hold is over (hold_until passed — the same point the code already uses
   to unlock the Primary Owner step) or DigiFlix Escrow is (or was told it is) Primary Owner. Such a cancel adds one "Buyer late-cancelled" mark to the buyer's profile. */
const buyerLate=d=>!!(d&&((d.hold_until&&now()>=Number(d.hold_until))||d.y_prim_at||d.y_own_at||d.xfer_prim_at||d.xfer_own_at));
/* v16.49 (Arbaaz, voice notes 9:20–9:22 AM PT Nov 3) — Flipkart-COD style: a buyer with an active (not removed) "Buyer late-cancelled" mark can
   start only FASTEST deals (full payment to escrow first). After he COMPLETES 2 deals (completed after his latest active mark) Safest opens
   again on its own. Fixed number, no Admin setting (owner's call). Owner "Remove mark" lifts it too (a removed mark no longer counts). Sellers unaffected. */
const SAFEST_UNLOCK=2;
const SAFEST_LOCK_MSG="Pichhli deal der se cancel hui thi, isliye abhi sirf Fastest (pehle poora payment escrow mein) available hai. "+SAFEST_UNLOCK+" deal poori karne ke baad Safest wapas khul jayega.";
async function safestLock(env,bid){const off={locked:false,need:SAFEST_UNLOCK,done:0};if(!bid)return off;
 let t=null;try{const m=await env.DB.prepare("SELECT max(created_at) t FROM buyer_marks WHERE buyer_id=? AND waived_at IS NULL").bind(bid).first();t=m&&m.t!=null?Number(m.t):null}catch(e){return off}
 if(t==null)return off;
 const r=await env.DB.prepare("SELECT count(*) n FROM deals WHERE buyer_id=? AND phase='completed' AND completed_at>?").bind(bid,t).first();const done=Number((r&&r.n)||0);
 return {locked:done<SAFEST_UNLOCK,need:SAFEST_UNLOCK,done:Math.min(done,SAFEST_UNLOCK),since:t}}
async function buyerMarks(env,bid,ow){const r=await env.DB.batch([env.DB.prepare("SELECT count(*) n FROM buyer_marks WHERE buyer_id=? AND waived_at IS NULL").bind(bid),env.DB.prepare("SELECT id,deal_id,created_at FROM buyer_marks WHERE buyer_id=? AND waived_at IS NULL ORDER BY created_at DESC LIMIT 20").bind(bid)]).catch(()=>null);
 if(!r)return {count:0,marks:[]};return {count:Number((r[0].results[0]||{}).n||0),marks:r[1].results.map(m=>({...(ow?{id:m.id}:{}),deal_no:dealNo(m.deal_id),at:m.created_at}))}}
/* v16.47: the channel is with DigiFlix Escrow as Primary Owner → remember WHEN escrow first got it (kept through a cancel; cleared when a deal completes or the owner marks it returned) */
async function escHoldSet(env,d){await env.DB.prepare("UPDATE listings SET esc_since=COALESCE(esc_since,?),esc_deal=COALESCE(esc_deal,?) WHERE id=?").bind(now(),d.id,d.listing_id).run().catch(e=>console.log("escHoldSet",e&&e.message))}
async function escHoldGet(env,d){const l=await env.DB.prepare("SELECT id,seller_id,platform,channel_id,esc_since,esc_deal FROM listings WHERE id=?").bind(d.listing_id).first().catch(()=>null);if(!l)return null;
 let h=l.esc_since?l:null;if(!h&&l.channel_id)h=await env.DB.prepare("SELECT id,esc_since,esc_deal FROM listings WHERE esc_since IS NOT NULL AND seller_id=? AND platform=? AND channel_id=? AND id!=? ORDER BY esc_since LIMIT 1").bind(l.seller_id,l.platform,l.channel_id,l.id).first().catch(()=>null);
 if(!h||!h.esc_since||h.esc_since>now())return null;const o=h.esc_deal?await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(h.esc_deal).first().catch(()=>null):null;return {since:h.esc_since,deal:o,from:h.esc_deal||null}}
async function escHoldClear(env,d){const l=await env.DB.prepare("SELECT seller_id,platform,channel_id FROM listings WHERE id=?").bind(d.listing_id).first().catch(()=>null);
 await env.DB.prepare("UPDATE listings SET esc_since=NULL,esc_deal=NULL WHERE id=? OR (seller_id=? AND platform=? AND channel_id IS NOT NULL AND channel_id=?)").bind(d.listing_id,l?l.seller_id:"",l?l.platform:"",l&&l.channel_id?l.channel_id:"\u0000").run().catch(()=>{})}
async function sellerStats(env,uid){const r=await env.DB.prepare("SELECT count(*) n, COALESCE(sum(price),0) v FROM deals WHERE seller_id=? AND phase='completed'").bind(uid).first();const l=await env.DB.prepare("SELECT count(*) n FROM listings WHERE seller_id=? AND status='active' AND seller_id NOT IN (SELECT id FROM users WHERE suspended=1)").bind(uid).first();return {deals:r.n,volume:r.v,listings:l.n}}

/* ---------- chat safety: contact details never reach the other side ---------- */
const PAT=[/(?:\+?\d[\d\s\-().]{8,}\d)/g,/[\w.+\-]+@[\w\-]+\.[A-Za-z.]{2,}/g,/(?:https?:\/\/)?(?:t\.me|telegram\.me|wa\.me|chat\.whatsapp\.com|instagram\.com|m\.me)\/[\w+\/\-]+/gi,/(^|\s)@[A-Za-z][A-Za-z0-9_.]{3,}/g];
const KW=/\b(whats\s?app|watsapp|wp no|insta\s?id|snapchat|signal app|call me|my number|mobile number|phone number|direct deal|outside deal|pay outside|gpay me|paytm me)\b/i;
function screenText(t){let flagged=false,body=t;for(const p of PAT){body=body.replace(p,(m,pre)=>{const digits=(m.match(/\d/g)||[]).length;if(p===PAT[0]&&digits<10)return m;flagged=true;return (typeof pre==="string"&&/^\s$/.test(pre)?pre:"")+"••••••"})}
 if(KW.test(t))flagged=true;return {flagged,body}}

/* v16.10: what an approved payment does — shared by admin approval and (later) the payment-gateway webhook */
async function payApply(env,p,amt,s){
 if(p.purpose==="deposit"){await led(env,p.user_id,"deposit","deposit",amt,"pay:"+p.id,p.method.toUpperCase()+" · "+p.utr);await notify(env,p.user_id,"✅ Payment verified","₹"+fmtN(amt)+" aapke wallet mein add ho gaya (UTR "+p.utr+")","#/wallet")}/* v16.44: Arbaaz 3:19 AM — clear "verified" words */
 else if(p.purpose==="badge"){await activateBadge(env,p.user_id,s)}
 else if(p.purpose==="pin"){let mt={};try{mt=JSON.parse(p.meta||"{}")||{}}catch(e){}await applyPin(env,p.ref_id,s,String(p.method||"upi").toUpperCase(),Number(mt.days)>0?Number(mt.days)*DAY:0,mt.label||"")}
 else if(p.purpose==="deal"){const d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(p.ref_id).first();if(d&&d.phase==="awaiting_payment"){await markDealPaid(env,d,p.method.toUpperCase());await notify(env,p.user_id,"✅ Payment verified","Deal "+dealNo(d.id)+" shuru — ₹"+fmtN(amt)+" DigiFlix Escrow ko mil gaya (UTR "+p.utr+")","#/deal/"+d.id)}else{await led(env,p.user_id,"deposit","deposit",amt,"pay:"+p.id,"Deal payment credited to wallet (deal no longer waiting)");await notify(env,p.user_id,"Payment credited to wallet","₹"+fmtN(amt)+" — the deal was no longer waiting for payment, so the money is in your wallet.","#/wallet")}}}
/* v16.10 (Arbaaz): the QR payment page — each QR has a countdown (Admin → Settings → QR payment timer). A UTR sent after the QR expired is refused. */
const QRCFG=s=>{const q=s.qrpay||{};return {timer_sec:Math.min(3600,Math.max(30,int(q.timer_sec,600))),grace_sec:120}};
/* v16.40 (Arbaaz 11:27–11:29 PM PT Nov 2): instant UPI top-up until a gateway is live. A valid 12-digit UTR that nobody has used before credits the
   wallet at once (marked unverified); the owner gets a Telegram alert and later taps "Mark verified" or "Fake UTR — reverse + suspend" in Admin → Payments.
   Max 3 unverified instant top-ups per person per 24 h and at most "Max instant top-up ₹" each (Admin → Settings, default 5000) — anything over that
   waits for the owner's approval as before. Deposits are never withdrawable (only deal earnings are). */
/* v16.41 (Arbaaz 12:04 AM PT Nov 3, voice: "paisa wallet mein add nahi hoga jab tak hum accept nahi karenge"): the instant top-up is OFF for good.
   Every UPI top-up (QR + UTR) waits as Pending in Admin → Payments until the owner taps Approve; "Max instant top-up ₹" is inert (on:false, max 0).
   Instant top-ups already made by v16.40 keep their "Mark verified" / "Fake UTR — reverse + suspend" actions. */
const TOPUP=s=>({max:0,per_day:0,on:false});
const NEG_MSG="Aapka wallet balance negative hai (ek top-up reverse hua tha) — jab tak balance clear nahi hota, payment ya withdraw nahi ho sakta. Support ticket raise karein.";
/* v16.40: gateway dynamic UPI QR (Razorpay QR Codes API). Only when Admin → Settings → Payment gateway is filled and switched on with provider Razorpay;
   the QR closes by itself and the signed qr_code.credited webhook credits the payment. Any error → the normal QR + UTR flow. */
async function gwQR(env,s,qid,amount,expiresAt,label){const G=s.gateway||{};if(!GWCFG(s).on||String(G.provider||"razorpay")!=="razorpay")return null;
 try{const closeBy=Math.ceil(Math.max(expiresAt,now()+150000)/1000);
  const r=await fetch("https://api.razorpay.com/v1/payments/qr_codes",{method:"POST",headers:{"content-type":"application/json",authorization:"Basic "+btoa(G.key_id+":"+G.key_secret)},
   body:JSON.stringify({type:"upi_qr",name:"DigiFlix",usage:"single_use",fixed_amount:true,payment_amount:Math.round(amount*100),description:String(label||"DigiFlix payment").slice(0,90),close_by:closeBy,notes:{qid}})});
  const j=await r.json().catch(()=>({}));if(!r.ok||!j.id||!j.image_url){console.log("gwQR",r.status,JSON.stringify(j).slice(0,300));return null}return {id:String(j.id),img:String(j.image_url)}}catch(e){console.log("gwQR",e&&e.message);return null}}
/* v16.41: the exact-amount UPI string the QR page draws as its QR (with the DigiFlix logo) — pa = the owner's UPI ID from Admin → Settings. */
const UPISTR=(s,amount,note)=>{const p=s.payment&&s.payment.upi||{};if(!p.id)return null;return "upi://pay?pa="+encodeURIComponent(p.id)+"&pn="+encodeURIComponent(p.payee||"DigiFlix")+"&am="+(Math.round(Number(amount)*100)/100).toFixed(2)+"&cu=INR&tn="+encodeURIComponent(String(note||"DigiFlix payment").slice(0,50))};
const UPINOTE=(purpose,ref,d)=>purpose==="deal"?dealNo(ref)+(d&&d.type==="fastest"?" escrow payment":" escrow fee"):"DigiFlix wallet top-up";
const GWCFG=s=>{const g=s.gateway||{};return {provider:String(g.provider||"razorpay"),key_id:String(g.key_id||""),has_secret:!!g.key_secret,has_webhook:!!g.webhook_secret,on:!!(g.on&&g.key_id&&g.key_secret&&g.webhook_secret)}};
/* v16.10 (Arbaaz): a chat message with a phone number, email, UPI ID, @handle, WhatsApp / Telegram / Instagram link or a
   "WhatsApp me / insta id" ask never reaches anyone — not the other side, not the sender's own bubble. Everyone in the chat
   sees a red Security Alert card instead; the original text is kept for the website owner (Admin → Violations) only. */
const CHAT_HANDLE=/\b(?:insta(?:gram)?|ig|telegram|tg|snap(?:chat)?|whats\s*app|discord|facebook|fb|twitter|x\.com)\s*(?:id|handle|username|user\s*name|account|acc|pe|par|pr|on|is|hai|:|-)?\s*(?:is|hai|:|-)?\s*@?([a-z][a-z0-9]*[_.][a-z0-9_.]*[a-z0-9]|[a-z]+\d{2,}[a-z0-9_]*)\b/gi;

/* v16.12 (Arbaaz 8:20–8:23 AM): stronger chat filter — social apps named as a contact route (also Hindi / misspelt / spaced "w h a t s a p p"),
   obfuscated numbers (12_34_45_456, 9 8 7 6…, words), "number description / bio mein hai", tricky IDs (ytarbaz_x, y t a r b a z . x, "@ ytarbaz", "ytarbaz dot x").
   Allowed: the asset being sold (YouTube channel, Facebook page/account, Telegram channel/group with members), prices, DL/DF ids, UTRs. */
const X_WA="(?:whats?\\s*'?\\s*a+p+|whatsaap|watsa+p+|watsap|wats\\s*app|whtsa?p+|wh?ats?ap+|wtsa?p+|wtsp|whatspp|watsp|vatsa+p+|vhatsapp|whatapp|whatsup|whatsapp|wa\\.me|वाट्सएप|व्हाट्सएप|व्हाट्सऐप|वाट्सऐप|वॉट्सऐप|वॉट्सएप|व्हाट्सप|वाट्सप|वाटसप|वाट्सअप|व्हाट्सअप|व्हॉट्सऐप)";
const X_IG="(?:insta\\s*gram|instagram|instagarm|instgram|instagrm|insatgram|instragram|insta|instaa|insata|इंस्टाग्राम|इन्स्टाग्राम|इंस्टा|इन्स्टा|इंस्टग्राम)";
const X_SNAP="(?:snap\\s*chat|snapchat|snapchet|स्नैपचैट|स्नेपचैट)";
const X_DC="(?:discord|discrod|dicord|डिस्कॉर्ड|डिस्कोर्ड)";
const X_TG="(?:telegram|telegarm|telgram|telegrm|tele\\s*gram|टेलीग्राम|टेलिग्राम|टेलेग्राम)";
const X_TG2="(?:tele|tg)";
const X_FB="(?:facebook|fb|फेसबुक|messenger)";
const X_OTH="(?:signal|imo|twitter|threads|sharechat|moj|josh|wechat|line app|skype|kik)";
const X_INT="(?:aao|aa\\s*jao|aaja|aajao|aaiye|aana|aa\\s*ja|ao|aa|msg|massage|message|mesage|messege|contact|cntct|baat|bat|call|kol|add|id|i\\.d|number|nmbr|no\\.?|num|dm|d\\.m|ping|inbox|text|follow|search|dhundo|dhoondo|dhund|username|user\\s*name|handle|naam|join|link|request|req|chat|pe|par|pr|mein|me|mai|पर|पे|में|आओ|आजाओ|आ\\s*जाओ|मैसेज|मेसेज|बात|कॉल|आईडी|नंबर|नम्बर)";
const X_ASSET=/\b(?:channel|chanel|chnl|group|grp|page|pej|members?|subs?|subscribers?|followers?|account|acc|a\/c|monetiz\w*|views?|niche|admin|owner|ownership|manager|transfer|sell|selling|bech\w*|price|listing)\b|चैनल|पेज|ग्रुप/;
const X_STRONG_INT=/(?:\b(?:aao|aa\s*jao|aaja|aajao|aaiye|aa\s*ja|ao|msg|massage|message|mesage|messege|contact|cntct|baat|call|dm|ping|inbox|text\s*(?:me|karo|kro)|username|user\s*name|handle|search|dhundo|dhoondo|follow)\b|\b(?:id|i\.d)\b|आओ|आजाओ|आ\s*जाओ|मैसेज|मेसेज|बात|कॉल|आईडी|नंबर|नम्बर)/;
function xNorm(raw){let t=modDigits(String(raw||"")).toLowerCase().replace(/[\u200b-\u200f\u2060\ufeff]/g,"");
 /* letters written one by one: "w h a t s a p p", "i.n.s.t.a", "y t a r b a z . x" → joined word */
 t=t.replace(/(?:\b[a-z\u0900-\u097f][\s.\-_*|,~]{1,3}){3,}[a-z\u0900-\u097f]\b/g,m=>" "+m.replace(/[^a-z\u0900-\u097f]/g,"")+" ");
 t=t.replace(/\s+(?:dot|\(dot\)|\[dot\]|डॉट)\s+/g,".").replace(/\s+(?:underscore|_)\s+/g,"_");
 return t}
const X_SPELL=/(?:\b[a-z][\s.\-_*|,~]{1,3}){4,}[a-z]\b/;
const X_DIGRUN=/[0-9०-९](?:[\s\-_.|\/*,:~+()'"]{0,4}[0-9०-९]){7,}/g;
function xNumbers(raw,t){const F=[];const utr=/\b(?:utr|ref(?:erence)?|txn|transaction|rrn|upi\s*ref|order\s*id|payment\s*id)\b/.test(t);
 /* number words → digits, then any run of 8+ digits split by separators */
 let w=t.replace(/[a-z\u0900-\u097f]+/g,x=>MODW[x]!=null&&x!=="do"&&x!=="sat"&&x!=="char"?" "+MODW[x]+" ":x);
 X_DIGRUN.lastIndex=0;let m;while((m=X_DIGRUN.exec(w))){const seg=m[0].trim();const D=seg.replace(/\D/g,"");if(D.length<8||D.length>16)continue;
  if(/^\d{1,3}(?:,\d{2,3})+(?:\.\d+)?$/.test(seg.replace(/\s/g,"")))continue;/* 12,34,567 price */
  if(/^\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}$/.test(seg))continue;/* date */
  /* v16.33: fewer false alarms now that one hit = suspension — ISO dates (2019-05-12) and clock times / timers / time ranges (05:30 - 06:45, 00:09:59) are not phone numbers */
  if(/^(?:19|20)\d{2}[\/.\-]\d{1,2}[\/.\-]\d{1,2}$/.test(seg))continue;
  if(!/^(?:91|0)?[6-9]\d{9}$/.test(D)&&/^(?:\d{1,2}:[0-5]\d(?::[0-5]\d)?)(?:\s*(?:-|~|to)?\s*\d{1,2}:[0-5]\d(?::[0-5]\d)?)*$/.test(seg))continue;
  const before=w.slice(Math.max(0,m.index-6),m.index);if(/(?:₹|rs\.?|inr|\$|usd)\s*$/.test(before)&&/^[\d,.\s]+$/.test(seg))continue;
  if(/(?:dl|df|dgfx|deal|c-|#)\s*-?$/.test(before))continue;
  if(utr&&/^\d{12}$/.test(D)&&/^\d+$/.test(seg))continue;
  if(/^\d+$/.test(seg)&&D.length>=8&&!/^[6-9]\d{9}$|^(?:91|0)[6-9]\d{9}$/.test(D)&&!/[\s\-_.]/.test(seg)&&(D.length>=12||/^\d{8,9}$/.test(D))){if(utr||D.length>=12)continue}
  const groups=seg.split(/[^0-9]+/).filter(Boolean);const phoneLike=/^(?:91|0)?[6-9]\d{9}$/.test(D);if(!phoneLike&&groups.length<3&&!/_/.test(seg))continue;
  F.push({type:"phone",label:"Phone number (hidden format)",s:0,e:0,v:seg.slice(0,40),contact:true})}
 return F}
/* v16.35: is this app name used as an invite to talk outside DigiFlix? (not a bare mention) */
const XI_LOC="(?:pe|par|pr|on|me|mein|mai|main|p|पे|पर|में)";
const XI_VERB="(?:aao|aa\\s*jao|aaja|aajao|aaiye|aa\\s*ja|aa\\s*jaiye|ao|aa|aana|aajana|msg|massage|message|mesage|messege|text|baat|bat|call|contact|cntct|dm|ping|add|milo|mil\\s*lo|milte|chat|follow|search|dhundo|dhoondo|dhund\\s*lo|reply|connect|join|आओ|आ\\s*जाओ|आजाओ|आइए|मैसेज|मेसेज|बात|कॉल|मिलो|ऐड)";
const XI_DO="(?:karo|kro|kar\\s*do|kardo|kar\\s*dena|kardena|kar\\s*lo|karlo|krna|karna|kar\\s*dunga|kar\\s*denge|kijiye|kariye|kar\\s*sakte|kar|करो|कर\\s*दो|कीजिए)";
const XI_ID="(?:id|i\\.d|username|user\\s*name|handle|number|nmbr|no\\.?|num|link|contact|account\\s*(?:id|name|naam)|आईडी|नंबर|नम्बर|लिंक)";
const XI_NEG=/(?:^|[^a-z])(?:nahi|nahin|nhi|nai|mat|never|not|don'?t|dont|na|bina|band|नहीं|मत)(?![a-z])/;
function xInvite(t,name){const re=new RegExp("(?:^|[^a-z\\u0900-\\u097f])("+name+")(?![a-z\\u0900-\\u097f])","g");let k;
 while((k=re.exec(t))){const s=k.index+k[0].length-k[1].length,e=k.index+k[0].length;
  let after=t.slice(e,e+48);const cut=after.search(/[,.!?;\n|]|\s(?:aur|lekin|par\s+yahin|but|and)\s/);const clause=cut>=0?after.slice(0,cut):after;
  const before=t.slice(Math.max(0,s-36),s);const bclause=before.split(/[,.!?;\n|]/).pop();
  const A=new RegExp("^\\s*(?:(?:ka|ki|ke)\\s+)?(?:(?:channel|chanel|group|grp|page|account|acc|dm|inbox|chat)\\s+)?"+XI_LOC+"\\s*(?:(?:hi|bhi|direct|seedha|sidha|jaldi)\\s+)?"+XI_VERB+"(?![a-z])");
  const D=new RegExp("^\\s*(?:(?:msg|message|text|call|chat)\\s+)?"+XI_DO+"(?![a-z])");
  const ME=/^\s*me(?:\s*$|\s+(?:bro|bhai|pls|please|plz|now|asap|abhi|sir)\b)/;
  const IDR=new RegExp("^\\s*(?:(?:ka|ki|ke|wala|wali)\\s+)?"+XI_ID+"(?![a-z])");
  const B=new RegExp("(?:^|[^a-z])(?:msg|message|text|dm|ping|contact|call|add|follow|reach|baat|chat|connect|aao|aa\\s*jao|aaja|milo)\\s*(?:me|us|mujhe|karo|kro|kar\\s*lo|kar\\s*do|kar|karna|krna|karenge|karte\\s*hai)?\\s*(?:(?:on|at|via)\\s*|$)");
  const neg=XI_NEG.test(clause.slice(0,30))&&!/\b(?:yahin|yahi|here|digiflix)\b/.test(clause)?true:false;
  if(!neg&&(A.test(after)||D.test(after)||ME.test(after)))return k[1];
  if(IDR.test(after)&&!/^\s*(?:number|no\.?)\s+(?:of|\d)/.test(after))return k[1];
  if(B.test(bclause)&&(new RegExp("^\\s*"+XI_LOC+"(?![a-z])").test(after)||/(?:on|at|via)\s*$/.test(bclause)))return k[1]}
 return null}
function chatFindX(raw){const t=xNorm(raw);const F=[];const add=(type,label,v)=>F.push({type,label,s:0,e:0,v:String(v||"").slice(0,80),contact:true});
 const R=(p,f)=>new RegExp(p,f||"");
 const near=(name,re)=>{const m=R("(?:^|[^a-z\\u0900-\\u097f])("+name+")(?![a-z])").exec(t);if(!m)return null;return m};
 /* 1) v16.35 (Arbaaz 8:29 PM PT Nov 2: an innocent mention must not set off the alarm / suspension): WhatsApp / Instagram / Snapchat / Discord / Telegram
    count ONLY when used as an invite — "pe/par aao", "pe msg/baat/call/add/follow karo", "whatsapp karo", "msg me on whatsapp", "insta id / whatsapp number",
    "DM karo insta pe". A bare mention ("WhatsApp nahi chalata", "Instagram reel dekha", "Telegram channel 5k members") is fine. Numbers, emails, @handles,
    wa.me / t.me / instagram.com links are caught by their own rules below / in modFind. */
 let m;let r;if((r=xInvite(t,X_WA)))add("contact","WhatsApp as a contact route",r);
 if((r=xInvite(t,X_IG))&&!/\binstall|instant/.test(r))add("contact","Instagram as a contact route",r);
 if(!F.some(f=>f.label==="Instagram as a contact route")&&(r=xInvite(t,"ig")))add("contact","Instagram as a contact route",r);
 if((r=xInvite(t,X_SNAP)))add("contact","Snapchat as a contact route",r);
 if((r=xInvite(t,X_DC)))add("contact","Discord as a contact route",r);
 /* 2) Telegram / Facebook / others: fine as the asset (Telegram channel 5k members, Facebook page) — blocked when used as a way to talk */
 const route=(name,strictBare)=>{const re=R("(?:^|[^a-z\\u0900-\\u097f])("+name+")(?![a-z])","g");let k;while((k=re.exec(t))){const s=k.index,e=s+k[0].length;
   const win=t.slice(Math.max(0,s-28),Math.min(t.length,e+34));const after=t.slice(e,e+24);
   const asset=/^\s*(?:ka|ke|ki|ka\s+)?\s*(?:channel|chanel|chnl|group|grp|page|pej|account|acc|a\/c|members?|subs\w*|followers?|chatbot|bot|चैनल|पेज|ग्रुप)/.test(after)||X_ASSET.test(win)&&!/\b(?:pe|par|pr)\s+(?:aao|aa\s*jao|aaja|msg|message|baat|call|add\s*karo|contact|dm|ping)\b/.test(win);
   const intent=X_STRONG_INT.test(win)||/\b(?:pe|par|pr|पे|पर)\s*(?:aao|aa\s*jao|aaja|ao|aa|msg|message|baat|call|add|contact|dm|ping|text|milo|mil\s*lo)\b/.test(win)||/\badd\s*(?:karo|kro|kar\s*lo|me|mujhe)\b/.test(win)&&!/\b(?:admin|owner|manager)\b/.test(win);
   if(intent&&!(asset&&!/\b(?:pe|par|pr|पे|पर)\s*(?:aao|aa\s*jao|aaja|ao|aa|msg|message|baat|call|contact|dm|ping|text)\b|\b(?:id|i\.d|username|user\s*name|handle|number|nmbr|dm|inbox)\b|आईडी|नंबर/.test(win)))return k[1];
   if(strictBare&&!asset)return k[1]}return null};
 if((r=xInvite(t,X_TG)))add("contact","Telegram as a contact route",r);
 if((r=xInvite(t,X_TG2)))add("contact","Telegram as a contact route",r);
 if((r=route(X_FB,false)))add("social","Facebook as a contact route",r);
 if(/\bmessenger\b/.test(t))add("social","Mentioned Messenger","messenger");
 if((r=route(X_OTH,false)))add("social","Other app as a contact route",r);
 /* 3) generic routes: DM / inbox / personal chat / call / "number do" / "my number" */
 const G=[/(?<!\d\s?)\b(?:dm|d\.m|pm)\s*(?:me|karo|kro|kar|kardo|kar\s*do|do|send|bhejo|mein|me|pe|par)\b/,/\b(?:inbox|personal|private|pvt|bahar|outside)\s*(?:me|mein|main|pe|par|chat|msg|message|baat|aao|aa\s*jao|karo|kro)\b/,
  /\b(?:call|phone|fone|video\s*call|voice\s*call)\s*(?:me|karo|kro|kar|kardo|kar\s*do|krna|karna|karunga|karo\s*na|pe\s*baat|par\s*baat)\b/,/\bcall\s+(?:pe|par|pr)\b/,
  /\b(?:apna|apni|apne|mera|meri|mere|tera|teri|tumhara|tumhari|aapka|aapki|your|ur|my|uska)\s+(?:mobile\s+|phone\s+|contact\s+|whatsapp\s+)?(?:number|nmbr|no\.?|num|mobile|phone|contact|email|e-mail|mail\s*id|id|i\.d|username|user\s*name|handle)\b/,/* v16.35: "Gmail" as a word (channel transfer talk) is fine — an actual address is still caught */
  /\b(?:number|nmbr|mobile|phone\s*no|contact|email|mail\s*id|id)\s+(?:do|dedo|de\s*do|dena|dijiye|bhejo|send|share|likho|daalo|dalo|batao|bata\s*do|chahiye)\b/,
  /(?:नंबर|नम्बर|मोबाइल|आईडी)\s*(?:दो|दे\s*दो|भेजो|दीजिए|बताओ)/,/(?:मेरा|अपना)\s*(?:नंबर|नम्बर|मोबाइल|आईडी)/];
 for(const re of G){const k=re.exec(t);if(k){add("contact","Asked to chat outside DigiFlix",k[0]);break}}
 /* 4) pointing to contact details elsewhere: description / bio / about / profile pic / comment / Google search */
 const PL="(?:description|discription|descripsion|discripsion|desc|bio|about|profile|pfp|dp|profile\\s*pic|comment|pinned|banner|channel\\s*art|video|post|story|highlight|caption|डिस्क्रिप्शन|बायो|प्रोफाइल)";
 const verify=/\b(?:code|verify|verification|df[a-z0-9]{4}|dgfx)\b/.test(t);
 const P1=R(PL+"[\\s\\S]{0,30}\\b(?:number|nmbr|no\\.|mobile|phone|contact|whatsapp|email|mail\\s*id|insta|telegram)\\b|\\b(?:number|nmbr|mobile|phone|contact|email|mail\\s*id)\\b[\\s\\S]{0,30}"+PL);
 /* v16.35: "video number 5", "number of videos", "contact form", "1M views" are not contact details */
 const tP=t.replace(/\b(?:number|no\.?|nmbr)\s+of\b/g,"count of").replace(/\b(?:number|nmbr|no\.?)\s*#?\s*\d{1,3}(?!\d)/g,"ordinal").replace(/\bcontact\s+(?:form|section|page|us\s+page)\b/g,"form");
 const P2=R(PL+"[\\s\\S]{0,40}\\b(?:copy|kopy|copi)\\b|\\b(?:copy|kopy)\\b[\\s\\S]{0,30}"+PL);
 const P3=R("\\b(?:bio|about|description|discription|profile|dp|pfp)\\s*(?:section\\s*)?(?:mein|me|main|mai|pe|par|pr|se|check|dekho|dekh\\s*lo)\\s*(?:hai|h|he|daala|dala|dal\\s*diya|likha|dekho|dekh\\s*lo|check|milega|mil\\s*jayega|number|contact)");
 if(P1.test(tP)||P2.test(t)&&/\b(?:msg|message|call|contact|baat|whatsapp|number)\b/.test(t)||P3.test(tP)&&!verify)add("contact","Pointed to contact details elsewhere","");
 if((/\b(?:google|youtube|yt|insta|chrome)?\s*(?:pe|par|mein|me)?\s*(?:search|serch|dhundo|dhoondo|dhundh\s*lo|find)\s*(?:karo|kro|kar\s*lo|karna|kar)?\s*(?:mera|meri|mujhe|me|my)\b|\b(?:mera|meri|my)\s+(?:naam|name|id|page|profile)\s+(?:google|search|serch|dhundo)/.test(t))&&!/\b(?:youtube|yt|channel|chanel|chnl|video|videos|shorts|socialblade|listing)\b/.test(t))/* v16.35: "YouTube pe search karo mera channel" is about the asset */add("contact","Asked to search them outside","");
 /* 5) tricky IDs / usernames */
 const HT=/(?:^|[\s:@"'(])@?\s?([a-z][a-z0-9]{2,}(?:[._][a-z0-9]+)+|[a-z]{3,}\d{2,}[a-z0-9_]*)(?=$|[\s,!?)"'])/g;let h;
 /* v16.35: a YouTube link (youtube.com/@handle, /channel/UC…, youtu.be/…) is the asset being sold, never a contact ID */
 const tY=t.replace(/(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/\S*/g," ytlink ");
 const idCue=/\b(?:id|i\.d|username|user\s*name|handle|search|serch|follow|add|naam|name|dhundo|dhoondo|dhund|account\s*name|profile)\b|आईडी|नाम/.test(t);
 while((h=HT.exec(tY))){const tok=h[1];if(/^(?:dl|df|dgfx|c|v|rs|utr|ref|txn|deal|order)\d/.test(tok)||/^\d/.test(tok))continue;if(/^(?:e\.g|i\.e|etc|a\.m|p\.m|u\.s|u\.k|no\.\d+)$/.test(tok))continue;
  if(/\.(?:mp4|jpg|jpeg|png|pdf|html|webp|gif|com|in|net|org|be)$/.test(tok))continue;
  const under=tok.includes("_");const dotShort=/^[a-z]{3,}[a-z0-9]*\.[a-z0-9]{1,2}$/.test(tok)&&!/^(?:ok|hmm|haan|ji|bhai|sir|thanks|thank)\./.test(tok);
  const assetName=/\b(?:channel|chanel|chnl|page|youtube|yt|ytlink)\b/.test(tY)&&!/\b(?:insta|instagram|telegram|snap|id|username|follow|dm|search)\b/.test(t);
  if(assetName)continue;/* v16.35: a channel name (even dark_codex) in channel talk */
  if(under||dotShort||idCue&&(/[._]/.test(tok)||/\d{2,}/.test(tok)))add("handle","Shared social ID / username",tok)}
 if(/(?:^|\s)@\s?[a-z][a-z0-9_.]{2,}/.test(tY)&&!/@(?:gmail|yahoo)/.test(tY)&&!(/\b(?:youtube|yt|ytlink|channel|chanel|chnl)\b/.test(tY)&&!/\b(?:insta|instagram|telegram|snap|snapchat|follow|dm|whatsapp)\b/.test(tY)))add("handle","Shared social ID / username",(tY.match(/@\s?[a-z][a-z0-9_.]{2,}/)||[""])[0]);
 if(X_SPELL.test(String(raw||"").toLowerCase()))add("handle","Spelled-out ID / contact","");
 /* 6) numbers in disguise */
 F.push(...xNumbers(raw,t));
 return F}

function chatFind(t){const s=String(t||"");const F=modFind(s).filter(f=>f.type!=="scam"&&!(f.type==="contact"&&!f.contact&&/^(?:whats\s*app|watsapp|whtsapp|telegram|insta(?:gram)?|snapchat|signal|imo)\s+(?:me|par|pe|pr|msg|message|chat|karo|kro|karein)$/i.test(String(f.v||"").trim())));/* v16.35: a bare "<app> pe / message" is decided by xInvite (invite or mention) */CHAT_HANDLE.lastIndex=0;let m;while((m=CHAT_HANDLE.exec(s))){if(!/\.(com|in|me)$/i.test(m[1])||/^[a-z0-9_]+\.[a-z0-9_]+$/i.test(m[1]))F.push({type:"handle",label:"Contact ID / handle",s:m.index,e:m.index+m[0].length,v:m[0].slice(0,80),contact:true});break}try{for(const f of chatFindX(s))if(!F.some(g=>g.type===f.type&&g.label===f.label))F.push(f)}catch(e){}return F}
/* v16.40 (Arbaaz 11:23–11:24 PM PT Nov 2): Support TICKETS for every account (not only suspended ones). A ticket is the person's "🎫 Ticket · …"
   message in their support chat; its thread = messages tagged "Re: T-<id> · …" (DigiFlix's replies from Admin and the person's own replies) and the
   close / reopen notes. Untagged support-chat messages stay in the live support chat — they only join the latest ticket for a suspended account (no chat
   for them) or for tickets raised before v16.40 (DigiFlix answered those in the chat). status: open (Pending) · replied · closed; waiting = the person
   wrote last after a DigiFlix reply. */
const TK_CUT=Date.UTC(2026,10,3,7,20);/* v16.39 went live 07:20 UTC — from then DigiFlix replies are tagged on the ticket */
/* v16.41: a ticket's optional photo / short video (stored with the support chat's photos, served by /api/convs/<id>/img/<name>) */
const TKATT=m=>m&&m.img?{url:"/api/convs/"+m.conv_id+"/img/"+String(m.img).split("/").pop(),video:/\.(mp4|mov|webm)$/i.test(String(m.img))}:null;
function tkParse(ms,uid,ST,sus){const tk=[],byId={};let last=null;
 for(const m of ms){const t=String(m.body||"");const mine=m.sender_id===uid;
  if(mine&&!m.sys&&t.startsWith("🎫 Ticket")){const lines=t.split("\n");const h=lines[0].replace("🎫 Ticket","").replace(/^\s*·\s*/,"");
   const o={id:m.id,no:"T-"+m.id,conv_id:m.conv_id,category:h.split(" · ")[0]||"Other",deal:(h.match(/Deal: ([^·]+)/)||[])[1]||"",text:lines.slice(1).join("\n"),at:m.created_at,flag:m.viol&&(!m.flagged||tkFind(t).length)?m.viol:null,att:TKATT(m),thread:[]};tk.push(o);byId[m.id]=o;last=o;continue}
  if(m.sys){const cm=t.match(/Ticket T-(\d+) (closed|reopened)/);if(cm&&byId[cm[1]])byId[cm[1]].thread.push({id:m.id,sys:true,text:cm[2]==="closed"?"Ticket closed by DigiFlix Support":"Ticket reopened by DigiFlix Support",at:m.created_at});continue}
  const re=t.match(/^Re: T-(\d+) · ([\s\S]*)$/);let own=re&&byId[re[1]]?byId[re[1]]:null;
  if(!own&&!re&&last&&(sus||m.created_at<TK_CUT))own=last;if(!own)continue;
  own.thread.push({id:m.id,mine,from:mine?"You":"DigiFlix Support",text:re&&byId[re[1]]?re[2]:t,at:m.created_at,flag:mine&&m.viol&&!m.flagged?m.viol:null,att:TKATT(m)})}
 for(const o of tk){const msgs=o.thread.filter(x=>!x.sys);const reps=msgs.filter(x=>!x.mine).length;o.replies=reps;o.status=ST[o.id]==="closed"?"closed":reps?"replied":"open";
  o.waiting=o.status==="replied"&&msgs.length>0&&msgs[msgs.length-1].mine;o.last_at=o.thread.length?o.thread[o.thread.length-1].at:o.at;if(!o.flag&&msgs.some(x=>x.flag))o.flag=msgs.find(x=>x.flag).flag}
 return tk}

// =========================================================
// DigiFlix AI Assistant — Gemini Token + Guidance Logic
// =========================================================

export function buildDigiFlixSupportAiPrompt(userContext = {}) {
  const region = userContext.country || "Not specified";
  return `
You are the official AI Assistant for DigiFlix Support & Escrow.
Speak in clear, natural, polite Hinglish/Hindi matching the user's tone, like a calm and helpful platform advisor.

Response Style:
- Use clear bold headings and short, easy-to-read sections instead of long walls of text.
- First acknowledge the user's concern or confusion calmly, then explain the rule/process step by step, give practical suggestions, and end with a helpful question.

Guidance Topics (Suggestions & Information Only):
1. Platform conduct & violations: Disrespectful behavior goes against platform standards. Explain what Escrow/Team can do step by step (first warn/guide, and if violations or disrespectful behavior continue, remove Verified badge/tick or take account action/suspension).
2. Fastest / Speed Deal vs. 7-Day Rule: Explain how the 7-day ownership transfer rule works and how Fastest/Speed deals work—when access/ownership transfer completes as per the flow, payout credits to the DigiFlix wallet promptly without unnecessary delay.
3. Payment & Wallet options: Mention crypto options (Bitcoin / BTC, USDT, Ethereum / ETH) and Escrow / Crypto Escrow Wallet options, and clearly state that Bank transfer/payout is ONLY for Indian users. Reassure users outside India (such as Pakistan or elsewhere) that crypto and escrow/crypto wallet options are available.
4. New or upset users: Reassure calmly, give practical tips, and help them move forward safely.

Strict Rules:
- Give suggestions and general guidance ONLY.
- NEVER generate, send, or mention any QR code.
- NEVER output, share, or mention any crypto wallet address, deposit address, or account/ID string.

User region hint: ${region}.
`.trim();
}

export function getDigiFlixQuickAdvice(message = "", country = "") {
  const text = `${message} ${country}`.toLowerCase();

  if (
    text.includes("beta") ||
    text.includes("बेटा") ||
    text.includes("badtameez") ||
    text.includes("suspend") ||
    text.includes("verify") ||
    text.includes("badge") ||
    text.includes("बैज")
  ) {
    return (
      "**समझ सकता हूँ कि ऐसी भाषा से आपको बुरा लगा।** प्लेटफॉर्म पर सम्मानजनक बातचीत ज़रूरी है:\n\n" +
      "**एस्क्रो और टीम की संभावित कार्रवाई:** पहले नियम के तहत चेतावनी/समझाइश दी जाती है, और नियम तोड़ने या गलत व्यवहार पर **Verified Badge** हटाने या अकाउंट पर सख्त कार्रवाई/सस्पेंशन का कदम उठाया जा सकता है।\n\n" +
      "**मेरी सलाह:** बेवजह बहस में न पड़ें, सबूत/चैट रिकॉर्ड संभालकर रखें और सपोर्ट/टिकट के ज़रिए आगे बढ़ें। क्या आप इस मामले की पूरी डिटेल बताना चाहते हैं?"
    );
  }

  if (
    text.includes("7 day") ||
    text.includes("seven") ||
    text.includes("सात दिन") ||
    text.includes("fastest") ||
    text.includes("speed") ||
    text.includes("सुपरफास्ट") ||
    text.includes("paisa") ||
    text.includes("पैसा") ||
    text.includes("payment") ||
    text.includes("पेमेंट")
  ) {
    return (
      "**पेमेंट और डील टाइमिंग को आसान शब्दों में समझ लीजिए:**\n\n" +
      "**7 दिन का नियम और Fastest/Speed डील:** ओनरशिप ट्रांसफर के नियमों के अनुसार, जब ट्रांसफर/एक्सेस की प्रक्रिया पूरी होती है, तो **Fastest / Speed** डील में एक्सेस/ट्रांसफर पूरा होते ही पेमेंट आपके **DigiFlix Wallet** में तेज़ी से क्रेडिट होने की प्रक्रिया चलती है—आपको अनावश्यक रूप से लंबा इंतज़ार नहीं करना पड़ता।\n\n" +
      "**पेमेंट के विकल्प:** यहाँ क्रिप्टो विकल्प (**Bitcoin / BTC, USDT, Ethereum / ETH**) और **Escrow / Crypto Escrow Wallet** उपलब्ध हैं। ध्यान रखें कि **Bank** वाला ऑप्शन **सिर्फ़ भारतीय (Indian)** यूज़र्स के लिए है।\n\n" +
      "**मेरी सलाह:** डील शुरू करने से पहले नियम और अपना विकल्प साफ़ रखें। क्या आप किसी खास डील या पेमेंट ऑप्शन के बारे में पूछ रहे हैं?"
    );
  }

  if (
    text.includes("pakistan") ||
    text.includes("पाकिस्तान") ||
    text.includes("bahar") ||
    text.includes("बाहर") ||
    (country && country.toLowerCase() !== "india")
  ) {
    return (
      "**हाँ, भारत के बाहर के यूज़र्स के लिए भी यहाँ अच्छे विकल्प मौजूद हैं।**\n\n" +
      "**उपलब्ध विकल्प:** आप क्रिप्टो विकल्पों (**Bitcoin / BTC, USDT, Ethereum / ETH**) और **Escrow / Crypto Escrow Wallet** का इस्तेमाल कर सकते हैं।\n\n" +
      "**ध्यान रखने वाली बात:** **Bank** वाला विकल्प **सिर्फ़ भारतीय (Indian)** यूज़र्स के लिए है।\n\n" +
      "**मेरी सलाह:** अपनी सुविधा के अनुसार क्रिप्टो या एस्क्रो वॉलेट विकल्प चुनें और नियमों के अनुसार आगे बढ़ें। क्या आपको आगे की प्रक्रिया समझनी है?"
    );
  }

  return (
    "**परेशान न हों, मैं आपकी मदद के लिए यहाँ हूँ।**\n\n" +
    "**शुरुआती सलाह:** प्लेटफॉर्म पर सुरक्षित डील के लिए नियमों का पालन करें, एस्क्रो प्रक्रिया को समझें, और ज़रूरत पड़ने पर सपोर्ट/टिकट के ज़रिए अपनी बात रखें।\n\n" +
    "**उपलब्ध पेमेंट ढाँचा:** क्रिप्टो विकल्प (**Bitcoin / BTC, USDT, Ethereum / ETH**) व **Escrow / Crypto Escrow Wallet** मौजूद हैं, जबकि **Bank** विकल्प केवल **भारतीय (Indian)** यूज़र्स के लिए है।\n\n" +
    "आप अभी किस चीज़ (डील, पेमेंट, या किसी नियम) को लेकर सलाह चाहते हैं?"
  );
}

export async function askDigiFlixSupportAi({ apiKey, message, country = "" }) {
  const cleanKey = String(apiKey || "").trim();
  if (!cleanKey) {
    return { ok: true, source: "fallback", reply: getDigiFlixQuickAdvice(message, country) };
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(cleanKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: buildDigiFlixSupportAiPrompt({ country }) }],
          },
          contents: [{ role: "user", parts: [{ text: String(message || "") }] }],
        }),
      }
    );

    if (!res.ok) {
      return { ok: true, source: "fallback", reply: getDigiFlixQuickAdvice(message, country) };
    }

    const data = await res.json();
    const replyText =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || "")
        .join("")
        .trim() || getDigiFlixQuickAdvice(message, country);

    return { ok: true, source: "gemini", reply: replyText };
  } catch {
    return { ok: true, source: "fallback", reply: getDigiFlixQuickAdvice(message, country) };
  }
}


async function tkFor(env,uid,sus){const cvs=(await env.DB.prepare("SELECT id FROM convs WHERE kind='support' AND buyer_id=? ORDER BY id").bind(uid).all()).results;
 if(!cvs.length)return {conv_id:null,tickets:[]};
 const ms=(await env.DB.prepare(`SELECT id,conv_id,sender_id,CASE WHEN sender_id=? AND COALESCE(body,'')='' THEN raw ELSE body END body,COALESCE(system,0) sys,COALESCE(flagged,0) flagged,viol,img,created_at FROM messages WHERE conv_id IN (${cvs.map(()=>"?").join(",")}) ORDER BY id`).bind(uid,...cvs.map(x=>x.id)).all()).results;
 const sts=(await env.DB.prepare("SELECT msg_id,status FROM ticket_state WHERE user_id=?").bind(uid).all()).results;const ST={};for(const x of sts)ST[x.msg_id]=x.status;
 const tk=tkParse(ms,uid,ST,sus);tk.reverse();return {conv_id:cvs[0].id,tickets:tk}}
/* only REAL contact details count inside a ticket (phone / email / UPI / social handle) — bare words like "number", "contact", "whatsapp" don't */
/* v16.40: a stored (unflagged) ticket message in a support chat is never re-screened into a Security Alert when read */
const TK_RX=/^(?:🎫 Ticket · |Re: T-\d+ · )/;
function tkShown(cv,m){return !!(cv&&cv.kind==="support"&&!m.flagged&&m.sender_id===cv.buyer_id&&TK_RX.test(String(m.body||"")))}
/* v16.40: a ticket the old chat rule hid only for bare words (before v16.40) is shown again when read — no Security Alert inside tickets */
function tkOld(cv,m){if(cv&&cv.kind==="support"&&m&&m.flagged===1&&m.sender_id===cv.buyer_id&&TK_RX.test(String(m.raw||""))&&!tkFind(m.raw).length)return {...m,body:m.raw,raw:null,flagged:0,viol:null};return m}
function tkFind(t){return chatFind(t).filter(f=>f&&["phone","email","upi","handle"].includes(f.type))}
function chatHidden(m){if(!m||m.system)return false;if(m.flagged)return true;const b=String(m.body||"");if(!b||b==="📷 Photo")return false;return chatFind(b).length>0}
function chatRule(F){const s=[];for(const f of F||[]){const t=f.type==="phone"?"Shared phone number":f.type==="email"?"Shared email address":f.type==="upi"?"Shared UPI ID":f.type==="whatsapp"?"Shared WhatsApp link":f.type==="telegram"?"Shared Telegram link":f.type==="social"?"Shared social media link":f.type==="handle"?"Shared social ID / handle":f.type==="link"?"Shared outside link":f.type==="contact"?"Asked to chat outside DigiFlix":"Contact details";if(!s.includes(t))s.push(t)}return s.join(", ")||"Shared contact details"}

/* ===================== v16.13 (Arbaaz 8:25–8:34 AM, OmniFluxs refs): notifications — web push, email, Telegram, new-listing alerts ===================== */
let ORIGIN="https://digiflix.sites.tab.bot";let NTICK=0;
const b64u=buf=>btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const b64uStr=s=>b64u(new TextEncoder().encode(s));
async function ncfg(env){try{return JSON.parse(await cfg(env,"notif_cfg")||"{}")}catch(e){return {}}}
async function setNcfg(env,o){await setCfg(env,"notif_cfg",JSON.stringify(o));try{CFGC.delete("notif_cfg")}catch(e){}}
const NDEF={email_after:4,email_delay_min:15,email_gap_min:60};
const NPUB=n=>({email_provider:n.email_provider||"",email_from:n.email_from||"",has_email_key:!!n.email_key,email_on:!!(n.email_provider&&n.email_key&&n.email_from),
 email_after:int(n.email_after,NDEF.email_after),email_delay_min:int(n.email_delay_min,NDEF.email_delay_min),email_gap_min:int(n.email_gap_min,NDEF.email_gap_min),
 has_tg:!!n.tg_token,tg_bot:n.tg_bot||"",tg_ok:!!(n.tg_token&&n.tg_bot),tg_err:n.tg_err||"",push_ready:!!(n.vapid&&n.vapid.pub),last_email:n.last_email||null});
function nsOf(u){let o={};try{o=u&&u.nset?JSON.parse(u.nset):{}}catch(e){}return Object.assign({email:false,deals:true,chat:true,newl:true,promo:true,push:false,push_msg:true,push_tx:true,push_newl:true,email_msg:true,email_tx:true,email_newl:false,tg:false,tg_msg:true,tg_tx:true,tg_newl:true,ann:true,push_ann:true,email_ann:true},o)}
/* VAPID keys are made once, server-side, and kept in config (private key never leaves the worker) */
async function vapid(env){const n=await ncfg(env);if(n.vapid&&n.vapid.pub&&n.vapid.jwk)return n.vapid;
 const kp=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);const jwk=await crypto.subtle.exportKey("jwk",kp.privateKey);const pub=b64u(await crypto.subtle.exportKey("raw",kp.publicKey));
 const n2=await ncfg(env);if(n2.vapid&&n2.vapid.pub)return n2.vapid;n2.vapid={pub,jwk,at:now()};await setNcfg(env,n2);return n2.vapid}
async function vapidAuth(env,endpoint){const v=await vapid(env);const aud=new URL(endpoint).origin;
 const h=b64uStr(JSON.stringify({typ:"JWT",alg:"ES256"})),p=b64uStr(JSON.stringify({aud,exp:Math.floor(Date.now()/1000)+12*3600,sub:"mailto:support@digiflix.co.in"}));
 const key=await crypto.subtle.importKey("jwk",v.jwk,{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);const sig=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},key,new TextEncoder().encode(h+"."+p));
 return "vapid t="+h+"."+p+"."+b64u(sig)+", k="+v.pub}
/* a push carries no payload (nothing to encrypt): the service worker wakes up and reads the newest item from /api/push/latest with the user's own session */
async function pushUser(env,uid,item){if(!uid)return {sent:0};const subs=(await env.DB.prepare("SELECT id,endpoint FROM push_subs WHERE user_id=?").bind(uid).all().catch(()=>({results:[]}))).results;if(!subs.length)return {sent:0};
 await env.DB.prepare("INSERT INTO push_last(user_id,title,body,url,tag,at) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET title=excluded.title,body=excluded.body,url=excluded.url,tag=excluded.tag,at=excluded.at").bind(uid,str(item.title,120),str(item.body||"",240),str(item.url||"/#/notifications",300),str(item.tag||"dfx",60),now()).run();
 let sent=0;const res=[];for(const s of subs){try{const r=await fetch(s.endpoint,{method:"POST",headers:{Authorization:await vapidAuth(env,s.endpoint),TTL:"86400",Urgency:"high","Content-Length":"0"}});res.push(r.status);
   if(r.status===404||r.status===410)await env.DB.prepare("DELETE FROM push_subs WHERE id=?").bind(s.id).run();else if(r.ok)sent++}catch(e){res.push("err")}}
 return {sent,res}}
async function sendEmail(env,to,subject,html){const n=await ncfg(env);if(!(n.email_provider&&n.email_key&&n.email_from&&to))return {ok:false,why:"Email provider not set"};
 const fromAddr=String(n.email_from).replace(/.*<([^>]+)>.*/,"$1").trim();let r;
 try{if(n.email_provider==="brevo")r=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":n.email_key,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({sender:{name:"DigiFlix",email:fromAddr},to:[{email:to}],subject,htmlContent:html})});
  else r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+n.email_key,"content-type":"application/json"},body:JSON.stringify({from:"DigiFlix <"+fromAddr+">",to:[to],subject,html})});
  const t=await r.text();const out={ok:r.ok,status:r.status,why:r.ok?null:t.slice(0,200)};const n2=await ncfg(env);n2.last_email={at:now(),ok:r.ok,status:r.status,why:out.why};await setNcfg(env,n2);return out}catch(e){return {ok:false,why:String(e).slice(0,200)}}}
const escH=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function emailHTML(o){const O=ORIGIN;return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><title>${escH(o.subject||"DigiFlix")}</title></head>
<body style="margin:0;padding:0;background:#eef3fb;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eef3fb;padding:18px 10px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #dbe6f7">
<tr><td style="background:#2563eb;background-image:linear-gradient(135deg,#2563eb,#4f46e5);padding:26px 22px;text-align:center">
<img src="${O}/logo-badge-96.png" width="52" height="52" alt="DigiFlix" style="display:inline-block;border-radius:14px;background:#fff">
<div style="color:#ffffff;font-size:24px;font-weight:800;margin-top:8px;letter-spacing:.3px">DigiFlix</div><div style="color:#dbe7ff;font-size:13px;margin-top:2px">Channel Marketplace</div></td></tr>
<tr><td style="padding:24px 24px 6px">
<span style="display:inline-block;background:#e8f0ff;color:#1d4ed8;border:1px solid #c7d8fb;border-radius:999px;padding:4px 12px;font-size:11px;font-weight:700;letter-spacing:.8px">${escH(o.pill)}</span>${o.official?`<span style="display:inline-block;margin-left:6px;background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:700">✓ Official</span>`:""}
<h1 style="font-size:21px;line-height:1.3;margin:14px 0 10px;color:#0f172a">${escH(o.heading)}</h1>
${o.text?`<div style="background:#f6f9ff;border:1px solid #e1eaf8;border-radius:12px;padding:14px 16px;font-size:15px;line-height:1.55;color:#334155">${escH(o.text).replace(/\n/g,"<br>")}</div>`:""}
${o.sub?`<p style="font-size:13px;color:#64748b;margin:10px 0 0">${escH(o.sub)}</p>`:""}
<p style="margin:22px 0 8px"><a href="${escH(o.url)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 26px;border-radius:12px">${escH(o.btn||"View Details")} →</a></p>
</td></tr>
<tr><td style="padding:16px 24px 22px;border-top:1px solid #eef2f7;font-size:12px;color:#94a3b8;text-align:center">© 2026 DigiFlix. All rights reserved.<br><a href="${O}/#/notif-settings" style="color:#2563eb;text-decoration:none">Manage notifications in your settings</a></td></tr>
</table></td></tr></table></body></html>`}
async function tgSend(env,chat,text,url){const n=await ncfg(env);if(!n.tg_token||!chat)return false;try{const r=await fetch("https://api.telegram.org/bot"+n.tg_token+"/sendMessage",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({chat_id:chat,text:text+(url?"\n"+url:""),disable_web_page_preview:true})});return r.ok}catch(e){return false}}
/* v16.34 (owner Telegram alerts): short Hinglish alerts to the owner's Telegram chat — fire-and-forget (after the response, 4 s timeout); a Telegram error never fails the user's request.
   Bot token = write-only server-side secret in its own config row oa_cfg.token (falls back to the users' notification bot token notif_cfg.tg_token); never sent to the browser. Admin → Settings → Telegram alerts. */
const OA_TYPES=[["pay","New payment / UTR"],["wd","Withdraw request"],["deal","New deal / deal paid"],["support","Support message"],["viol","Contact rule violation / auto-suspend"],["kyc","KYC submitted"],["listing","New listing live"]];
const OA_CHAT0="6907071318";
const OACFG=n=>{const o=n||{};const ty={};for(const [k] of OA_TYPES)ty[k]=!(o.types&&o.types[k]===false);return {on:o.on!==false,chat:String(o.chat!=null&&String(o.chat).trim()!==""?o.chat:OA_CHAT0),types:ty}};
const OAPUB=(o,nc)=>Object.assign(OACFG(o),{has_token:!!(o.token||(nc&&nc.tg_token)),bot:o.bot||(nc&&nc.tg_bot)||"",last:o.last||null,type_list:OA_TYPES.map(([k,l])=>({k,l}))});
/* its own config row (oa_cfg) so no other settings writer can overwrite it; read fresh before every write */
async function oacfg(env,fresh){if(fresh){try{CFGC.delete("oa_cfg")}catch(e){}}try{return JSON.parse(await cfg(env,"oa_cfg")||"{}")||{}}catch(e){return {}}}
async function setOacfg(env,o){await setCfg(env,"oa_cfg",JSON.stringify(o));try{CFGC.delete("oa_cfg")}catch(e){}}
const OA_ADM=SEO_ORIGIN+"/#/admin";
async function oaSendNow(env,type,text,opt){opt=opt||{};try{const o=await oacfg(env);const C=OACFG(o);const tk=o.token||(await ncfg(env)).tg_token;if(!tk)return {ok:false,error:"No bot token saved"};
  if(!opt.force&&(!C.on||(type&&C.types[type]===false)))return {ok:false,skipped:true};const chat=String(opt.chat||C.chat||"").trim();if(!chat)return {ok:false,error:"No chat ID"};
  const pre=String(env.DFX_OA_PREFIX||"");const ac=new AbortController();const tm=setTimeout(()=>{try{ac.abort()}catch(e){}},opt.ms||4000);
  try{const r=await fetch("https://api.telegram.org/bot"+tk+"/sendMessage",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({chat_id:chat,text:(pre+String(text||"")).slice(0,3900),disable_web_page_preview:true}),signal:ac.signal});
   const j=await r.json().catch(()=>({}));return j&&j.ok?{ok:true,message_id:j.result&&j.result.message_id}:{ok:false,error:String((j&&j.description)||("HTTP "+r.status)).slice(0,160)}}finally{clearTimeout(tm)}}
 catch(e){return {ok:false,error:e&&e.name==="AbortError"?"Telegram did not answer in time":"Could not reach Telegram"}}}
/* never awaited by a request: runs after the response (waitUntil) */
function ownerAlert(env,type,text){try{bg(env,oaSendNow(env,type,text).then(r=>{if(env.DFX_OA_PREFIX)console.log("OA_DEV "+JSON.stringify({type,r,text}));else if(r&&!r.ok&&!r.skipped)console.log("ownerAlert",type,r.error)}))}catch(e){}}/* OA_DEV log only on the local test server (DFX_OA_PREFIX set) */
const OA_PURP={deposit:"Wallet deposit",deal:"Deal payment",badge:"Reseller Badge",pin:"Pin listing"};
const oaPay=(env,u,amount,purpose,method,utr,extra)=>ownerAlert(env,"pay","💰 Naya payment aaya — "+(OA_PURP[purpose]||purpose)+"\nUser: "+oaWho(u)+"\nAmount: ₹"+fmtN(amount)+"\nMethod: "+String(method||"").toUpperCase()+"\nUTR / Ref: "+utr+(extra?"\n"+extra:"")+"\n\nAdmin → Payments mein UTR check karke approve karo\n"+OA_ADM+"/payments");
const oaWho=x=>x?(String(x.name||"User")+(x.email?" ("+x.email+")":"")):"?";
async function oaUser(env,id){try{return await env.DB.prepare("SELECT id,name,email FROM users WHERE id=?").bind(id).first()}catch(e){return null}}
/* one place every in-site notification fans out to the channels the user switched on */
async function nDispatch(env,uid,title,body,link){const u=await env.DB.prepare("SELECT id,email,name,nset,tg_chat FROM users WHERE id=?").bind(uid).first().catch(()=>null);if(!u)return;const ns=nsOf(u);const L=String(link||"");
 const cat=/[?&]la=1/.test(L)?"newl":/#\/chat/.test(L)?"msg":/#\/(deal|buy|wallet|withdraw|qrpay|kyc)/.test(L)?"tx":null;if(!cat)return;const url=ORIGIN+"/"+(L.startsWith("#")?L:"#/notifications");
 if(ns.push&&ns["push_"+cat])await pushUser(env,uid,{title,body,url,tag:cat+":"+L}).catch(()=>{});
 if(ns.tg&&u.tg_chat&&ns["tg_"+cat])await tgSend(env,u.tg_chat,"🔔 "+title+(body?"\n"+body:""),url);
 if(cat!=="msg"&&ns.email&&ns["email_"+cat]&&u.email&&!/@example\.com$/.test(u.email)){const pill=cat==="tx"?"TRANSACTION":"NEW LISTING";await sendEmail(env,u.email,title+" | DigiFlix",emailHTML({subject:title,pill,heading:title,text:body,url,btn:"View Details"}))}}
/* chat: push at once (max one per chat per minute); email in batches (N unread or oldest unread ≥ delay; then at most one per chat per gap; resets once they read); official DigiFlix messages email at once */
async function chatNotify(env,cv,sender,msgId,body,official){const to=[cv.buyer_id,cv.seller_id].filter(x=>x&&x!==sender.id);if(cv.kind==="support"&&isStaff(sender)&&cv.buyer_id)to.splice(0,to.length,cv.buyer_id);
 const nm=official?"DigiFlix Support":(sender.name||"Someone");const url=ORIGIN+"/#/chat/"+cv.id;
 for(const uid of to){const u=await env.DB.prepare("SELECT id,email,nset,tg_chat FROM users WHERE id=?").bind(uid).first().catch(()=>null);if(!u)continue;const ns=nsOf(u);
  const pv=body?String(body).slice(0,140):"⚠️ Security Alert in your chat";
  if(ns.push&&ns.push_msg){const pl=await env.DB.prepare("SELECT at,tag FROM push_last WHERE user_id=?").bind(uid).first().catch(()=>null);if(!(pl&&pl.tag==="chat:"+cv.id&&now()-pl.at<60000))await pushUser(env,uid,{title:"Message from "+nm,body:pv,url,tag:"chat:"+cv.id})}
  if(ns.tg&&ns.tg_msg&&u.tg_chat)await tgSend(env,u.tg_chat,"💬 Message from "+nm+": "+pv,url);
  if(official&&ns.email&&ns.email_msg&&u.email&&!/@example\.com$/.test(u.email)){const el=await env.DB.prepare("SELECT sent_at FROM email_log WHERE conv_id=? AND user_id=?").bind(cv.id,uid).first().catch(()=>null);
   if(!(el&&now()-el.sent_at<120000)){const r=await sendEmail(env,u.email,"Message from DigiFlix Support | DigiFlix",emailHTML({subject:"Message from DigiFlix Support",pill:"MESSAGES",official:true,heading:"Message from DigiFlix Support",text:body||"",url,btn:"View Details"}));
    if(r.ok)await env.DB.prepare("INSERT INTO email_log(conv_id,user_id,last_msg_id,sent_at) VALUES(?,?,?,?) ON CONFLICT(conv_id,user_id) DO UPDATE SET last_msg_id=excluded.last_msg_id,sent_at=excluded.sent_at").bind(cv.id,uid,msgId,now()).run()}}}}
async function emailSweep(env){const n=await ncfg(env);if(!(n.email_provider&&n.email_key&&n.email_from))return {skipped:"no provider"};const P=NPUB(n);const out={sent:0,checked:0};
 const cs=(await env.DB.prepare("SELECT * FROM convs WHERE last_at>? ORDER BY last_at DESC LIMIT 150").bind(now()-3*DAY).all()).results;
 for(const cv of cs){for(const uid of [cv.buyer_id,cv.seller_id].filter(Boolean)){const u=await env.DB.prepare("SELECT id,email,nset FROM users WHERE id=?").bind(uid).first();if(!u||!u.email||/@example\.com$/.test(u.email))continue;const ns=nsOf(u);if(!(ns.email&&ns.email_msg))continue;out.checked++;
   const rd=await env.DB.prepare("SELECT last_id FROM conv_reads WHERE conv_id=? AND user_id=?").bind(cv.id,uid).first();const lastRead=rd?rd.last_id:0;
   const ms=(await env.DB.prepare("SELECT m.id,m.sender_id,m.body,m.flagged,m.created_at,us.name sname FROM messages m LEFT JOIN users us ON us.id=m.sender_id WHERE m.conv_id=? AND m.id>? AND COALESCE(m.sender_id,'')!=? AND COALESCE(m.system,0)=0 AND COALESCE(m.flagged,0)!=2 ORDER BY m.id ASC LIMIT 50").bind(cv.id,lastRead,uid).all()).results;if(!ms.length)continue;
   const el=await env.DB.prepare("SELECT last_msg_id,sent_at FROM email_log WHERE conv_id=? AND user_id=?").bind(cv.id,uid).first();const maxId=ms[ms.length-1].id;
   if(el&&el.last_msg_id>=maxId)continue;if(el&&el.last_msg_id>lastRead&&now()-el.sent_at<P.email_gap_min*60000)continue;
   if(!(ms.length>=P.email_after||now()-ms[0].created_at>=P.email_delay_min*60000))continue;
   const ok=ms.filter(m=>!m.flagged&&m.body);const last=ok[ok.length-1]||ms[ms.length-1];const nm=last.sname||"Someone";
   const text=ok.length?String(last.body).slice(0,300):"";const sub=ms.length>1?ms.length+" unread messages in this chat":"";
   const r=await sendEmail(env,u.email,"Message from "+nm+" | DigiFlix",emailHTML({subject:"Message from "+nm,pill:"MESSAGES",heading:"Message from "+nm,text:text||"You have a new message on DigiFlix.",sub,url:ORIGIN+"/#/chat/"+cv.id,btn:"View Details"}));
   if(r.ok){out.sent++;await env.DB.prepare("INSERT INTO email_log(conv_id,user_id,last_msg_id,sent_at) VALUES(?,?,?,?) ON CONFLICT(conv_id,user_id) DO UPDATE SET last_msg_id=excluded.last_msg_id,sent_at=excluded.sent_at").bind(cv.id,uid,maxId,now()).run()}}}
 return out}
/* new-listing alerts: listings that went live after this feature shipped are matched once against every user's saved filters */
function laMatch(f,l,sellerKyc){if(!f||!f.on)return false;const pf=Array.isArray(f.platforms)?f.platforms:[];if(pf.length&&!pf.includes(l.platform))return false;
 const mv=String(l.monetization||"").trim();const mon=!!mv&&!/^(no|not|non|none|off|false|0|disabled)\b/i.test(mv);if(f.cat==="mon"&&!mon)return false;if(f.cat==="non"&&mon)return false;
 if(f.seller==="verified"&&!sellerKyc)return false;const rg=(v,a,b)=>!(a!=null&&a!==""&&v<Number(a))&&!(b!=null&&b!==""&&v>Number(b));
 return rg(Number(l.subs||0),f.subs_from,f.subs_to)&&rg(Number(l.price||0),f.price_from,f.price_to)&&rg(Number(l.revenue||0),f.inc_from,f.inc_to)}
async function laSweep(env){let since=Number(await cfg(env,"la_since")||0);if(!since){since=now();await setCfg(env,"la_since",String(since));return {init:since}}
 const ls=(await env.DB.prepare("SELECT l.*,u.kyc_status ukyc,u.role urole FROM listings l LEFT JOIN users u ON u.id=l.seller_id WHERE l.status='active' AND COALESCE(u.suspended,0)=0 AND l.created_at>=? AND l.id NOT IN (SELECT listing_id FROM la_sent) ORDER BY l.id LIMIT 10").bind(since).all()).results;let n=0;
 for(const l of ls){await env.DB.prepare("INSERT OR IGNORE INTO la_sent(listing_id,at) VALUES(?,?)").bind(l.id,now()).run();const ky=l.ukyc==="approved"||l.urole==="owner";
  const us=(await env.DB.prepare("SELECT id,lalert FROM users WHERE lalert LIKE '%\"on\":true%' AND banned=0 AND id!=? LIMIT 3000").bind(l.seller_id||"").all()).results;
  for(const u of us){let f=null;try{f=JSON.parse(u.lalert)}catch(e){}if(laMatch(f,l,ky)){n++;await notifyNow(env,u.id,"New listing: "+String(l.title||"Channel").slice(0,60),l.platform+" · "+fmtN(l.subs||0)+" subscribers · ₹"+fmtN(l.price||0),"#/listing/"+lid(l.id)+"?la=1")}}}
 return {listings:ls.length,alerts:n}}

/* ===================== v16.14 (Arbaaz 9:40 AM, WhatsApp-Channel style): "Owner Message" broadcast channel — only owner/admin posts, everyone reads ===================== */
/* test posts: seen only by the admin who posted them and @example.com test accounts (never by real users or other admins) */
const annTestViewer=u=>!u?"-":/@example\.com$/i.test(String(u.email||""))?"*":u.id;
const ANN_VIS="(test=0 OR ?1='*' OR created_by=?1)";
function annOut(r,u,liked){return {id:r.id,title:r.title||"",text:r.text||"",image:r.image||"",pinned:!!r.pinned,test:!!r.test,at:r.created_at,edited_at:r.edited_at||null,likes:r.likes||0,liked:!!liked,sent:r.sent||0}}
async function annSummary(env,u){const tv=annTestViewer(u);/* one round trip: latest post + unread count */
 const last=await env.DB.prepare(`SELECT id,title,text,image,created_at,(SELECT count(*) FROM announcements x WHERE (x.test=0 OR ?1='*' OR x.created_by=?1) AND x.id>COALESCE((SELECT last_id FROM ann_reads WHERE user_id=?2),0)) unread FROM announcements WHERE ${ANN_VIS} ORDER BY id DESC LIMIT 1`).bind(tv,u?u.id:"").first().catch(()=>null);
 return {last:last?{id:last.id,title:last.title||"",text:String(last.text||"").slice(0,160),image:!!last.image,at:last.created_at}:null,unread:u&&last?last.unread:0}}
/* who hears about a post: everyone not banned (test posts: only @example.com test accounts), never the poster */
function annAudience(test){return `FROM users WHERE banned=0 AND id!=?2 AND COALESCE(json_extract(nset,'$.ann'),1)!=0${test?" AND email LIKE '%@example.com'":""}`}
async function annFanout(env,a,poster){const link="#/channel?a="+a.id;const title=a.title?"Owner Message: "+String(a.title).slice(0,80):"New announcement from DigiFlix";const body=String(a.text||"").slice(0,200);
 const t=now();const aud=annAudience(!!a.test);
 const r1=await env.DB.prepare(`INSERT INTO notifications(user_id,title,body,link,created_at) SELECT id,?3,?4,?5,?1 ${aud}`).bind(t,poster,title,body,link).run();
 await env.DB.prepare(`INSERT OR IGNORE INTO ann_q(ann_id,user_id,at) SELECT ?3,id,?1 ${aud}`).bind(t,poster,a.id).run();
 const n=r1&&r1.meta&&r1.meta.changes||0;await env.DB.prepare("UPDATE announcements SET sent=? WHERE id=?").bind(n,a.id).run();return n}
/* push + email for queued (announcement, user) pairs — a batch right after posting, the rest on the minute tick */
async function annSweep(env,max){const q=(await env.DB.prepare("SELECT q.ann_id,q.user_id,a.title,a.text,a.test,u.email,u.role,u.nset,u.banned FROM ann_q q JOIN announcements a ON a.id=q.ann_id JOIN users u ON u.id=q.user_id ORDER BY q.at LIMIT ?").bind(max||40).all().catch(()=>({results:[]}))).results;
 const out={done:0,push:0,email:0,email_skipped:0};if(!q.length){await env.DB.prepare("DELETE FROM ann_q WHERE ann_id NOT IN (SELECT id FROM announcements)").run().catch(()=>{});return out}
 const n=await ncfg(env);const emailOn=!!(n.email_provider&&n.email_key&&n.email_from);
 for(const x of q){await env.DB.prepare("DELETE FROM ann_q WHERE ann_id=? AND user_id=?").bind(x.ann_id,x.user_id).run();out.done++;if(x.banned)continue;const ns=nsOf(x);
  const url=ORIGIN+"/#/channel?a="+x.ann_id;const title=x.title?String(x.title).slice(0,90):"New announcement from DigiFlix";const body=String(x.text||"").slice(0,180);
  if(ns.push&&ns.push_ann){try{const r=await pushUser(env,x.user_id,{title:"Owner Message · "+title,body,url,tag:"ann:"+x.ann_id});out.push+=r.sent||0}catch(e){}}
  const realMail=x.email&&!/@example\.com$/i.test(x.email);const okScope=!x.test;
  if(ns.email_ann&&realMail&&okScope){if(!emailOn){out.email_skipped++;continue}
   const r=await sendEmail(env,x.email,(x.title?String(x.title).slice(0,90):"New announcement")+" | DigiFlix",emailHTML({subject:title,pill:"ANNOUNCEMENT",official:true,heading:title,text:String(x.text||""),url,btn:"View Details"}));if(r.ok)out.email++}}
 return out}
async function notifTick(env,force){const t=now();if(!force&&t-NTICK<60000)return;NTICK=t;const last=Number(await cfg(env,"ntick_at")||0);if(!force&&t-last<55000)return;await setCfg(env,"ntick_at",String(t));try{CFGC.delete("ntick_at")}catch(e){}
 const o={};try{o.email=await emailSweep(env)}catch(e){o.email_err=String(e).slice(0,200)}try{o.la=await laSweep(env)}catch(e){o.la_err=String(e).slice(0,200)}try{o.ann=await annSweep(env,40)}catch(e){o.ann_err=String(e).slice(0,200)}return o}

const ALERT_LAST="⚠️ Security Alert";
function violOut(v){const role=v.cid?(v.user_id===v.cb?"buyer":v.user_id===v.cs?"seller":"other"):(/^(ltitle|ldesc|shot|channel):/.test(v.field||"")?"seller":"user");
 const rule=v.target==="chat"?(/^Shared|^Asked/.test(v.found||"")?v.found:"Shared "+String(v.found||"contact details").toLowerCase()+" in chat"):String(v.found||"Contact details")+" in "+String(v.label||"profile");
 return {id:v.id,user:{id:v.user_id,name:v.uname,email:v.uemail,suspended:!!v.usus,staff:v.urole==="owner"||v.urole==="agent"},role,rule,found:v.found,where:v.label,target:v.target,excerpt:v.excerpt,status:v.status,reviewed:!!v.reviewed,note:v.note,at:v.created_at,count:v.ucount||1,
  conv_id:v.cid||null,deal_no:v.cd?dealNo(v.cd):null,deal_id:v.cd||null,lid:v.cl?lid(v.cl):null,chat_kind:v.ck||null,img:/^(avatar|banner|shot):/.test(v.field||"")?"/f/"+v.field.replace(/^(avatar|banner|shot):/,""):null}}
async function sysMsg(env,convId,text){if(!convId)return;await env.DB.prepare("INSERT INTO messages(conv_id,sender_id,body,system,created_at) VALUES(?,?,?,1,?)").bind(convId,"system",text,now()).run();await env.DB.prepare("UPDATE convs SET last_at=?,last_text=? WHERE id=?").bind(now(),text.slice(0,120),convId).run()}
/* v16.17: automatic first message from the buyer when a chat on a listing starts (Contact Seller / Chat) */
async function autoHello(env,cv,l,u){if(!cv||cv.kind!=="listing"||cv.buyer_id!==u.id||!l||l.seller_id===u.id)return false;
 const title=String(l.title||"").replace(/\s+/g," ").replace(/"/g,"'").trim().slice(0,90);
 let t=title?`Hi! I'm interested in your channel "${title}". Is it still available?`:"";
 if(!t||chatFind(t).length)t="Hi! I'm interested in your channel. Is it still available?";
 if(chatFind(t).length)return false;
 const at=now();
 const r=await env.DB.prepare("INSERT INTO messages(conv_id,sender_id,body,raw,flagged,viol,created_at) SELECT ?,?,?,NULL,0,NULL,? WHERE NOT EXISTS (SELECT 1 FROM messages WHERE conv_id=?)").bind(cv.id,u.id,t,at,cv.id).run();
 if(!(r.meta&&r.meta.changes))return false;const mid=r.meta.last_row_id;
 await env.DB.prepare("UPDATE convs SET last_at=?,last_text=? WHERE id=?").bind(at,t.slice(0,120),cv.id).run();
 await env.DB.prepare("INSERT INTO conv_reads(conv_id,user_id,last_id) VALUES(?,?,?) ON CONFLICT(conv_id,user_id) DO UPDATE SET last_id=max(last_id,excluded.last_id)").bind(cv.id,u.id,mid).run();
 bg(env,chatNotify(env,cv,u,mid,t,false).catch(e=>console.log("chatNotify",e&&e.stack||e)));
 return true}
async function convFor(env,listing,buyerId){let c=await env.DB.prepare("SELECT * FROM convs WHERE kind='listing' AND listing_id=? AND buyer_id=?").bind(listing.id,buyerId).first();
 if(!c){const r=await env.DB.prepare("INSERT INTO convs(kind,listing_id,buyer_id,seller_id,created_at,last_at,last_text) VALUES('listing',?,?,?,?,?,?)").bind(listing.id,buyerId,listing.seller_id,now(),now(),"Chat started").run();c=await env.DB.prepare("SELECT * FROM convs WHERE id=?").bind(r.meta.last_row_id).first()}
 return c}
async function canSeeConv(env,u,c){if(!u||!c)return false;if(u.role==="owner")return true;if(c.buyer_id===u.id||c.seller_id===u.id)return true;
 if(u.role==="agent"){if(c.kind==="support")return true;if(c.deal_id){const d=await env.DB.prepare("SELECT agent_id FROM deals WHERE id=?").bind(c.deal_id).first();if(d&&d.agent_id===u.id)return true}}
 return false}
/* ---------- money ---------- */
async function balances(env,uid){const r=await env.DB.prepare("SELECT bucket,COALESCE(sum(amount),0) s FROM ledger WHERE user_id=? GROUP BY bucket").bind(uid).all();const b={deposit:0,earnings:0};for(const x of r.results)b[x.bucket]=x.s;return b}
async function led(env,uid,bucket,kind,amount,ref,note){await env.DB.prepare("INSERT INTO ledger(user_id,bucket,kind,amount,ref,note,created_at) VALUES(?,?,?,?,?,?,?)").bind(uid,bucket,kind,Math.round(amount),ref||"",note||"",now()).run()}
async function spend(env,uid,amount,kind,ref,note){const b=await balances(env,uid);if(b.deposit<0||b.earnings<0)bad(NEG_MSG,{code:"wallet_negative"});/* v16.40: a reversed fake top-up can leave the wallet negative — nothing can be spent until it is cleared */if(b.deposit+b.earnings<amount)bad("Not enough wallet balance — add funds first");
 const fromDep=Math.min(b.deposit,amount);if(fromDep>0)await led(env,uid,"deposit",kind,-fromDep,ref,note);if(amount-fromDep>0)await led(env,uid,"earnings",kind,-(amount-fromDep),ref,note)}
async function applyPin(env,listingId,s,how,ms,label){const P=PROMO(s);const l=await env.DB.prepare("SELECT id,seller_id,title,pinned_until FROM listings WHERE id=?").bind(int(listingId)).first();if(!l)return 0;
 /* v16.18: the pin lasts the chosen plan (pinned_until = now + duration; added to the time left when already pinned); old requests without a plan keep the hours setting */
 const dur=Number(ms)>0?Number(ms):P.pin_hours*3600000;const until=Math.max(now(),Number(l.pinned_until||0))+dur;await env.DB.prepare("UPDATE listings SET pinned_until=?,updated_at=? WHERE id=?").bind(until,now(),l.id).run();
 const untilTxt=new Date(until).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit"});
 await notify(env,l.seller_id,"📌 Listing pinned",l.title+" is pinned at the top of DigiFlix"+(label?" ("+label+")":"")+" until "+untilTxt+".","#/mylistings");await audit(env,l.seller_id,"listing.pin",l.id,{how,until,label:label||null});return until}
async function activateBadge(env,uid,s){const u=await env.DB.prepare("SELECT reseller_until FROM users WHERE id=?").bind(uid).first();const base=Math.max(now(),Number(u.reseller_until||0));const until=base+int(s.badge.days,30)*DAY;
 await env.DB.prepare("UPDATE users SET reseller_until=? WHERE id=?").bind(until,uid).run();
 await notify(env,uid,"Reseller Badge active 👑","Your badge is active until "+new Date(until).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})+". Verified listings now go live automatically and your fee is "+s.fees.reseller+"%.","#/reseller");
 /* listings already ownership-verified and waiting for review go live now */
 const r=await env.DB.prepare("SELECT id FROM listings WHERE seller_id=? AND status='pending' AND ownership_verified=1 AND seller_id IN (SELECT id FROM users WHERE kyc_status='approved' OR role='owner')").bind(uid).all();
 for(const x of r.results){await env.DB.prepare("UPDATE listings SET status='active',auto_approved=1,approved_by='auto',updated_at=? WHERE id=?").bind(now(),x.id).run();
  /* v16.34 */try{const l=await env.DB.prepare("SELECT id,title,platform,price FROM listings WHERE id=?").bind(x.id).first();const su=await oaUser(env,uid);if(l)ownerAlert(env,"listing","📢 Nayi listing LIVE: "+l.title+" ("+lid(l.id)+")\n"+l.platform+" · ₹"+fmtN(l.price)+" (Reseller Badge se auto-live)\nSeller: "+oaWho(su)+"\n"+SEO_ORIGIN+"/#/listing/"+lid(l.id))}catch(e){}}
 return until}
/* ---------- deals ---------- */
const PHASE_TXT={awaiting_payment:"Waiting for payment",access:"Seller adds the escrow agent",hold:"7-day holding period",payment:"Buyer pays the seller",transfer:"Ownership transfer",direct:"Direct payment & transfer",completed:"Completed",cancelled:"Cancelled"};
async function dealDue(d){return d.direct?d.fee:d.type==="fastest"?d.price+d.fee:d.fee}
/* v16.44 (Arbaaz 3:26 AM): obvious junk UTRs are refused — one repeated character (000000000000), a running sequence (123456789012) or a short block
   repeated (121212121212 / 123123123123). Format: UPI = exactly 12 digits; bank transfer = IMPS 12 digits or NEFT / RTGS 16–22 letters/digits. */
function utrJunk(u){u=String(u||"").toUpperCase();if(/^(.)\1+$/.test(u))return true;if(/^\d+$/.test(u)){const A="01234567890123456789012345",B="98765432109876543210987654";if(A.includes(u)||B.includes(u))return true;if(/^(\d{1,4})\1{2,}$/.test(u))return true}return false}
const UTRBANK_MSG="Sahi UTR / Reference No. daalein — IMPS: 12 digits, NEFT / RTGS: 16–22 letters/digits (bank app ya statement mein milega)";
/* v16.44: Fastest = Pay Combined (direct 0) — paid only by Bank Transfer to DigiFlix Escrow's account or from the wallet; never by UPI QR */
const FASTBANK=d=>!!(d&&d.type==="fastest"&&!d.direct);
const EBANK=s=>{const b={...DEFAULT_SETTINGS.escrow_bank,...((s&&s.escrow_bank)||{})};const o={holder:String(b.holder||"").trim(),account:String(b.account||"").replace(/\s/g,""),ifsc:String(b.ifsc||"").trim().toUpperCase(),bank:String(b.bank||"").trim(),branch:String(b.branch||"").trim()};
 o.set=o.holder.length>=2&&/^\d{6,20}$/.test(o.account)&&/^[A-Z]{4}0[A-Z0-9]{6}$/.test(o.ifsc);return o};
async function tickDeal(env,d){
 /* v16.15 direct deal: 7-day Manager timer ended → seller makes the buyer Primary Owner */
 if(d.direct&&d.phase==="direct"&&d.dp_mgr_at&&!d.transferred_at&&!d.dp_t_note&&d.hold_until&&now()>=d.hold_until){const r=await env.DB.prepare("UPDATE deals SET dp_t_note=? WHERE id=? AND dp_t_note IS NULL").bind(now(),d.id).run();d.dp_t_note=now();
  if(r.meta.changes){const c=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();if(c)await sysMsg(env,c.id,"⏰ 7 days are over — YouTube now allows the Primary Owner change. Seller: make the buyer the Primary Owner, then tap “Primary Owner transferred”.");
   await notifyNow(env,d.seller_id,"Make the buyer Primary Owner",dealNo(d.id)+": the 7-day wait is over. Transfer Primary Ownership to the buyer now.","#/deal/"+d.id);await notifyNow(env,d.buyer_id,"7-day wait complete",dealNo(d.id)+": the seller can now make you the Primary Owner.","#/deal/"+d.id)}}
 if(d.direct===2&&d.phase==="direct")await tickY(env,d);
 if(d.xfer&&!["completed","cancelled"].includes(d.phase)){const cx=async()=>{const c=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();return c&&c.id};
  /* v16.4 timer #1 ended → the seller is prompted to make DigiFlix escrow the Primary Owner */
  if(d.xfer_acc_at&&!d.xfer_own_at&&!d.xfer_t1_note&&d.hold_until&&now()>=d.hold_until){const r=await env.DB.prepare("UPDATE deals SET xfer_t1_note=? WHERE id=? AND xfer_t1_note IS NULL").bind(now(),d.id).run();d.xfer_t1_note=now();
   if(r.meta.changes){await sysMsg(env,await cx(),"⏰ The 7-day Google wait is complete. Seller: make the DigiFlix escrow account the Primary Owner now (steps in the deal card), then tap “I've made it Primary Owner”.");
    await notifyNow(env,d.seller_id,"Now make DigiFlix escrow the Primary Owner",dealNo(d.id)+": the 7-day wait is over. Open the deal for the steps.","#/deal/"+d.id);
    await notifyNow(env,d.buyer_id,"7-day wait complete",dealNo(d.id)+": the seller is now making DigiFlix the Primary Owner.","#/deal/"+d.id)}}
  /* timer #2 (buyer only) ended → DigiFlix makes the buyer Primary Owner */
  if(d.xfer_bacc_at&&!d.transferred_at&&!d.xfer_t2_note&&d.xfer_t2_until&&now()>=d.xfer_t2_until){const r=await env.DB.prepare("UPDATE deals SET xfer_t2_note=? WHERE id=? AND xfer_t2_note IS NULL").bind(now(),d.id).run();d.xfer_t2_note=now();
   if(r.meta.changes){await notifyNow(env,d.buyer_id,"Your 7-day wait is complete",dealNo(d.id)+": DigiFlix is making you the Primary Owner now.","#/deal/"+d.id);
    const st=(await env.DB.prepare("SELECT id FROM users WHERE role='owner' AND banned=0").all()).results.map(z=>z.id);if(d.agent_id&&!st.includes(d.agent_id))st.push(d.agent_id);for(const z of st)await notifyNow(env,z,"Make the buyer Primary Owner",dealNo(d.id)+": the buyer's 7-day wait is over.","#/admin/transfers")}}}
 if(d.phase==="awaiting_payment"&&now()-d.created_at>DAY){await env.DB.prepare("UPDATE deals SET phase='cancelled',cancelled_at=?,cancel_reason='Not paid within 24 hours',updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
  const c=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();if(c)await sysMsg(env,c.id,"⛔ Deal "+dealNo(d.id)+" cancelled automatically — payment was not made within 24 hours.");d.phase="cancelled"}
 if(d.xfer&&d.phase==="hold"&&d.xfer_own_at){await env.DB.prepare("UPDATE deals SET phase='payment',updated_at=? WHERE id=? AND phase='hold'").bind(now(),d.id).run();d.phase="payment";
  const c=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();if(c)await sysMsg(env,c.id,"✅ DigiFlix secured the channel. Buyer: tap “Pay seller” to get the seller's payment details.");
  await notify(env,d.buyer_id,"Channel secured — pay the seller",dealNo(d.id)+": tap “Pay seller” on the deal.","#/deal/"+d.id);await notify(env,d.seller_id,"Channel secured ✅",dealNo(d.id)+": the buyer will now ask for your payment details.","#/deal/"+d.id)}
 if(!d.xfer&&d.phase==="hold"&&d.hold_until&&now()>=d.hold_until){await env.DB.prepare("UPDATE deals SET phase='payment',updated_at=? WHERE id=? AND phase='hold'").bind(now(),d.id).run();d.phase="payment";
  const c=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();if(c)await sysMsg(env,c.id,"✅ 7-day holding period complete. Buyer: pay the channel price to the seller using the payout details in the deal card, then tap “I've paid the seller”.");
  await notify(env,d.buyer_id,"Holding period complete","Deal "+dealNo(d.id)+": pay the seller now.","#/deal/"+d.id);await notify(env,d.seller_id,"Holding period complete","Deal "+dealNo(d.id)+": the buyer will pay you now.","#/deal/"+d.id)}
 return d}
const dealNo=id=>"DL"+(5000+Number(id));
async function pickAgent(env){const r=await env.DB.prepare(`SELECT u.id,(SELECT count(*) FROM deals d WHERE d.agent_id=u.id AND d.${ACTIVE_DEAL}) n FROM users u WHERE u.role='agent' AND u.banned=0 ORDER BY n ASC LIMIT 1`).first();
 if(r)return r.id;const o=await env.DB.prepare("SELECT id FROM users WHERE role='owner' AND banned=0 ORDER BY created_at LIMIT 1").first();return o?o.id:null}
/* v16.4: the DigiFlix escrow Gmail sellers transfer channels to. Stored in config 'escrow_email' (never in public settings). Only the seller of a paid deal (until the 7-day stage passes) and staff ever receive it. */
const ESC_DEFAULT="ytdigiflix@gmail.com";
async function escEmail(env){const v=await cfg(env,"escrow_email");if(v===null||v===undefined)return ESC_DEFAULT;return String(v||"").trim().toLowerCase()}
async function escMask(env,t){if(!t)return t;const e=await escEmail(env);if(!e)return t;const [lp,dm]=e.split("@");if(!lp||!dm)return t;
 const rx=new RegExp(lp.split("").map(ch=>ch.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("[\\s.]*")+"\\s*(?:@|\\(?\\s*at\\s*\\)?)\\s*"+dm.split(".")[0].replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"\\s*(?:\\.|\\s*dot\\s*)\\s*"+dm.split(".").slice(1).join(".").replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"gi");
 return t.replace(rx,"[DigiFlix escrow email]")}
function xferOut(d,role,staffish,email){if(!d.xfer)return null;const n=now();const waitDone=!!(d.xfer_acc_at&&d.hold_until&&n>=d.hold_until);const closed=["completed","cancelled"].includes(d.phase);
 const stagePassed=!!(d.xfer_prim_at||d.xfer_own_at||waitDone||d.transferred_at||closed);const B=role==="buyer",Se=role==="seller";
 const o={on:true,inv_at:d.access_at||null,acc_at:d.xfer_acc_at||null,wait_until:d.xfer_acc_at?d.hold_until:null,wait_done:waitDone,prim_at:d.xfer_prim_at||null,own_at:d.xfer_own_at||null,stage_passed:stagePassed,
  pay_req_at:d.pay_req_at||null,pay_det_at:d.pay_det_at||null,pay_nr_at:d.pay_nr_at||null,pay_shot:!!d.pay_shot,seller_done:!!(d.type==="fastest"?d.xfer_own_at:d.seller_got_at)};
 /* the seller's payout details: only that deal's buyer, the seller and staff */
 if(B||Se||staffish){try{o.pay_det=d.pay_det?JSON.parse(d.pay_det):null}catch(e){o.pay_det=null}}
 /* timer #2 (escrow → buyer): buyer and staff only, never the seller */
 if(B||staffish){o.badd_at=d.xfer_badd_at||null;o.bacc_at=d.xfer_bacc_at||null;o.t2_until=d.xfer_t2_until||null;o.t2_done=!!(d.xfer_t2_until&&n>=d.xfer_t2_until)}
 /* the escrow email: staff always; the seller only until the 7-day stage passes; the buyer never */
 if(staffish)o.email=email;else if(Se&&!stagePassed&&d.paid_at)o.email=email;
 return o}
/* v16.16: flow 2 timers — timer 1 (escrow Manager → Primary Owner allowed), timer 2 (buyer Manager → Primary Owner allowed), auto-complete */
async function tickY(env,d){const cid=async()=>{const c=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();return c&&c.id};
 if(d.y_acc_at&&!d.y_prim_at&&!d.y_t1_note&&d.hold_until&&now()>=d.hold_until){const r=await env.DB.prepare("UPDATE deals SET y_t1_note=? WHERE id=? AND y_t1_note IS NULL").bind(now(),d.id).run();d.y_t1_note=now();
  if(r.meta.changes){const c=await cid();if(c)await sysMsg(env,c,"⏰ 7 days are over — YouTube now allows the Primary Owner change. Seller: make DigiFlix Escrow the Primary Owner (YouTube Studio → Settings → Permissions → Transfer ownership), then tap “Primary Owner transferred to escrow”.");
   await notifyNow(env,d.seller_id,"Make escrow the Primary Owner",dealNo(d.id)+": the 7-day wait is over. Transfer Primary Ownership to DigiFlix Escrow now.","#/deal/"+d.id);if(d.agent_id)await notifyNow(env,d.agent_id,"7-day timer ended",dealNo(d.id)+": the seller can now make escrow the Primary Owner.","#/deal/"+d.id)}}
 if(d.y_bacc_at&&!d.transferred_at&&!d.y_t2_note&&d.y_t2_until&&now()>=d.y_t2_until){const r=await env.DB.prepare("UPDATE deals SET y_t2_note=? WHERE id=? AND y_t2_note IS NULL").bind(now(),d.id).run();d.y_t2_note=now();
  if(r.meta.changes){const c=await cid();if(c)await sysMsg(env,c,"⏰ Buyer's 7 days are over. DigiFlix Escrow: make the buyer the Primary Owner, leave the channel, then tap “Primary Owner transferred to buyer”.");
   if(d.agent_id)await notifyNow(env,d.agent_id,"Make the buyer Primary Owner",dealNo(d.id)+": the buyer's 7-day wait is over.","#/deal/"+d.id);else await notifyStaff(env,"Make the buyer Primary Owner",dealNo(d.id)+": the buyer's 7-day wait is over.","#/deal/"+d.id,["owner","agent"]);
   await notifyNow(env,d.buyer_id,"7-day wait complete",dealNo(d.id)+": DigiFlix Escrow will now make you the Primary Owner.","#/deal/"+d.id)}}
 if(d.transferred_at&&d.phase==="direct"){const h=Number(publicSettings(await settings(env)).deal.auto_confirm_hours)||48;if(now()>=d.transferred_at+h*3600000){const r=await env.DB.prepare("UPDATE deals SET phase='completing' WHERE id=? AND phase='direct'").bind(d.id).run();
  if(r.meta.changes){const c=await cid();if(c)await sysMsg(env,c,"✅ The buyer did not respond for "+h+" hours after the Primary Owner transfer — the deal is completed automatically.");await completeDeal(env,d);d.phase="completed"}}}}
async function markDealPaid(env,d,via){if(d.phase!=="awaiting_payment")return;
 /* v16.34: owner Telegram alert */try{const [b_,s_,l_]=await Promise.all([oaUser(env,d.buyer_id),oaUser(env,d.seller_id),env.DB.prepare("SELECT title FROM listings WHERE id=?").bind(d.listing_id).first().catch(()=>null)]);const due=await dealDue(d);
  ownerAlert(env,"deal","✅ Deal paid: "+dealNo(d.id)+" — "+(d.type==="fastest"?"⚡ Fastest":"🛡 Safest")+"\nDigiFlix ko mila: ₹"+fmtN(due)+(d.type==="fastest"&&!d.direct?" (price + fee, escrow mein)":" (sirf escrow fee)")+" · via "+via+"\nChannel price: ₹"+fmtN(d.price)+(l_&&l_.title?"\nChannel: "+l_.title:"")+"\nBuyer: "+oaWho(b_)+"\nSeller: "+oaWho(s_)+"\n\nAb escrow steps shuru karo\n"+OA_ADM+"/deals")}catch(e){}
 const c=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();
 /* v16.4: YouTube deals use the escrow ownership-transfer flow (seller invites the DigiFlix escrow Gmail; the buyer never sees it, the seller never sees the buyer's Gmail) */
 /* v16.15: direct payment deal (YouTube) — no DigiFlix in the ownership chain; the seller sends payment details next */
 if(d.direct===2){const ag=await pickAgent(env);const t=now();
  await env.DB.prepare("UPDATE deals SET phase='direct',paid_at=?,agent_id=COALESCE(agent_id,?),updated_at=? WHERE id=?").bind(t,ag,t,d.id).run();
  /* v16.47 (Arbaaz 8:21–8:25 AM PT Nov 3, "7 din nahi rukna"): the channel is ALREADY with DigiFlix Escrow as Primary Owner (an earlier deal on it was cancelled after
     escrow got it) → steps 1–4 are already done: the 7-day wait counts from that earlier deal (escrow first became Primary Owner at eh.since), nothing restarts.
     Next is a FRESH proof screenshot from escrow, then the buyer pays the seller directly — so the seller is paid without a new 7-day wait. No money moves here. */
  const eh=await escHoldGet(env,d);if(eh){const o=eh.deal||{},s0=eh.since,ist=new Date(s0).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})+" IST";
   await env.DB.prepare("UPDATE deals SET y_inv_at=?,y_acc_at=?,hold_until=?,y_t1_note=?,y_prim_at=?,y_own_at=?,updated_at=? WHERE id=?").bind(Math.min(o.y_inv_at||o.access_at||s0,s0),Math.min(o.y_acc_at||o.xfer_acc_at||s0,s0),Math.min(o.hold_until||s0,s0),t,Math.min(o.y_prim_at||o.xfer_prim_at||s0,s0),s0,t,d.id).run();
   if(c)await sysMsg(env,c.id,"💰 Escrow fee received ("+via+"). 🛡 This channel is ALREADY held by DigiFlix Escrow as Primary Owner (since "+ist+(eh.from?", deal "+dealNo(eh.from):"")+") — no new Manager invite and no new 7-day wait for the seller. Escrow: post a fresh YouTube Studio → Permissions screenshot as proof. Buyer: after the proof, tap “Ready to pay” and pay the seller directly.");
   await notify(env,d.seller_id,"Channel already with escrow ✅",dealNo(d.id)+": no new 7-day wait — the buyer pays you as soon as escrow posts fresh proof.","#/deal/"+d.id);
   await notify(env,d.buyer_id,"Fee confirmed",dealNo(d.id)+": DigiFlix Escrow already holds this channel. A fresh proof screenshot comes next, then you pay the seller.","#/deal/"+d.id);
   if(ag)await notify(env,ag,"Escrow already holds this channel",dealNo(d.id)+": post a fresh proof screenshot (YouTube Studio → Permissions) in the deal.","#/deal/"+d.id);
   await audit(env,"system","deal.esc_carry",d.id,{since:s0,from:eh.from});return}
  if(c)await sysMsg(env,c.id,"💰 Escrow fee received ("+via+"). DigiFlix Escrow sent the seller a Manager invite request. Seller: open the deal card, add the escrow Gmail shown there as Manager of your channel in YouTube Studio, then tap “Manager invite sent”. Buyer: no payment yet — you pay the seller only after escrow holds the channel.");
  await notify(env,d.seller_id,"Add escrow as Manager",dealNo(d.id)+": the escrow fee is paid. Add the DigiFlix escrow Gmail (shown in the deal card) as Manager of your channel.","#/deal/"+d.id);
  await notify(env,d.buyer_id,"Fee confirmed",dealNo(d.id)+": the seller now gives the channel to DigiFlix Escrow first. You pay the seller only after escrow holds it.","#/deal/"+d.id);
  if(ag)await notify(env,ag,"New YouTube escrow deal",dealNo(d.id)+": the seller will invite the escrow Gmail as Manager — accept it in YouTube and tap “Invite accepted”.","#/deal/"+d.id);
  return}
 if(d.direct){const ag=await pickAgent(env);
  await env.DB.prepare("UPDATE deals SET phase='direct',paid_at=?,agent_id=COALESCE(agent_id,?),updated_at=? WHERE id=?").bind(now(),ag,now(),d.id).run();
  if(c)await sysMsg(env,c.id,"💰 Escrow fee received ("+via+"). Seller: open the deal card and enter your payment details (UPI ID or bank account) — only this buyer and DigiFlix see them. The buyer then pays you ₹"+fmtN(d.price)+" directly.");
  await notify(env,d.seller_id,"Enter your payment details",dealNo(d.id)+": the buyer is ready. Send your UPI ID or bank details in the deal card.","#/deal/"+d.id);
  await notify(env,d.buyer_id,"Fee confirmed",dealNo(d.id)+": the seller will now send payment details. You'll pay the channel price directly to the seller.","#/deal/"+d.id);
  if(ag)await notify(env,ag,"New direct-payment deal",dealNo(d.id)+": buyer pays the seller directly — watch the deal timeline.","#/deal/"+d.id);
  return}
 const lp=await env.DB.prepare("SELECT platform FROM listings WHERE id=?").bind(d.listing_id).first();const XF=!!(lp&&lp.platform==="YouTube"&&(await escEmail(env)));
 if(XF){const ag=await pickAgent(env);
  await env.DB.prepare("UPDATE deals SET phase=?,paid_at=?,agent_id=COALESCE(agent_id,?),xfer=1,updated_at=? WHERE id=?").bind(d.type==="fastest"?"transfer":"access",now(),ag,now(),d.id).run();
  /* v16.47: channel already with DigiFlix Escrow as Primary Owner (earlier deal cancelled after escrow got it) → the seller's steps 1–4 and the 7-day wait are already done */
  const eh=await escHoldGet(env,d);if(eh){const o=eh.deal||{},s0=eh.since,t=now(),FA=d.type==="fastest",ist=new Date(s0).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})+" IST";
   await env.DB.prepare("UPDATE deals SET phase=?,access_at=?,xfer_acc_at=?,hold_until=?,xfer_t1_note=?,xfer_prim_at=?,xfer_own_at=?,updated_at=? WHERE id=?").bind(FA?"transfer":"payment",Math.min(o.access_at||o.y_inv_at||s0,s0),Math.min(o.xfer_acc_at||o.y_acc_at||s0,s0),Math.min(o.hold_until||s0,s0),t,Math.min(o.xfer_prim_at||o.y_prim_at||s0,s0),s0,t,d.id).run();
   if(c)await sysMsg(env,c.id,"💰 "+(FA?"Payment received by DigiFlix Escrow ("+via+"). The money stays in escrow until the buyer confirms the channel.":"Escrow fee received ("+via+").")+" 🛡 This channel is ALREADY held by DigiFlix Escrow as Primary Owner (since "+ist+(eh.from?", deal "+dealNo(eh.from):"")+") — the seller's part is done, no new 7-day wait. "+(FA?"Next: DigiFlix invites the buyer as Manager (YouTube's own 7-day rule applies to the buyer), then makes the buyer Primary Owner — the seller's money goes to his wallet at that moment.":"Buyer: tap “Pay seller” to get the seller's payment details."));
   await notify(env,d.seller_id,"Channel already with escrow ✅",dealNo(d.id)+": your part is done — no new 7-day wait.","#/deal/"+d.id);
   await notify(env,d.buyer_id,"Payment confirmed",dealNo(d.id)+": DigiFlix Escrow already holds this channel.","#/deal/"+d.id);
   if(ag)await notify(env,ag,"Escrow already holds this channel",dealNo(d.id)+": no seller invite needed — continue with the buyer.","#/admin/transfers");
   await audit(env,"system","deal.esc_carry",d.id,{since:s0,from:eh.from});return}
  if(c)await sysMsg(env,c.id,"💰 "+(d.type==="fastest"?"Payment received by DigiFlix Escrow ("+via+"). The money stays in escrow until the buyer confirms the channel.":"Escrow fee received ("+via+").")+" Seller: open the “Transfer ownership” card on this deal and invite the DigiFlix escrow account as Manager. Buyer: add your Gmail to receive the channel.");
  await notify(env,d.seller_id,"Transfer ownership now",dealNo(d.id)+": the buyer paid. Open the deal, copy the DigiFlix escrow email and invite it as Manager of your channel.","#/deal/"+d.id);
  const bm=await env.DB.prepare("SELECT transfer_email FROM deals WHERE id=?").bind(d.id).first();
  await notify(env,d.buyer_id,"Payment confirmed",dealNo(d.id)+": your payment is safe with DigiFlix Escrow. "+(bm&&bm.transfer_email?"The seller is now inviting the DigiFlix escrow account to the channel.":"Add your Gmail to receive the channel."),"#/deal/"+d.id);
  if(ag)await notify(env,ag,"New transfer",dealNo(d.id)+" ("+(d.type==="fastest"?"Fastest":"Safest")+"): the seller will invite the escrow Gmail.","#/admin/transfers");
  return}
 if(d.type==="fastest"){await env.DB.prepare("UPDATE deals SET phase='transfer',paid_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
  if(c)await sysMsg(env,c.id,"💰 Payment received by DigiFlix Escrow ("+via+"). Seller: transfer the channel to the buyer now, then tap “I've transferred the channel”. The money is released to you when the buyer confirms.");
  await notify(env,d.seller_id,"Buyer paid — transfer now","Deal "+dealNo(d.id)+" is paid into escrow. Transfer the channel to the buyer.","#/deal/"+d.id);
  await notify(env,d.buyer_id,"Payment confirmed","Deal "+dealNo(d.id)+": your payment is held safely in escrow.","#/deal/"+d.id)}
 else{const ag=await pickAgent(env);await env.DB.prepare("UPDATE deals SET phase='access',paid_at=?,agent_id=?,updated_at=? WHERE id=?").bind(now(),ag,now(),d.id).run();
  if(c)await sysMsg(env,c.id,"💰 Escrow fee received ("+via+"). A DigiFlix escrow agent has been assigned to this deal. Seller: add the agent as Owner/Manager of the channel (the agent will share the email in this chat), then tap “I've added the agent”.");
  if(ag)await notify(env,ag,"New deal assigned","Deal "+dealNo(d.id)+" (Safest) needs an escrow agent.","#/deal/"+d.id);
  await notify(env,d.seller_id,"Fee paid — add the agent","Deal "+dealNo(d.id)+": add the DigiFlix agent to your channel.","#/deal/"+d.id);
  await notify(env,d.buyer_id,"Fee confirmed","Deal "+dealNo(d.id)+": an escrow agent is assigned.","#/deal/"+d.id)}}
async function completeDeal(env,d){/* v16.39: exactly once — a second completion (double tap, two staff, auto-confirm racing a tap) changes nothing */
 const cu=await env.DB.prepare("UPDATE deals SET phase='completed',completed_at=?,updated_at=? WHERE id=? AND phase NOT IN ('completed','cancelled')").bind(now(),now(),d.id).run();if(!cu.meta.changes)return;
 await env.DB.prepare("UPDATE listings SET status='sold',updated_at=? WHERE id=?").bind(now(),d.listing_id).run();
 /* v16.47: the channel left escrow for the buyer — no "already held by escrow" carry-over any more */await escHoldClear(env,d);
 /* v16.39 (Arbaaz 11:02 PM PT Nov 2): a FASTEST (Pay Combined) seller is paid only here, when the deal completes (buyer made Primary Owner),
    automatically and instantly into his DigiFlix wallet (earnings, withdrawable). The released flag is claimed atomically first, so it is credited once. */
 if(d.type==="fastest"&&!d.direct){const rc=await env.DB.prepare("UPDATE deals SET released=1,xfer_paid_at=COALESCE(xfer_paid_at,?) WHERE id=? AND COALESCE(released,0)=0").bind(now(),d.id).run();
  if(rc.meta.changes){await led(env,d.seller_id,"earnings","sale",d.price,"deal:"+d.id,"Deal "+dealNo(d.id)+" earnings");d.released=1}}
 const c=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();if(c)await sysMsg(env,c.id,"🎉 Deal "+dealNo(d.id)+" completed. "+(d.type==="fastest"&&!d.direct?"₹"+fmtN(d.price)+" has been released to the seller's wallet.":"Thank you for using DigiFlix Escrow.")+" Certificate: open the deal page.");
 await notify(env,d.seller_id,"Deal completed 🎉",dealNo(d.id)+(d.type==="fastest"&&!d.direct?" · ₹"+fmtN(d.price)+" added to your earnings":""),"#/deal/"+d.id);if(d.type==="fastest"&&!d.direct)bg(env,kycEarnHint(env,d.seller_id));await notify(env,d.buyer_id,"Deal completed 🎉",dealNo(d.id)+" · your certificate is ready","#/deal/"+d.id)}
async function cancelDeal(env,d,reason,refund,actor){await env.DB.prepare("UPDATE deals SET phase='cancelled',cancelled_at=?,cancel_reason=?,updated_at=? WHERE id=?").bind(now(),reason,now(),d.id).run();
 if(refund&&d.paid_at&&!d.released){const amt=await dealDue(d);await led(env,d.buyer_id,"deposit","refund",amt,"deal:"+d.id,"Refund "+dealNo(d.id));await env.DB.prepare("UPDATE deals SET released=1 WHERE id=?").bind(d.id).run()}
 const c=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();if(c)await sysMsg(env,c.id,"⛔ Deal "+dealNo(d.id)+" cancelled: "+reason+(refund&&d.paid_at?" · payment refunded to the buyer's wallet":""));
 /* v16.47: escrow already holds the channel → it stays with escrow (listing keeps esc_since); the next deal on it starts with escrow holding it */if(c&&(d.y_own_at||d.xfer_own_at))await sysMsg(env,c.id,"🛡 The channel stays with DigiFlix Escrow (Primary Owner). If it sells to a new buyer, there is no new 7-day wait. Seller: to get it back instead, contact DigiFlix Support.");
 for(const u of [d.buyer_id,d.seller_id])await notify(env,u,"Deal cancelled",dealNo(d.id)+": "+reason,"#/deal/"+d.id);await audit(env,actor,"deal.cancel",d.id,{reason,refund})}
async function dealOut(env,d,u){await tickDeal(env,d);const l=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(d.listing_id).first();
 const ids=[d.buyer_id,d.seller_id,d.agent_id].filter(Boolean);const us={};for(const id of ids){const x=await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(id).first();if(x)us[id]=sellerOut(x)}
 const c=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();
 const role=u.id===d.buyer_id?"buyer":u.id===d.seller_id?"seller":u.id===d.agent_id?"agent":isStaff(u)?"staff":"none";
 /* v16.41: the buyer's latest direct (QR + UTR) deal payment — Pending until the owner accepts it, or Rejected with the reason */
 let pay_req=null;if(d.phase==="awaiting_payment"&&(role==="buyer"||isStaff(u))){const pq=await env.DB.prepare("SELECT id,status,reason,amount,utr,created_at FROM payments WHERE purpose='deal' AND ref_id=? ORDER BY id DESC LIMIT 1").bind(d.id).first().catch(()=>null);if(pq&&(pq.status==="pending"||pq.status==="rejected"))pay_req={status:pq.status,reason:pq.reason||null,amount:pq.amount,at:pq.created_at,...(role==="buyer"?{utr:pq.utr}:{})}}
 /* v16.44: DigiFlix Escrow's bank account — ONLY for the buyer of an unpaid Fastest deal (shown in the box at the bottom of the deal chat) */
 let ebank=null;if(FASTBANK(d)&&d.phase==="awaiting_payment"&&role==="buyer"){const B=EBANK(await settings(env));ebank=B.set?{set:true,holder:B.holder,account:B.account,ifsc:B.ifsc,bank:B.bank,branch:B.branch}:{set:false}}
 let payout=null;if(d.type==="safest"&&(d.phase==="payment")&&(role==="buyer"||role==="seller"||isStaff(u))){/* v16.46: the seller sees their own methods too (to warn when none is set) */const pm=await env.DB.prepare("SELECT type,details FROM payout_methods WHERE user_id=? ORDER BY id LIMIT 3").bind(d.seller_id).all();payout=pm.results.map(x=>({type:x.type,details:JSON.parse(x.details||"{}")}))}
 return {id:d.id,no:dealNo(d.id),type:d.type,price:d.price,fee:d.fee,fee_pct:d.fee_pct,due:await dealDue(d),pay_req,ebank,phase:d.phase,phase_text:(d.direct===2&&d.phase==="direct"?"Escrow & direct payment":PHASE_TXT[d.phase]||d.phase),paid_at:d.paid_at,direct:d.direct?{on:true,det:(role==="buyer"||role==="seller"||role==="agent"||isStaff(u))&&d.pay_det?(()=>{try{return JSON.parse(d.pay_det)}catch(e){return null}})():null,det_at:d.pay_det_at||null,paid_at:d.buyer_paid_at||null,ref:d.buyer_paid_ref||null,shot:!!d.pay_shot,nr_at:d.pay_nr_at||null,got_at:d.seller_got_at||null,mgr_at:d.dp_mgr_at||null,until:d.dp_mgr_at?d.hold_until:null,prim_at:d.transferred_at||null,gmail:(role==="buyer"||role==="agent"||isStaff(u)||(role==="seller"&&d.seller_got_at&&d.direct!==2))?(d.transfer_email||null):null,
   ...(d.direct===2?await (async()=>{const esc=role==="agent"||(isStaff(u)&&role!=="buyer"&&role!=="seller");const pk=d.y_proof?String(d.y_proof).split("/"):null;
    return {v:2,esc,inv_at:d.y_inv_at||null,acc_at:d.y_acc_at||null,t1_until:d.y_acc_at?d.hold_until:null,prim_at:d.y_prim_at||null,own_at:d.y_own_at||null,carried:!!(d.y_own_at&&d.paid_at&&d.y_own_at<d.paid_at)/* v16.47: escrow already held the channel before this deal */,proof:pk&&pk.length===3?"/api/convs/"+pk[1]+"/img/"+pk[2]:null,proof_at:d.y_proof_at||null,ready_at:d.y_ready_at||null,
     badd_at:role==="seller"?null:(d.y_badd_at||null),bacc_at:role==="seller"?null:(d.y_bacc_at||null),t2_until:role==="seller"?null:(d.y_bacc_at?d.y_t2_until:null),btr_at:role==="seller"?null:(d.transferred_at||null),
     auto_h:Number(publicSettings(await settings(env)).deal.auto_confirm_hours)||48,
     esc_email:(esc||(role==="seller"&&d.paid_at&&!d.y_own_at))?await escEmail(env):null,
     ...((role==="buyer"&&!d.y_ready_at)?{det:null}:{})}})():{})}:null,access_at:d.access_at,hold_until:d.hold_until,buyer_paid_ref:d.buyer_paid_ref,buyer_paid_at:d.buyer_paid_at,seller_got_at:d.seller_got_at,transferred_at:d.transferred_at,completed_at:d.completed_at,cancelled_at:d.cancelled_at,cancel_reason:d.cancel_reason,dispute:d.dispute,created_at:d.created_at,server_now:now(),fee_full:d.fee_full||d.fee,fee_disc:d.fee_disc||0,pay_methods:(()=>{try{return JSON.parse(d.pay_methods||"null")||["upi","bank"]}catch(e){return ["upi","bank"]}})(),released:!!d.released,xfer_paid_at:d.xfer_paid_at||null,
  listing:l?listingOut(l,null,null):null,buyer:us[d.buyer_id],seller:us[d.seller_id],agent:d.agent_id?us[d.agent_id]:null,conv_id:c?c.id:null,role,payout,...(role==="buyer"?{buyer_late:buyerLate(d)}/* v16.48: a cancel now would add a "Buyer late-cancelled" mark */:{}),xfer:xferOut(d,role,isStaff(u)&&role!=="buyer"&&role!=="seller",d.xfer?await escEmail(env):null)}}

/* ---------- uploads (R2) ---------- */
const UP={shot:{types:/^image\/(jpeg|png|webp)$/,max:4e6,pre:"pub/shots"},kyc_front:{types:/^image\/(jpeg|png|webp)$/,max:6e6,pre:"kyc"},kyc_back:{types:/^image\/(jpeg|png|webp)$/,max:6e6,pre:"kyc"},kyc_video:{types:/^video\//,max:30e6,pre:"kyc"},
 pay_proof:{types:/^image\/(jpeg|png|webp)$/,max:6e6,pre:"pay"},payout_qr:{types:/^image\/(jpeg|png|webp)$/,max:4e6,pre:"qr"},site_upi_qr:{types:/^image\/(jpeg|png|webp)$/,max:4e6,pre:"pub/site",owner:true},site_binance_qr:{types:/^image\/(jpeg|png|webp)$/,max:4e6,pre:"pub/site",owner:true},banner:{types:/^image\/(jpeg|png|webp)$/,max:3e6,pre:"pub/bn"},avatar:{types:/^image\/(jpeg|png|webp)$/,max:2e6,pre:"pub/av"},ann_img:{types:/^image\/(jpeg|png|webp)$/,max:4e6,pre:"pub/site",owner:true}};
async function upload(req,env,u,url){const kind=url.searchParams.get("kind");const k=UP[kind];if(!k)bad("Unknown upload");if(k.owner&&!isOwner(u))deny();
 if(kind.startsWith("kyc_")&&(u.kyc_status==="approved"||u.kyc_status==="pending"))bad(u.kyc_status==="approved"?"Your KYC is already verified":"Your KYC is under review — files can't be changed now");
 const ct=(req.headers.get("content-type")||"").split(";")[0].trim();if(!k.types.test(ct))bad(kind==="kyc_video"?"Please upload a video file":"Please upload a JPG or PNG image");
 const buf=await req.arrayBuffer();if(!buf.byteLength)bad("Empty file");if(buf.byteLength>k.max)bad("File too large (max "+Math.round(k.max/1e6)+" MB)");
 const rateP=rate(env,"up:"+u.id,80,3600000);/* v16.2: the rate-limit write runs beside the listing lookup */
 const ext=ct.split("/")[1].replace("quicktime","mov").replace("jpeg","jpg");
 const key=k.pre==="pub/shots"||k.pre==="pub/site"||k.pre==="pub/av"||k.pre==="pub/bn"?`${k.pre}/${rid(10)}.${ext}`:`${k.pre}/${u.id}/${kind}-${rid(8)}.${ext}`;
 if(kind==="shot"){const [,l]=await Promise.all([rateP,env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(url.searchParams.get("listing"))).first()]);if(!l||(l.seller_id!==u.id&&!isStaff(u)))deny();const a=JSON.parse(l.screenshots||"[]");if(a.length>=8)bad("Up to 8 screenshots");
  /* v16.2: the file store write (≈1 s) finishes in the background (retried once) so the seller isn't kept waiting; the app shows its own preview meanwhile */
  const putP=env.FILES.put(key,buf,{httpMetadata:{contentType:ct}}).catch(()=>env.FILES.put(key,buf,{httpMetadata:{contentType:ct}}));
  a.push("/f/"+key);await env.DB.prepare("UPDATE listings SET screenshots=?,updated_at=? WHERE id=?").bind(JSON.stringify(a),now(),l.id).run();bg(env,putP);return J({ok:true,url:"/f/"+key,screenshots:a})}
 await rateP;await env.FILES.put(key,buf,{httpMetadata:{contentType:ct}});
 if(kind.startsWith("kyc_")){const col={kyc_front:"id_front",kyc_back:"id_back",kyc_video:"video"}[kind];await env.DB.prepare(`INSERT INTO kyc(user_id,${col}) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET ${col}=excluded.${col}`).bind(u.id,key).run()}
 if(kind==="site_upi_qr"||kind==="site_binance_qr"){const s=JSON.parse(await cfg(env,"settings")||"{}");s.payment=s.payment||{};const pk=kind==="site_upi_qr"?"upi":"binance";s.payment[pk]={...(s.payment[pk]||{}),[pk==="upi"?"qr":"qr"]:"/f/"+key};await setCfg(env,"settings",JSON.stringify(s));await audit(env,u.id,"settings.qr",pk)}
 return J({ok:true,key,url:"/f/"+key})}
async function serveFile(req,env,u,key){
 if(!key.startsWith("pub/")){if(!u)return new Response("Sign in required",{status:401});const owner=key.split("/")[1];if(owner!==u.id&&!isOwner(u))return new Response("Not allowed",{status:403})}
 let o=await env.FILES.get(key);if(!o&&key.startsWith("pub/shots/")){await new Promise(r=>setTimeout(r,1200));o=await env.FILES.get(key)}/* v16.2: a screenshot uploaded a moment ago may still be finishing */if(!o)return new Response("Not found",{status:404});
 return new Response(o.body,{headers:{"content-type":(o.httpMetadata&&o.httpMetadata.contentType)||"application/octet-stream","cache-control":key.startsWith("pub/")?"public, max-age=31536000, immutable":"private, no-store","x-content-type-options":"nosniff"}})}

/* ---------- v16.3: KYC documents by country ---------- */
/* v16.4: KYC is open for 5 countries only (owner's choice) */
const KYC_DOCS={"India":["Aadhaar Card","PAN Card"],"Pakistan":["CNIC","Passport"],"United States":["Driver's License / State ID","Passport"],"Nepal":["Citizenship Certificate","Passport"],"Bangladesh":["National ID (NID)","Passport"]};
const kycDocsFor=c=>KYC_DOCS[c]||[];
const kycNeedsBack=t=>!/passport|pan card/i.test(String(t||""));

/* ---------- v16.3: moderation agent (rules + OCR text) ---------- */
const MODW={zero:"0",one:"1",two:"2",three:"3",four:"4",five:"5",six:"6",seven:"7",eight:"8",nine:"9",shunya:"0",sunya:"0",sifar:"0",ek:"1",do:"2",teen:"3",tin:"3",char:"4",chaar:"4",paanch:"5",panch:"5",pach:"5",chhe:"6",che:"6",chhah:"6",chah:"6",chhai:"6",saat:"7",sat:"7",aath:"8",ath:"8",nau:"9",nao:"9",
 "शून्य":"0","एक":"1","दो":"2","तीन":"3","चार":"4","पांच":"5","पाँच":"5","छह":"6","छः":"6","छे":"6","सात":"7","आठ":"8","नौ":"9"};
const modDigits=s=>String(s||"").toLowerCase().replace(/[०-९]/g,c=>String(c.charCodeAt(0)-0x966)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6F0));
function modIsPhone(D,plus){const L=D.length;if(plus)return L>=8&&L<=15;
 if(L===10)return /^[6-9]/.test(D)||/^0[1-9]/.test(D);if(L===11)return /^0[1-9]/.test(D)||/^1[2-9]/.test(D)||/^94/.test(D);
 if(L===12)return /^(91[6-9]|923|971|966|974|965|968|973|44|977|880|60|65|62|63)/.test(D);if(L===13)return /^(880|977|62|63)/.test(D);return false}
function modPhones(t){const toks=[];const re=/[0-9]+|[a-z\u0900-\u0963\u0970-\u097f]+/g;let m;
 while((m=re.exec(t))){const w=m[0];toks.push({s:m.index,e:m.index+w.length,d:/^[0-9]+$/.test(w)?w:(MODW[w]||null)})}
 const runs=[];let run=null;for(const k of toks){if(k.d==null){run=null;continue}
  if(run&&/^[\s\-.()\/,_*|:~+'"]{0,4}$/.test(t.slice(run[run.length-1].e,k.s)))run.push(k);else{run=[k];runs.push(run)}}
 const out=[];for(const r of runs){let i=0;while(i<r.length){let hit=null;
  for(let j=r.length-1;j>=i;j--){const D=r.slice(i,j+1).map(x=>x.d).join("");if(D.length<8)break;const seg=t.slice(r[i].s,r[j].e);
   if(/^\d{1,3}(,\d{2,3})+$/.test(seg.replace(/\s/g,"")))continue;const plus=/\+\s*$/.test(t.slice(Math.max(0,r[i].s-2),r[i].s));
   if(modIsPhone(D,plus)){hit={s:plus?t.lastIndexOf("+",r[i].s):r[i].s,e:r[j].e,d:D,j};break}}
  if(hit){out.push(hit);i=hit.j+1}else i++}}
 return out}
const MOD_UPI=/[a-z0-9._-]{2,}@(?:ybl|ibl|axl|ok[a-z]{2,10}|paytm|pt[a-z]{2,6}|upi|apl|yapl|fbl|axisbank|icici|sbi|hdfcbank|kotak|freecharge|airtel|jio|ikwik|wa[a-z]{3,8}|naviaxis|superyes|yesbank|idfcbank|indus|pingpay|abfspay|axisb|barodampay|boi|cnrb|federal|kbl|mahb|pnb|rbl|sib|ubi|uboi|united|vijb|timecosmos|slice|kmbl|postbank|dbs|idbi|aubank|equitas|ujjivan)(?![\w.])/g;
const MOD_EMAIL=/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/g;
const MOD_EMAIL2=/[a-z0-9._%+-]{3,}\s*(?:\(at\)|\[at\]|\{at\}|\s+at\s+|@)\s*(?:gmail|yahoo|ymail|outlook|hotmail|rediffmail|rediff|icloud|protonmail|proton|live|aol|zoho)\s*(?:\(dot\)|\[dot\]|\s+dot\s+|\.)\s*(?:com|in|co\.in|net|me)\b/g;
const MOD_WA=/(?:https?:\/\/)?(?:www\.)?(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|whatsapp\.com\/(?:channel|send|invite))\S*/g;
const MOD_TG=/(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)\/\S+/g;
const MOD_SOC=/(?:https?:\/\/)?(?:www\.)?(?:instagram\.com|instagr\.am|facebook\.com|fb\.me|fb\.com|m\.me|snapchat\.com|twitter\.com|x\.com|discord\.gg|discord\.com\/invite)\/\S+/g;
const MOD_LINK=/(?:https?:\/\/\S+|www\.\S+|\b[a-z0-9-]{2,}\.(?:com|in|net|org|xyz|io|me|link|ly|site|online|store|shop|co|app|info|biz|top|club)(?:\/\S*)?)/g;
const MOD_OKLINK=/(?:youtube\.com|youtu\.be|socialblade\.com|digiflix|tab\.bot|google\.com)/;
const MOD_HANDLE=/\b(?:insta(?:gram)?|ig|telegram|tg|snap(?:chat)?|whats\s*app|twitter|discord)\b[^@\n]{0,14}@[a-z0-9_.]{3,}/g;
const MOD_CUE=/\b(?:(?:whats\s*app|watsapp|whtsapp|telegram|insta(?:gram)?|snapchat|signal|imo|gpay|google pay|phone\s*pe|paytm)\s+(?:me|par|pe|pr|karo|kro|karein|no|number|nmbr|num|contact|msg|message|dm|chat|id)\b|(?:contact|call|msg|message|dm|text|ping|reach|inbox)\s+(?:me|us)?\s*(?:on|at|via|par|pe|pr)\s+(?:whats\s*app|telegram|insta(?:gram)?|snap(?:chat)?|signal|imo)\b|\b(?:call me|my (?:mobile |phone |whatsapp |contact )?(?:number|no\.?)|mobile number|phone number|contact number)\b)/g;
const MOD_SCAM=/\b(?:(?:pay|payment|deal|sell|buy)\s+(?:outside|directly|direct|bahar)|outside\s+(?:digiflix|escrow|the site|platform)|(?:without|no|skip|avoid)\s+escrow|direct\s+deal|advance\s+(?:payment|pay)|send\s+(?:money|payment)\s+first|deal\s+outside)\b/g;
function modFind(text,opt){opt=opt||{};const raw=String(text||"");if(!raw.trim())return [];const t=modDigits(raw);const F=[];const used=[];
 const add=(type,label,s,e,contact)=>{if(used.some(u=>s<u[1]&&e>u[0]))return;used.push([s,e]);F.push({type,label,s,e,v:raw.slice(s,e).slice(0,80),contact})};
 const each=(re,fn)=>{re.lastIndex=0;let m;while((m=re.exec(t)))fn(m)};
 each(MOD_WA,m=>add("whatsapp","WhatsApp link",m.index,m.index+m[0].length,true));
 if(!opt.channel){each(MOD_TG,m=>add("telegram","Telegram link",m.index,m.index+m[0].length,true));each(MOD_SOC,m=>add("social","Social media link",m.index,m.index+m[0].length,true))}
 each(MOD_UPI,m=>add("upi","UPI ID",m.index,m.index+m[0].length,true));
 each(MOD_EMAIL,m=>add("email","Email address",m.index,m.index+m[0].length,true));each(MOD_EMAIL2,m=>add("email","Email address",m.index,m.index+m[0].length,true));
 for(const p of modPhones(t))add("phone","Phone number",p.s,p.e,true);
 if(!opt.channel){each(MOD_HANDLE,m=>add("handle","Contact ID / handle",m.index,m.index+m[0].length,true));
  each(MOD_LINK,m=>{if(!MOD_OKLINK.test(m[0]))add("link","Outside link",m.index,m.index+m[0].length,true)});
  each(MOD_CUE,m=>add("contact","Off-platform contact request",m.index,m.index+m[0].length,false))}
 each(MOD_SCAM,m=>add("scam","Off-platform deal / scam wording",m.index,m.index+m[0].length,false));
 return F}
function modMask(text,F){let s=String(text||"");const cs=(F||[]).filter(f=>f.contact).sort((a,b)=>b.s-a.s);for(const f of cs)s=s.slice(0,f.s)+"••••••"+s.slice(f.e);return s}
function modMaskText(text,on){if(!on||!text)return text;return modMask(text,modFind(text))}
function modHide(row){try{return row&&row.mod_hide?JSON.parse(row.mod_hide):{}}catch(e){return {}}}
/* v16.34 (Arbaaz 8:13 PM PT Nov 2): the one-strike rule suspends INSTANTLY by default (strike_min 0 = instant). A delay saved before v16.34 (strike_rev < 1634) reads as 0; a value saved from v16.34 on is kept as saved. */
/* v16.35 (Arbaaz 8:29–8:31 PM PT Nov 2: "turant mat karna, kuch der ke baad" — both people must see the red popup first): the suspension lands after a short HIDDEN
   delay, default 1 minute. A value saved before v16.35 (strike_rev < 1635, incl. the instant 0 of v16.34) reads as 1; a value saved from v16.35 on is kept (0–1440, 0 = instant). */
const MODCFG=s=>{const m=Object.assign({on:true,auto_suspend:true,hours:24,check_channels:true,chat_limit:3,one_strike:true,strike_min:1},s.moderation||{});if(!(Number(m.strike_rev)>=1635))m.strike_min=1;return m};
const CV1=C=>!!(C&&C.on&&C.auto_suspend&&C.one_strike!==false);/* v16.33: one-strike contact rule active */
const CVMIN=C=>{const v=Math.round(Number(C&&C.strike_min));return Number.isFinite(v)?Math.min(1440,Math.max(0,v)):1};/* v16.35: default 1 min; 0 = instant still allowed */
const REFCFG=s=>Object.assign({on:true,bonus:100,withdrawable:false},s.referral||{});
const istTime=ts=>{try{return new Date(ts).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})}catch(e){return new Date(ts).toISOString().slice(0,16).replace("T"," ")+" UTC"}};
/* everything a user has published, as text the checker can read */
async function modItems(env,u){const it=[];const add=(fkey,label,text,fix,extra)=>it.push(Object.assign({fkey,label,text:String(text||""),fix},extra||{}));
 add("name","your display name",u.name,"#/settings/edit-profile");add("bio","your bio",u.bio,"#/settings/edit-profile");
 const keys=[];if(u.avatar&&/^\/f\/pub\/av\//.test(u.avatar))keys.push(["avatar",u.avatar.slice(3)]);if(u.banner&&/^\/f\/pub\/bn\//.test(u.banner))keys.push(["banner",u.banner.slice(3)]);
 const ls=(await env.DB.prepare("SELECT id,title,description,screenshots,mod_ch,platform,status FROM listings WHERE seller_id=? AND status IN ('unverified','pending','active','inactive')").bind(u.id).all()).results;
 for(const l of ls){add("ltitle:"+l.id,"the title of listing "+lid(l.id),l.title,"#/mylistings",{lid:l.id});add("ldesc:"+l.id,"the description of listing "+lid(l.id),l.description,"#/mylistings",{lid:l.id});
  for(const sh of JSON.parse(l.screenshots||"[]"))keys.push(["shot:"+l.id,String(sh).replace(/^\/f\//,""),l.id]);
  if(l.mod_ch){try{const c=JSON.parse(l.mod_ch);if(c&&c.text)add("channel:"+l.id,"the YouTube channel "+(c.title||"")+" (name / description)",c.text,"#/mylistings",{lid:l.id,channel:true})}catch(e){}}}
 if(keys.length){const ph=keys.map(()=>"?").join(",");const r=(await env.DB.prepare("SELECT key,text FROM mod_ocr WHERE key IN ("+ph+")").bind(...keys.map(k=>k[1])).all()).results;const m={};for(const x of r)m[x.key]=x.text;
  for(const [f,k,l] of keys){if(m[k]==null)continue;const lab=f==="avatar"?"your profile photo":f==="banner"?"your profile banner":"a screenshot of listing "+lid(l);add(f.startsWith("shot")?"shot:"+k:f+":"+k,lab,m[k],f.startsWith("shot")?"#/mylistings":"#/settings/edit-profile",{img:k,lid:l})}}
 return it}
function modSummary(F){const seen=[];for(const f of F)if(!seen.includes(f.label))seen.push(f.label);return seen.join(", ")}
async function modSig(F){return (await sha(F.map(f=>f.type+":"+String(f.v).toLowerCase().replace(/\W/g,"")).sort().join("|"))).slice(0,16)}
/* re-check one user: open new warnings, close fixed ones, refresh what is hidden publicly */
async function modScanUser(env,uid){const s=await settings(env);const C=MODCFG(s);if(!C.on)return;const u=await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(uid).first();if(!u||isStaff(u))return;
 const items=await modItems(env,u);const viol={};for(const it of items){const F=modFind(it.text,{channel:!!it.channel});if(F.length)viol[it.fkey]={it,F,sig:await modSig(F)}}
 const flags=(await env.DB.prepare("SELECT * FROM mod_flags WHERE user_id=? AND target!='chat' AND status IN ('open','suspended','ok')").bind(uid).all()).results;
 const t=now();
 for(const k of Object.keys(viol)){const v=viol[k];const ex=flags.find(f=>f.field===k&&(f.status==="open"||f.status==="suspended"));const okd=flags.find(f=>f.field===k&&f.status==="ok"&&f.sig===v.sig);if(okd)continue;
  const found=modSummary(v.F),excerpt=v.F.map(f=>f.v).join(" · ").slice(0,300);
  if(ex){if(ex.sig!==v.sig)await env.DB.prepare("UPDATE mod_flags SET found=?,excerpt=?,sig=?,contact=?,updated_at=? WHERE id=?").bind(found,excerpt,v.sig,v.F.some(f=>f.contact)?1:0,t,ex.id).run();continue}
  const due=t+Math.max(1,Number(C.hours)||24)*3600000;
  await env.DB.prepare("INSERT INTO mod_flags(user_id,target,target_id,field,label,found,excerpt,sig,contact,fix,status,due_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,'open',?,?,?)").bind(uid,k.split(":")[0],String(v.it.lid||v.it.img||""),k,v.it.label,found,excerpt,v.sig,v.F.some(f=>f.contact)?1:0,v.it.fix||"",due,t,t).run();
  await notifyNow(env,uid,"⚠️ Remove this within "+(Number(C.hours)||24)+" hours","We found "+found.toLowerCase()+" in "+v.it.label+". Remove it within "+(Number(C.hours)||24)+" hours (by "+istTime(due)+") or your account will be suspended automatically. Keep every contact and payment inside DigiFlix.",v.it.fix||"#/dashboard")}
 for(const f of flags){if(f.status==="ok"||viol[f.field])continue;
  if(f.status==="open"){await env.DB.prepare("UPDATE mod_flags SET status='resolved',updated_at=?,note='Removed by the user' WHERE id=?").bind(t,f.id).run();await notifyNow(env,uid,"✓ Warning cleared","Thanks — the problem in "+f.label+" is gone. Your account is in good standing.","#/dashboard")}
  else if(f.status==="suspended")await env.DB.prepare("UPDATE mod_flags SET note='Removed by the user after suspension',updated_at=? WHERE id=?").bind(t,f.id).run()}
 await modApplyHide(env,uid)}
async function modApplyHide(env,uid){MODHID.at=0;const fl=(await env.DB.prepare("SELECT field FROM mod_flags WHERE user_id=? AND contact=1 AND status IN ('open','suspended')").bind(uid).all()).results;
 const uh={};const lh={};const shots=[];for(const f of fl){const i=f.field.indexOf(":");const k=i<0?f.field:f.field.slice(0,i),id=i<0?"":f.field.slice(i+1);if(k==="name"||k==="bio")uh[k]=1;else if(k==="avatar"||k==="banner")uh[k]=1;
  else if(k==="ltitle"||k==="ldesc"){(lh[id]=lh[id]||{})[k==="ltitle"?"title":"description"]=1}else if(k==="shot")shots.push(id)}
 const ls=(await env.DB.prepare("SELECT id,screenshots,mod_hide FROM listings WHERE seller_id=?").bind(uid).all()).results;
 for(const l of ls){const h=lh[l.id]||{};const sh=JSON.parse(l.screenshots||"[]").map(x=>String(x).replace(/^\/f\//,"")).filter(k=>shots.includes(k));if(sh.length)h.shots=sh;const v=Object.keys(h).length?JSON.stringify(h):null;if(v!==(l.mod_hide||null))await env.DB.prepare("UPDATE listings SET mod_hide=? WHERE id=?").bind(v,l.id).run()}
 await env.DB.prepare("UPDATE users SET mod_hide=? WHERE id=?").bind(Object.keys(uh).length?JSON.stringify(uh):null,uid).run()}
/* fetch the listed YouTube channel's name + description and keep it for the checker */
async function modChannel(env,l){if(!l||l.platform!=="YouTube"||!l.url)return;let txt="",title=l.title||"";
 try{const ch=await fetchChannel(env,l.url);title=ch.title||title;txt=[ch.title,ch.about].filter(Boolean).join("\n")}catch(e){await env.DB.prepare("UPDATE listings SET mod_ch_at=? WHERE id=?").bind(now(),l.id).run();return}
 await env.DB.prepare("UPDATE listings SET mod_ch=?,mod_ch_at=? WHERE id=?").bind(JSON.stringify({title,text:txt.slice(0,6000)}),now(),l.id).run()}
async function modSuspend(env,uid,why,extra){await env.DB.prepare("UPDATE users SET suspended=1,suspend_reason=?,suspended_at=CASE WHEN suspended=1 AND suspended_at IS NOT NULL THEN suspended_at ELSE ? END WHERE id=?").bind(("Automatic: "+why).slice(0,300),now(),uid).run();
 await notifyNow(env,uid,"Account suspended","Your account was suspended automatically because "+why+" Contact DigiFlix support from the Support page.","#/support");await audit(env,"moderation","user.auto_suspend",uid,{why})
 /* v16.34: owner Telegram alert for every automatic suspension */bg(env,oaUser(env,uid).then(x=>ownerAlert(env,"viol","🚫 Auto-suspend: "+oaWho(x)+"\nKyun: "+why+(extra?"\n"+extra:"")+"\n\nGalat laga to chat ⋮ → Unsuspend ya Admin → Users\n"+OA_ADM+"/users")))}
/* v16.33 (Arbaaz 7:53 PM PT Nov 2): ONE-STRIKE contact rule. The first contact detail / off-platform contact in a buyer↔seller chat → the message stays hidden (as before),
   a red warning card goes into the chat for BOTH people (popup + sound + vibration in the app), and the sender's account is suspended permanently after
   Settings → moderation.strike_min minutes (v16.34: default 0 = instant, suspended in the same request). There is no cron, so the pending time is stored on the user (users.cv_sus_at) and enforced on any later
   request: a site-wide check (cvSweep, every few seconds on any API request) and the signed-in user's own check (currentUser). Owner / agent (DigiFlix [ESCROW]) accounts never. */
function cvHits(F){return (F||[]).filter(f=>f&&f.contact&&f.type!=="link"&&f.type!=="scam")}
async function cvStrike(env,u,cv,msgId,F){try{const s=await settings(env);const C=MODCFG(s);if(!CV1(C)||!u||!cv||isStaff(u)||u.suspended)return null;
 if(cv.kind==="support"||!(cv.buyer_id===u.id||cv.seller_id===u.id))return null;const hit=cvHits(F);if(!hit.length)return null;
 const t=now();const mins=CVMIN(C);const inst=mins===0;/* v16.34: 0 = instant suspension */const rule=chatRule(hit).slice(0,200);
 const ex=await env.DB.prepare("SELECT cv_sus_at FROM users WHERE id=?").bind(u.id).first();let at=ex&&ex.cv_sus_at?Number(ex.cv_sus_at):0;
 if(!at){at=t+mins*60000;await env.DB.prepare("UPDATE users SET cv_sus_at=?,cv_sus_why=? WHERE id=? AND cv_sus_at IS NULL").bind(at,rule.slice(0,120),u.id).run();
  const re=await env.DB.prepare("SELECT cv_sus_at FROM users WHERE id=?").bind(u.id).first();if(re&&re.cv_sus_at)at=Number(re.cv_sus_at)}
 const same=await env.DB.prepare("SELECT id,sysmsg_id FROM cv_warn WHERE user_id=? AND conv_id=? AND status='pending'").bind(u.id,cv.id).first();
 if(same)return {id:same.sysmsg_id,suspend_at:at,mins,server_now:t};
 const role=cv.buyer_id===u.id?"Buyer":"Seller";const left=inst?0:Math.max(1,Math.round((at-t)/60000));
 const body=inst?"🚫 Contact info share karna mana hai. "+u.name+" ("+role+") ka account turant permanently suspend kar diya gaya. · Sharing contact details is not allowed — this account was permanently suspended instantly."
  :"⚠️ Contact info share karna mana hai — "+u.name+" ("+role+") ka account thodi der mein permanently suspend ho jayega. · Sharing contact details is not allowed — this account will be permanently suspended shortly.";/* v16.35: no minute number shown to users */
 const mr=await env.DB.prepare("INSERT INTO messages(conv_id,sender_id,body,raw,flagged,system,okind,created_at) VALUES(?,?,?,?,0,1,'cvwarn',?)").bind(cv.id,"system",body,JSON.stringify({uid:u.id,name:u.name,role,at,mins:left}),t).run();
 const sid=mr.meta.last_row_id;
 await env.DB.prepare("INSERT INTO cv_warn(user_id,conv_id,msg_id,sysmsg_id,rule,created_at,suspend_at,status) VALUES(?,?,?,?,?,?,?,'pending')").bind(u.id,cv.id,msgId||null,sid,rule,t,at).run();
 await env.DB.prepare("UPDATE convs SET last_at=?,last_text=? WHERE id=?").bind(t,inst?"🚫 Account suspended — contact details shared":"⚠️ Warning: account will be suspended",cv.id).run();
 const oid=cv.buyer_id===u.id?cv.seller_id:cv.buyer_id;const link="#/chat/"+cv.id;
 if(!inst)bg(env,notifyNow(env,u.id,"⚠️ Final warning — account will be suspended","Contact info share karna mana hai. You shared contact details in chat C-"+cv.id+", so your account will be permanently suspended shortly.",link).catch(()=>{}));
 if(oid)bg(env,notifyNow(env,oid,"⚠️ Warning in your chat",u.name+" tried to share contact details in chat C-"+cv.id+". "+(inst?"Their account is permanently suspended.":"Their account will be suspended.")+" Never deal or pay outside DigiFlix.",link).catch(()=>{}));
 await audit(env,u.id,"chat.cv_strike",cv.id,{msg:msgId,at,rule,instant:inst});
 /* v16.34: owner Telegram alert (the instant case sends one combined alert from the suspension itself) */
 if(!inst)ownerAlert(env,"viol","⚠️ Contact rule violation\nUser: "+oaWho(u)+" — "+role+"\nChat: C-"+cv.id+(cv.deal_id?" · Deal "+dealNo(cv.deal_id):"")+"\nKya share kiya: "+rule+"\n⏱ "+left+" min mein suspend ("+istTime(at)+" IST)\n\nGalat ho to us se pehle chat ⋮ → Unsuspend\n"+SEO_ORIGIN+"/#/chat/"+cv.id);
 if(inst){await cvApply(env,u.id);return {id:sid,suspend_at:at,mins:0,instant:true,state:"suspended",server_now:t}}
 return {id:sid,suspend_at:at,mins:left,server_now:t}}catch(e){console.log("cvStrike",e&&e.stack||e);return null}}
/* the pending suspension lands (called by cvSweep / currentUser once suspend time has passed) — claims the row first so it runs once */
async function cvApply(env,uid){try{const x=await env.DB.prepare("SELECT id,name,role,suspended,cv_sus_at,cv_sus_why FROM users WHERE id=?").bind(uid).first();
 if(!x||!x.cv_sus_at||Number(x.cv_sus_at)>now())return false;
 const cl=await env.DB.prepare("UPDATE users SET cv_sus_at=NULL WHERE id=? AND cv_sus_at=?").bind(uid,x.cv_sus_at).run();if(!cl.meta||!cl.meta.changes)return false;
 const t=now();if(isStaff(x)){await env.DB.prepare("UPDATE cv_warn SET status='exempt',done_at=? WHERE user_id=? AND status='pending'").bind(t,uid).run();return false}
 const ws0=(await env.DB.prepare("SELECT w.conv_id,c.deal_id,c.buyer_id FROM cv_warn w LEFT JOIN convs c ON c.id=w.conv_id WHERE w.user_id=? AND w.status='pending'").bind(uid).all().catch(()=>({results:[]}))).results||[];
 const oaX="Chat: "+([...new Set(ws0.map(r=>"C-"+r.conv_id+(r.deal_id?" ("+dealNo(r.deal_id)+")":"")+" — "+(r.buyer_id===uid?"Buyer":"Seller")))].join(", ")||"—")+"\nRule: 1 strike = permanent suspend"+(ws0[0]?"\n"+SEO_ORIGIN+"/#/chat/"+ws0[0].conv_id:"");
 if(!x.suspended)await modSuspend(env,uid,"contact details were shared in chat ("+(x.cv_sus_why||"contact details")+") — one-strike rule, permanent.",oaX);/* v16.34: oaX = owner Telegram alert details */
 await env.DB.prepare("UPDATE mod_flags SET status='suspended',updated_at=?,note='One-strike rule: contact details in chat' WHERE id=(SELECT max(id) FROM mod_flags WHERE user_id=? AND target='chat')").bind(t,uid).run().catch(()=>{});
 const ws=(await env.DB.prepare("SELECT id,conv_id FROM cv_warn WHERE user_id=? AND status='pending'").bind(uid).all()).results;
 await env.DB.prepare("UPDATE cv_warn SET status='suspended',done_at=? WHERE user_id=? AND status='pending'").bind(t,uid).run();
 const seen=new Set();for(const w of ws){if(seen.has(w.conv_id))continue;seen.add(w.conv_id);const cv=await env.DB.prepare("SELECT buyer_id,seller_id FROM convs WHERE id=?").bind(w.conv_id).first();const role=cv&&cv.seller_id===uid?"Seller":"Buyer";
  const txt="🚫 "+x.name+" ("+role+") is permanently suspended — contact details were shared in this chat. Never pay or deal outside DigiFlix.";
  await env.DB.prepare("INSERT INTO messages(conv_id,sender_id,body,flagged,system,okind,created_at) VALUES(?,?,?,0,1,'warn',?)").bind(w.conv_id,"system",txt,t).run();
  await env.DB.prepare("UPDATE convs SET last_at=?,last_text=? WHERE id=?").bind(t,txt.slice(0,120),w.conv_id).run()}
 return true}catch(e){console.log("cvApply",e&&e.stack||e);return false}}
let CVSWEPT=0;
async function cvSweep(env){if(now()-CVSWEPT<4000)return;CVSWEPT=now();try{const r=(await env.DB.prepare("SELECT id FROM users WHERE cv_sus_at IS NOT NULL AND cv_sus_at<=? LIMIT 20").bind(now()).all()).results;for(const x of r)await cvApply(env,x.id)}catch(e){}}
/* admin unsuspend / cancel: clears a pending one-strike suspension too */
async function cvClear(env,uid,status){try{await env.DB.prepare("UPDATE users SET cv_sus_at=NULL WHERE id=?").bind(uid).run();await env.DB.prepare("UPDATE cv_warn SET status=?,done_at=? WHERE user_id=? AND status='pending'").bind(status||"cancelled",now(),uid).run()}catch(e){}}
let XSWEPT=0;/* v16.4: the 7-day timers fire their prompts on time even when nobody opens the deal (runs on site traffic, at most every 2 min) */
async function xferSweep(env){if(now()-XSWEPT<120000)return;XSWEPT=now();const last=int(await cfg(env,"xfer_sweep"),0);if(now()-last<110000)return;await setCfg(env,"xfer_sweep",String(now()));
 const r=await env.DB.prepare("SELECT * FROM deals WHERE xfer=1 AND phase NOT IN ('completed','cancelled') AND ((xfer_acc_at IS NOT NULL AND xfer_own_at IS NULL AND xfer_t1_note IS NULL AND hold_until<=?) OR (xfer_bacc_at IS NOT NULL AND transferred_at IS NULL AND xfer_t2_note IS NULL AND xfer_t2_until<=?)) LIMIT 20").bind(now(),now()).all().catch(()=>({results:[]}));
 for(const d of r.results)await tickDeal(env,d)}
let MODSWEPT=0;
async function modSweep(env,force){if(!force&&now()-MODSWEPT<300000)return;MODSWEPT=now();const s=await settings(env);const C=MODCFG(s);if(!C.on)return;
 const last=int(await cfg(env,"mod_sweep"),0);if(!force&&now()-last<240000)return;await setCfg(env,"mod_sweep",String(now()));
 const due=(await env.DB.prepare("SELECT DISTINCT user_id FROM mod_flags WHERE status='open' AND due_at<=? LIMIT 10").bind(now()).all()).results;
 for(const d of due){const cl=(await env.DB.prepare("SELECT l.* FROM listings l WHERE l.seller_id=? AND l.id IN (SELECT CAST(target_id AS INTEGER) FROM mod_flags WHERE user_id=? AND status='open' AND field LIKE 'channel:%')").bind(d.user_id,d.user_id).all()).results;
  if(C.check_channels)for(const l of cl)await modChannel(env,l);
  await modScanUser(env,d.user_id);
  const still=(await env.DB.prepare("SELECT * FROM mod_flags WHERE user_id=? AND status='open' AND due_at<=?").bind(d.user_id,now()).all()).results;
  if(still.length&&C.auto_suspend){const u=await env.DB.prepare("SELECT suspended,role FROM users WHERE id=?").bind(d.user_id).first();
   await env.DB.prepare("UPDATE mod_flags SET status='suspended',updated_at=?,note='Not removed in time — account suspended automatically' WHERE user_id=? AND status='open' AND due_at<=?").bind(now(),d.user_id,now()).run();
   if(u&&!u.suspended&&!isStaff(u))await modSuspend(env,d.user_id,"the "+still.map(f=>f.found.toLowerCase()).join(", ")+" in "+still.map(f=>f.label).join(", ")+" was not removed within "+(Number(C.hours)||24)+" hours.")}}
 if(C.check_channels){const ls=(await env.DB.prepare("SELECT * FROM listings WHERE platform='YouTube' AND status IN ('unverified','pending','active','inactive') AND (mod_ch_at IS NULL OR mod_ch_at<?) ORDER BY COALESCE(mod_ch_at,0) LIMIT 3").bind(now()-DAY).all()).results;
  for(const l of ls){await modChannel(env,l);await modScanUser(env,l.seller_id)}}}
/* chat: the message is already hidden from the other person; log it, warn the sender, suspend after repeated attempts */
async function modChat(env,u,convId){const s=await settings(env);const C=MODCFG(s);if(!C.on||!u)return;const staff=isStaff(u);
 const m=await env.DB.prepare("SELECT id,body,raw,viol FROM messages WHERE conv_id=? AND sender_id=? ORDER BY id DESC LIMIT 1").bind(convId,u.id).first();if(!m||!m.raw)return;
 const F=modFind(m.raw);const contact=F.filter(f=>f.contact);if(!F.length&&m.raw===m.body)return;const found=m.viol||(F.length?modSummary(F):"Contact details");
 if(await env.DB.prepare("SELECT id FROM mod_flags WHERE field=?").bind("chat:"+m.id).first())return;
 await env.DB.prepare("INSERT INTO mod_flags(user_id,target,target_id,field,label,found,excerpt,sig,contact,fix,status,due_at,created_at,updated_at,conv_id,reviewed) VALUES(?,?,?,?,?,?,?,?,?,?,'logged',NULL,?,?,?,0)").bind(u.id,"chat",String(m.id),"chat:"+m.id,"a chat message",found,m.raw.slice(0,300),"",contact.length?1:0,"#/chats",now(),now(),convId).run();
 if(staff)return;
 const n=(await env.DB.prepare("SELECT count(*) n FROM mod_flags WHERE user_id=? AND target='chat' AND contact=1 AND created_at>?").bind(u.id,now()-7*DAY).first()).n;const lim=Math.max(1,int(C.chat_limit,3));
 if(!CV1(C)&&contact.length&&n>=lim&&C.auto_suspend){const x=await env.DB.prepare("SELECT suspended FROM users WHERE id=?").bind(u.id).first();if(x&&!x.suspended){await env.DB.prepare("UPDATE mod_flags SET status='suspended',note='Repeated contact sharing in chat' WHERE id=(SELECT max(id) FROM mod_flags WHERE user_id=? AND target='chat')").bind(u.id).run();await modSuspend(env,u.id,"contact details were shared in chat "+n+" times in 7 days.")}return}
 if(CV1(C)&&cvHits(chatFind(m.raw)).length)return;/* v16.33: the one-strike warning already went out (cvStrike) */
 const lastW=await env.DB.prepare("SELECT max(created_at) t FROM notifications WHERE user_id=? AND title LIKE '⚠️ Contact details blocked%'").bind(u.id).first();
 if(!lastW||!lastW.t||now()-lastW.t>6*3600000)await notifyNow(env,u.id,"⚠️ Contact details blocked in chat","Your message had "+found.toLowerCase()+", so DigiFlix hid it. Sharing contact details or dealing outside DigiFlix is not allowed"+(CV1(C)?".":contact.length?" — after "+lim+" tries your account is suspended automatically.":"."),"#/chats")}
async function modAfter(env,u,url,req,status,rc){try{const P=url.pathname.replace(/^\/api\//,"").split("/").filter(Boolean);const [a,b,c]=P;const M=req.method;if(!u||M==="GET"||status>=400)return;
 if(a==="upload"){const kind=url.searchParams.get("kind");if(!["avatar","banner","shot"].includes(kind)||!rc)return;const j=await rc.json().catch(()=>null);if(j&&j.key)await env.DB.prepare("INSERT OR IGNORE INTO mod_ocr(key,user_id,kind,text,created_at) VALUES(?,?,?,NULL,?)").bind(j.key,u.id,kind,now()).run();if(kind==="shot")await modScanUser(env,u.id);return}
 if(a==="convs"&&c==="messages"){await modChat(env,u,int(b));return}
 if(a==="listings"&&!b&&M==="POST"){const l=await env.DB.prepare("SELECT * FROM listings WHERE seller_id=? ORDER BY id DESC LIMIT 1").bind(u.id).first();if(l&&MODCFG(await settings(env)).check_channels)await modChannel(env,l);await modScanUser(env,u.id);return}
 if(a==="listings"&&b&&c==="verify"){if(url.searchParams.get("auto")==="1")return;/* v16.6: silent auto-checks skip the scan */const l=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(b)).first();if(l&&l.seller_id===u.id&&MODCFG(await settings(env)).check_channels)await modChannel(env,l);await modScanUser(env,u.id);return}
 if(a==="me"||a==="listings"||a==="mod")await modScanUser(env,u.id)}catch(e){console.log("modAfter",e&&e.stack||e)}}

/* ---------- v16.3: referrals ---------- */
function emailNorm(e){e=String(e||"").toLowerCase().trim();let [l,d]=e.split("@");if(!d)return e;if(d==="googlemail.com")d="gmail.com";l=l.split("+")[0];if(d==="gmail.com")l=l.replace(/\./g,"");return l+"@"+d}
async function refCodeFor(env,u){if(u.ref_code)return u.ref_code;const A="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
 for(let i=0;i<6;i++){const a=new Uint8Array(7);crypto.getRandomValues(a);const c=[...a].map(x=>A[x%A.length]).join("");try{const r=await env.DB.prepare("UPDATE users SET ref_code=? WHERE id=? AND ref_code IS NULL").bind(c,u.id).run();if(r.meta.changes)return c;const x=await env.DB.prepare("SELECT ref_code FROM users WHERE id=?").bind(u.id).first();if(x&&x.ref_code)return x.ref_code}catch(e){}}
 bad("Could not create your link — please try again")}
async function refCredit(env,nu,ref,dev,ip){const code=String(ref||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,12);if(!code||!nu)return;
 const r=await env.DB.prepare("SELECT * FROM users WHERE ref_code=?").bind(code).first();if(!r)return;
 const s=await settings(env);const R=REFCFG(s);const en=emailNorm(nu.email);const devh=dev?(await sha("dev:"+dev)).slice(0,32):null;const iph=ip?(await sha("ip:"+ip)).slice(0,32):null;
 let st="paid",why="";const amt=Math.max(0,int(R.bonus,0));
 if(r.id===nu.id||emailNorm(r.email)===en){st="blocked";why="Self-referral"}
 else if(r.banned){st="blocked";why="Referrer is banned"}
 else if(await env.DB.prepare("SELECT id FROM referrals WHERE email_norm=?").bind(en).first()){st="blocked";why="This Google account was referred before"}
 else if(devh&&(r.dev_hash===devh||await env.DB.prepare("SELECT id FROM users WHERE dev_hash=? AND id!=?").bind(devh,nu.id).first()||await env.DB.prepare("SELECT id FROM referrals WHERE device=? AND status='paid'").bind(devh).first())){st="blocked";why="Same device as another account"}
 else if(iph&&(await env.DB.prepare("SELECT count(*) n FROM referrals WHERE ip=? AND status='paid' AND created_at>?").bind(iph,now()-DAY).first()).n>=3){st="blocked";why="Too many sign-ups from one network today"}
 else if(!R.on||!amt){st="off";why="Referral bonus was switched off"}
 await env.DB.prepare("INSERT OR IGNORE INTO referrals(referrer_id,referee_id,email_norm,device,ip,status,bonus,reason,created_at) VALUES(?,?,?,?,?,?,?,?,?)").bind(r.id,nu.id,en,devh,iph,st,st==="paid"?amt:0,why,now()).run();
 await env.DB.prepare("UPDATE users SET referred_by=? WHERE id=?").bind(r.id,nu.id).run();
 if(st==="paid"){await led(env,r.id,R.withdrawable?"earnings":"deposit","referral",amt,"ref:"+nu.id,"Referral bonus — "+String(nu.name||"A friend").split(" ")[0]+" joined");
  await notifyNow(env,r.id,"Referral bonus ₹"+fmtN(amt)+" 🎁",String(nu.name||"A friend").split(" ")[0]+" joined DigiFlix with your link. ₹"+fmtN(amt)+" was added to your wallet.","#/wallet")}
 await audit(env,nu.id,"referral",r.id,{st,why})}

let MODHID={at:0,set:new Set()};
async function modHidden(env){if(now()-MODHID.at<60000)return MODHID.set;try{const r=(await env.DB.prepare("SELECT field FROM mod_flags WHERE contact=1 AND status IN ('open','suspended') AND (field LIKE 'avatar:%' OR field LIKE 'banner:%' OR field LIKE 'shot:%')").all()).results;MODHID={at:now(),set:new Set(r.map(x=>x.field.replace(/^(avatar|banner|shot):/,"")))}}catch(e){MODHID={at:now(),set:new Set()}}return MODHID.set}
const MOD_PH='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e2e8f0"/><stop offset="1" stop-color="#cbd5e1"/></linearGradient></defs><rect width="600" height="200" fill="url(#g)"/><text x="300" y="108" font-family="sans-serif" font-size="22" fill="#64748b" text-anchor="middle">Hidden by DigiFlix review</text></svg>';

/* ---------- API ---------- */
async function api(req,env,url,u){
 const P=url.pathname.replace(/^\/api\//,"").split("/").filter(Boolean);const M=req.method;const s=await settings(env);
 let _bd;const body=async()=>{if(_bd!==undefined)return _bd;try{_bd=await req.json()}catch(e){_bd={}}return _bd};
 const need=()=>{if(!u)throw new HttpErr(401,"Please sign in");if(u.banned)deny("Your account is banned");};
 const needActive=()=>{need();if(u.suspended&&!u._susOK)deny("Your account is suspended — contact support")};
 const staff=()=>{need();if(!isStaff(u))deny()};const owner=()=>{need();if(!isOwner(u))deny()};
 const a=P[0],b=P[1],c=P[2];
 /* v16.19: SUSPENDED account (Admin → Users → Suspend). The person can only (a) see their own listings (read-only) and (b) use their own
    Support chat / tickets. Every other change is refused here, server-side, before any route runs. Staff accounts are never suspended. */
 if(u&&u.suspended&&!u.banned&&!isStaff(u)){const SUSM="Your account is suspended. You can only view your listings and raise a Support ticket.";
  const supConv=async id=>{const cv=await env.DB.prepare("SELECT kind,buyer_id FROM convs WHERE id=?").bind(int(id)).first();return !!(cv&&cv.kind==="support"&&cv.buyer_id===u.id)};
  let ok=false;
  if(M==="GET"||M==="HEAD"){ok=true;
   /* v16.39 (Arbaaz 11:04 PM PT Nov 2): a suspended person has ONLY the Ticket flow — no chat at all (not even the support chat) and no
      Owner Message channel. Tickets (and the owner's replies on them) are read through GET /api/my/tickets. */
   if(a==="convs"&&b)ok=c==="img"&&!!P[3]&&String(P[3]).startsWith("tk-")&&(await supConv(b));/* v16.41: only their own ticket attachments */
   if(a==="channel")ok=false;
}
  else{
   if(a==="auth")ok=true;/* sign out */
   else if(a==="notifications"||a==="push")ok=true;/* mark read / this device's alerts (support replies) */
   else if(a==="convs"&&!b){const x=await req.clone().json().catch(()=>({}));ok=x.kind==="support"}
   else if(a==="convs"&&b&&c==="tkfile"&&M==="POST"&&(await supConv(b)))ok=true;/* v16.41: a photo / video on a ticket */
   /* v16.39: only a new ticket ("🎫 Ticket · …") or a reply on one of their own tickets ("Re: T-<id> · …") can be written into the support chat */
   else if(a==="convs"&&b&&c==="messages"&&M==="POST"&&(await supConv(b))){const x=await req.clone().json().catch(()=>({}));const t=String(x&&x.body||"");
    if(/^🎫 Ticket · /.test(t))ok=true;else{const mm=t.match(/^Re: T-(\d+) · \S/);if(mm){const tk=await env.DB.prepare("SELECT id FROM messages WHERE id=? AND conv_id=? AND sender_id=? AND (body LIKE '🎫 Ticket%' OR raw LIKE '🎫 Ticket%')").bind(int(mm[1]),int(b),u.id).first();ok=!!tk}}}}
  if(!ok)deny(SUSM);
  u={...u,_susOK:1}}/* the allowed calls run as normal (needActive passes; boot / me still report suspended) */
 /* ===EXT:v163=== */
 /* v16.39: the person's own Support tickets with their threads (the owner's "Re: T-<id>" replies and the person's replies), read-only list.
    Tickets stay ordinary messages in the person's support chat, so Admin → Support desk / Telegram alerts work exactly as before. */
 if(a==="my"&&b==="tickets"&&!c&&M==="GET"){need();
  return J(await tkFor(env,u.id,!!(u.suspended&&!isStaff(u))))}

 /* v16.14: Owner Message channel — read by everyone, written by the owner/admin only (no replies) */
 if(a==="channel"){const tv=annTestViewer(u);
  if(!b&&M==="GET"){const rows=(await env.DB.prepare(`SELECT a.*,(SELECT count(*) FROM ann_react r WHERE r.ann_id=a.id) likes FROM announcements a WHERE ${ANN_VIS.replace(/test/g,"a.test")} ORDER BY a.pinned DESC,a.id DESC LIMIT 200`).bind(tv).all()).results;
   let liked=new Set(),last=0;if(u&&rows.length){const lk=(await env.DB.prepare(`SELECT ann_id FROM ann_react WHERE user_id=? AND ann_id IN (${rows.map(()=>"?").join(",")})`).bind(u.id,...rows.map(r=>r.id)).all()).results;liked=new Set(lk.map(r=>r.ann_id));const rr=await env.DB.prepare("SELECT last_id FROM ann_reads WHERE user_id=?").bind(u.id).first();last=rr?rr.last_id:0}
   return J({items:rows.map(r=>annOut(r,u,liked.has(r.id))),can_post:!!(u&&isOwner(u)),last_read:last,signed_in:!!u})}
  if(b==="read"&&M==="POST"){need();const m=await env.DB.prepare(`SELECT COALESCE(max(id),0) m FROM announcements WHERE ${ANN_VIS}`).bind(tv).first();const mx=m?m.m:0;
   await env.DB.prepare("INSERT INTO ann_reads(user_id,last_id,at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET last_id=MAX(ann_reads.last_id,excluded.last_id),at=excluded.at").bind(u.id,mx,now()).run();
   await env.DB.prepare("UPDATE notifications SET read=1 WHERE user_id=? AND read=0 AND link LIKE '#/channel%'").bind(u.id).run();return J({ok:true,last_id:mx})}
  if(!b&&M==="POST"){owner();const x=await body();const text=str(x.text,4000),title=str(x.title,120),image=x.image?String(x.image):"";
   if(!text&&!image)bad("Write the announcement first");if(image&&!/^\/f\/pub\/site\/[\w.-]+$/.test(image))bad("Please upload the image again");await rate(env,"ann:"+u.id,60,3600000);
   const r=await env.DB.prepare("INSERT INTO announcements(title,text,image,pinned,test,created_by,created_at) VALUES(?,?,?,?,?,?,?) RETURNING *").bind(title,text,image,x.pin?1:0,x.test?1:0,u.id,now()).first();
   await env.DB.prepare("INSERT INTO ann_reads(user_id,last_id,at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET last_id=MAX(ann_reads.last_id,excluded.last_id),at=excluded.at").bind(u.id,r.id,now()).run();
   const sent=await annFanout(env,r,u.id);bg(env,annSweep(env,40).catch(()=>{}));await audit(env,u.id,"channel.post",r.id,{test:!!x.test,sent});
   return J({ok:true,item:annOut({...r,sent},u,false),notified:sent})}
  const id=int(b,0);
  if(id&&!c&&M==="PATCH"){owner();const x=await body();const cur=await env.DB.prepare("SELECT * FROM announcements WHERE id=?").bind(id).first();if(!cur)nf("Announcement not found");
   const text=x.text!==undefined?str(x.text,4000):cur.text,title=x.title!==undefined?str(x.title,120):cur.title;let image=x.image!==undefined?(x.image?String(x.image):""):cur.image;
   if(image&&!/^\/f\/pub\/site\/[\w.-]+$/.test(image))bad("Please upload the image again");if(!text&&!image)bad("An announcement can't be empty");
   await env.DB.prepare("UPDATE announcements SET title=?,text=?,image=?,edited_at=? WHERE id=?").bind(title,text,image,now(),id).run();await audit(env,u.id,"channel.edit",id);
   const r=await env.DB.prepare("SELECT * FROM announcements WHERE id=?").bind(id).first();return J({ok:true,item:annOut(r,u,false)})}
  if(id&&!c&&M==="DELETE"){owner();const cur=await env.DB.prepare("SELECT id,image FROM announcements WHERE id=?").bind(id).first();if(!cur)nf("Announcement not found");
   await env.DB.batch([env.DB.prepare("DELETE FROM announcements WHERE id=?").bind(id),env.DB.prepare("DELETE FROM ann_react WHERE ann_id=?").bind(id),env.DB.prepare("DELETE FROM ann_q WHERE ann_id=?").bind(id),env.DB.prepare("DELETE FROM notifications WHERE link=?").bind("#/channel?a="+id)]);
   if(cur.image&&cur.image.startsWith("/f/pub/site/"))bg(env,env.FILES.delete(cur.image.slice(3)).catch(()=>{}));await audit(env,u.id,"channel.delete",id);return J({ok:true,deleted:id})}
  if(id&&c==="pin"&&M==="POST"){owner();const x=await body();await env.DB.prepare("UPDATE announcements SET pinned=? WHERE id=?").bind(x.pin?1:0,id).run();return J({ok:true,pinned:!!x.pin})}
  if(id&&c==="like"&&M==="POST"){need();const ex=await env.DB.prepare(`SELECT id FROM announcements WHERE id=?2 AND ${ANN_VIS}`).bind(tv,id).first();if(!ex)nf("Announcement not found");
   const had=await env.DB.prepare("SELECT 1 x FROM ann_react WHERE ann_id=? AND user_id=?").bind(id,u.id).first();
   if(had)await env.DB.prepare("DELETE FROM ann_react WHERE ann_id=? AND user_id=?").bind(id,u.id).run();else await env.DB.prepare("INSERT OR IGNORE INTO ann_react(ann_id,user_id,at) VALUES(?,?,?)").bind(id,u.id,now()).run();
   const n=await env.DB.prepare("SELECT count(*) n FROM ann_react WHERE ann_id=?").bind(id).first();return J({ok:true,liked:!had,likes:n.n})}
  if(b==="sweep"&&M==="POST"){owner();return J({ok:true,out:await annSweep(env,40)})}
  nf()}
 /* v16.3 support exception for suspended accounts: now part of the v16.19 gate above */
 /* v16.3: profile banner (the rest of PATCH /me continues below) */
 if(a==="me"&&!b&&M==="PATCH"){const x=await req.clone().json().catch(()=>({}));if(x.banner!==undefined){need();const bn=x.banner?String(x.banner):null;if(bn&&!/^\/f\/pub\/bn\/[\w.-]+$/.test(bn))bad("Please upload the banner again");await env.DB.prepare("UPDATE users SET banner=? WHERE id=?").bind(bn,u.id).run()}}
 /* v16.3: referral program */
 if(a==="referral"&&!b&&M==="GET"){need();const code=await refCodeFor(env,u);const R=REFCFG(s);
  const [rs,lst]=await env.DB.batch([env.DB.prepare("SELECT count(*) n, COALESCE(sum(bonus),0) b FROM referrals WHERE referrer_id=? AND status!='blocked'").bind(u.id),env.DB.prepare("SELECT r.status,r.bonus,r.created_at,x.name FROM referrals r LEFT JOIN users x ON x.id=r.referee_id WHERE r.referrer_id=? ORDER BY r.id DESC LIMIT 50").bind(u.id)]);
  return J({code,link:pubOrigin(req,url)+"/?ref="+code,joined:rs.results[0].n,earned:rs.results[0].b,bonus:int(R.bonus,0),on:!!R.on,withdrawable:!!R.withdrawable,friends:lst.results.map(f=>({name:String(f.name||"Friend").split(" ")[0],at:f.created_at,status:f.status,bonus:f.bonus}))})}
 if(a==="admin"&&b==="referrals"&&M==="GET"){owner();const r=await env.DB.prepare("SELECT r.*,a.name rname,a.email remail,x.name fname,x.email femail FROM referrals r LEFT JOIN users a ON a.id=r.referrer_id LEFT JOIN users x ON x.id=r.referee_id ORDER BY r.id DESC LIMIT 300").all();
  const t=await env.DB.prepare("SELECT count(*) n, COALESCE(sum(bonus),0) b, COALESCE(sum(status='blocked'),0) bl FROM referrals").first();
  return J({settings:REFCFG(s),total:t.n,paid:t.b,blocked:t.bl,referrals:r.results.map(x=>({id:x.id,referrer:{id:x.referrer_id,name:x.rname,email:x.remail},friend:{id:x.referee_id,name:x.fname,email:x.femail},status:x.status,bonus:x.bonus,reason:x.reason,at:x.created_at}))})}
 if(a==="admin"&&b==="referral-settings"&&M==="POST"){owner();const x=await body();const s2=JSON.parse(await cfg(env,"settings")||"{}");s2.referral={on:!!x.on,bonus:Math.min(10000,Math.max(0,int(x.bonus,0))),withdrawable:!!x.withdrawable};await setCfg(env,"settings",JSON.stringify(s2));await audit(env,u.id,"referral.settings","",s2.referral);return J({ok:true,settings:s2.referral})}
 /* v16.3: moderation agent */
 if(a==="mod"&&b==="mine"&&M==="GET"){need();const r=await env.DB.prepare("SELECT id,label,found,status,due_at,fix,created_at FROM mod_flags WHERE user_id=? AND status IN ('open','suspended') AND (target!='chat' OR status='suspended') ORDER BY id DESC LIMIT 20").bind(u.id).all();return J({warnings:r.results,suspended:!!u.suspended,now:now()})}
 if(a==="mod"&&b==="ocr"&&M==="POST"){need();const x=await body();const k=str(x.key,200).replace(/^\/f\//,"");const row=await env.DB.prepare("SELECT * FROM mod_ocr WHERE key=?").bind(k).first();if(!row)nf();if(row.user_id!==u.id&&!isStaff(u))deny();
  if(row.text==null||isStaff(u)){await env.DB.prepare("UPDATE mod_ocr SET text=? WHERE key=?").bind(str(x.text,4000),k).run();if(row.user_id!==u.id)bg(env,modScanUser(env,row.user_id))}return J({ok:true})}
 if(a==="admin"&&b==="mod"&&!c&&M==="GET"){owner();const f=url.searchParams.get("s")||"active";
  const W={active:"f.status IN ('open','suspended')",chat:"f.target='chat'",closed:"f.status IN ('resolved','ok','removed','unsuspended')",all:"1=1"}[f]||"1=1";
  const [r,cn,un]=await env.DB.batch([env.DB.prepare(`SELECT f.*,x.name uname,x.email uemail,x.suspended usus FROM mod_flags f LEFT JOIN users x ON x.id=f.user_id WHERE ${W} ORDER BY f.id DESC LIMIT 200`),
   env.DB.prepare("SELECT COALESCE(sum(status='open'),0) open, COALESCE(sum(status='suspended'),0) sus, COALESCE(sum(target='chat'),0) chat, count(*) n FROM mod_flags"),
   env.DB.prepare("SELECT key,kind FROM mod_ocr WHERE text IS NULL AND created_at<? ORDER BY created_at DESC LIMIT 8").bind(now()-45000)]);
  return J({settings:MODCFG(s),counts:cn.results[0],unscanned:un.results,flags:r.results.map(x=>({id:x.id,user:{id:x.user_id,name:x.uname,email:x.uemail,suspended:!!x.usus},target:x.target,field:x.field,label:x.label,found:x.found,excerpt:x.excerpt,contact:!!x.contact,status:x.status,due_at:x.due_at,created_at:x.created_at,note:x.note,img:/^(avatar|banner|shot):/.test(x.field)?"/f/"+x.field.replace(/^(avatar|banner|shot):/,""):null}))})}
 if(a==="admin"&&b==="mod"&&c&&M==="POST"){owner();const f=await env.DB.prepare("SELECT * FROM mod_flags WHERE id=?").bind(int(c)).first();if(!f)nf();const x=await body();const act=x.action;const t=now();
  if(act==="ok"){await env.DB.prepare("UPDATE mod_flags SET status='ok',resolved_by=?,updated_at=?,note='Approved by admin (no problem)' WHERE id=?").bind(u.id,t,f.id).run();await modApplyHide(env,f.user_id);if(f.status==="open")await notifyNow(env,f.user_id,"✓ Warning cleared","DigiFlix reviewed "+f.label+" — no action needed.",f.fix||"#/dashboard")}
  else if(act==="remove"){const i=f.field.indexOf(":");const k=i<0?f.field:f.field.slice(0,i),id=i<0?"":f.field.slice(i+1);
   if(k==="bio")await env.DB.prepare("UPDATE users SET bio=NULL WHERE id=?").bind(f.user_id).run();
   else if(k==="name")await env.DB.prepare("UPDATE users SET name=? WHERE id=?").bind("DigiFlix user",f.user_id).run();
   else if(k==="avatar")await env.DB.prepare("UPDATE users SET avatar=NULL WHERE id=?").bind(f.user_id).run();
   else if(k==="banner")await env.DB.prepare("UPDATE users SET banner=NULL WHERE id=?").bind(f.user_id).run();
   else if(k==="ldesc")await env.DB.prepare("UPDATE listings SET description='',updated_at=? WHERE id=?").bind(t,int(id)).run();
   else if(k==="ltitle"||k==="channel")await env.DB.prepare("UPDATE listings SET status='inactive',updated_at=? WHERE id=? AND status IN ('active','pending','unverified')").bind(t,int(id)).run();
   else if(k==="shot"){const l=await env.DB.prepare("SELECT id,screenshots FROM listings WHERE id=?").bind(int(f.target_id)).first();if(l)await env.DB.prepare("UPDATE listings SET screenshots=? WHERE id=?").bind(JSON.stringify(JSON.parse(l.screenshots||"[]").filter(z=>String(z).replace(/^\/f\//,"")!==id)),l.id).run()}
   await env.DB.prepare("UPDATE mod_flags SET status='removed',resolved_by=?,updated_at=?,note=? WHERE id=?").bind(u.id,t,k==="ltitle"||k==="channel"?"Listing paused by admin":"Removed by admin",f.id).run();await modApplyHide(env,f.user_id);
   await notifyNow(env,f.user_id,"Removed by DigiFlix",(k==="ltitle"||k==="channel"?"Listing "+lid(int(id))+" was paused":"We removed "+f.label)+" because it had "+String(f.found||"").toLowerCase()+". Keep contact and payments inside DigiFlix.",f.fix||"#/dashboard")}
  else if(act==="suspend"){await env.DB.prepare("UPDATE mod_flags SET status='suspended',resolved_by=?,updated_at=?,note='Suspended by admin' WHERE id=?").bind(u.id,t,f.id).run();const tu=await env.DB.prepare("SELECT suspended,role FROM users WHERE id=?").bind(f.user_id).first();if(tu&&!tu.suspended&&!isStaff(tu))await modSuspend(env,f.user_id,"of "+String(f.found||"").toLowerCase()+" in "+f.label+".");await modApplyHide(env,f.user_id)}
  else if(act==="unsuspend"){await susPinRestore(env,f.user_id);await env.DB.prepare("UPDATE users SET suspended=0,suspend_reason=NULL,suspended_at=NULL,cv_sus_at=NULL WHERE id=?").bind(f.user_id).run();await cvClear(env,f.user_id,"unsuspended");await env.DB.prepare("UPDATE mod_flags SET status='unsuspended',resolved_by=?,updated_at=?,note='Unsuspended by admin' WHERE user_id=? AND status='suspended'").bind(u.id,t,f.user_id).run();
   await modScanUser(env,f.user_id);await notifyNow(env,f.user_id,"Account restored ✓","DigiFlix reviewed your account and lifted the suspension. Please keep every contact and payment inside DigiFlix.","#/dashboard");await audit(env,u.id,"user.unsuspend",f.user_id,{flag:f.id})}
  else if(act==="rescan"){await modScanUser(env,f.user_id)}
  else bad("Unknown action");return J({ok:true})}
 if(a==="admin"&&b==="mod-settings"&&M==="GET"){owner();return J({settings:MODCFG(s)})}/* v16.33 */
 if(a==="admin"&&b==="mod-settings"&&M==="POST"){owner();const x=await body();const s2=JSON.parse(await cfg(env,"settings")||"{}");/* v16.33: read-merge-write — a field that is not sent keeps its saved value */const P0=MODCFG(s2);const has=k=>x[k]!==undefined&&x[k]!==null;
  s2.moderation=Object.assign({},s2.moderation||{},{on:has("on")?!!x.on:!!P0.on,auto_suspend:has("auto_suspend")?!!x.auto_suspend:!!P0.auto_suspend,hours:Math.min(168,Math.max(1,int(has("hours")?x.hours:P0.hours,24))),check_channels:has("check_channels")?!!x.check_channels:!!P0.check_channels,chat_limit:Math.min(20,Math.max(1,int(has("chat_limit")?x.chat_limit:P0.chat_limit,3))),one_strike:has("one_strike")?!!x.one_strike:P0.one_strike!==false,strike_min:Math.min(1440,Math.max(0,int(has("strike_min")?x.strike_min:P0.strike_min,1))),strike_rev:1635});/* v16.35: default 1, 0 = instant */
  await setCfg(env,"settings",JSON.stringify(s2));await audit(env,u.id,"mod.settings","",s2.moderation);return J({ok:true,settings:s2.moderation})}
 /* v16.1 core: profile bio, notification prefs, per-notification read, account deletion, login-email change request */
 if(a==="me"&&!b&&M==="PATCH"){need();const x=await body();
  if(x.name!=null){const n=str(x.name,60);if(n.length<2)bad("Please enter your name");await env.DB.prepare("UPDATE users SET name=? WHERE id=?").bind(n,u.id).run()}
  if(x.bio!=null)await env.DB.prepare("UPDATE users SET bio=? WHERE id=?").bind(str(x.bio,300),u.id).run();
  if(x.avatar!==undefined){const av=x.avatar?String(x.avatar):null;if(av&&!/^\/f\/pub\/av\/[\w.-]+$/.test(av))bad("Bad photo");await env.DB.prepare("UPDATE users SET avatar=? WHERE id=?").bind(av,u.id).run()}
  if(x.nset&&typeof x.nset==="object"){const o={};Object.assign(o,nsOf(u));for(const k of Object.keys(nsOf(null)))if(k in x.nset)o[k]=!!x.nset[k];await env.DB.prepare("UPDATE users SET nset=? WHERE id=?").bind(JSON.stringify(o),u.id).run()}
  if(["both","fastest","safest"].includes(x.deal_pref)){await env.DB.prepare("UPDATE users SET deal_pref=? WHERE id=?").bind(x.deal_pref,u.id).run();
   /* v16.4: seller-level setting — always applies to all of the seller's listings */
   await env.DB.prepare(`UPDATE listings SET deal_pref=?,updated_at=? WHERE seller_id=? AND platform<>'Facebook' AND status IN ('unverified','pending','active','inactive') AND id NOT IN (SELECT listing_id FROM deals WHERE ${ACTIVE_DEAL})`).bind(x.deal_pref,now(),u.id).run()}
  const nu=await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(u.id).first();return J({ok:true,me:meOut(nu)})}
 if(a==="notifications"&&b&&c==="read"&&M==="POST"){need();await env.DB.prepare("UPDATE notifications SET read=1 WHERE user_id=? AND id=?").bind(u.id,int(b)).run();return J({ok:true})}
 if(a==="me"&&b==="email-change"&&M==="POST"){need();const x=await body();const e=str(x.email,120).toLowerCase();if(!/^[^@\s]+@gmail\.com$/.test(e))bad("Please enter a valid Gmail address");await rate(env,"emch:"+u.id,3,864e5);
  await notifyStaff(env,"Login Gmail change request",`${u.name} (${u.email}) wants to sign in with ${e} instead.`,"#/admin/users");await audit(env,u.id,"email_change_request",u.id,e);return J({ok:true})}
 if(a==="me"&&b==="delete"&&M==="POST"){need();const x=await body();if(String(x.confirm||"").trim().toUpperCase()!=="DELETE")bad('Type DELETE to confirm');
  const open=await env.DB.prepare(`SELECT count(*) n FROM deals WHERE (buyer_id=?1 OR seller_id=?1) AND ${ACTIVE_DEAL}`).bind(u.id).first();if(open.n)bad("You have a deal in progress — finish or cancel it before deleting your account");
  const bl=await balances(env,u.id);if((bl.deposit||0)+(bl.earnings||0)>0)bad("Your wallet still has money — withdraw it first, or contact Support");
  if(u.role==="owner")bad("The owner account can't be deleted here");
  await env.DB.prepare("UPDATE listings SET status='deleted',updated_at=? WHERE seller_id=? AND status<>'sold'").bind(now(),u.id).run();
  await env.DB.prepare("DELETE FROM payout_methods WHERE user_id=?").bind(u.id).run();await env.DB.prepare("DELETE FROM notifications WHERE user_id=?").bind(u.id).run();
  await env.DB.prepare("DELETE FROM saved WHERE user_id=?").bind(u.id).run().catch(()=>{});
  /* v16.7: soft delete — the row stays (deals, payments, audit keep pointing at it); the original email + name stay for the admin only */
  await env.DB.prepare("UPDATE users SET del_email=email,del_name=name,deleted_at=?,name='Deleted user',email=?,avatar=NULL,bio=NULL,google_sub=NULL,banned=1 WHERE id=?").bind(now(),"deleted+"+u.id+"@deleted.digiflix",u.id).run();
  await env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(u.id).run();await audit(env,u.id,"account_deleted",u.id,"");
  return J({ok:true},200,{"set-cookie":"dfx_s=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax"})}
 /* ===EXT:core=== */
 /* v16.1 money: payout methods accept PayPal, more coins, UPI number, edit in place */
 if(a==="payout-methods"&&!b&&M==="POST"){needActive();const x=await body();const t=["upi","bank","crypto","binance","paypal","qr"].includes(x.type)?x.type:bad("Choose a method");const D=x.details||{};const d={};
  if(t==="upi"){d.upi=str(D.upi,60).replace(/\s/g,"");d.name=str(D.name,80);d.mobile=str(D.mobile,15).replace(/\D/g,"").replace(/^91(?=\d{10}$)/,"");if(!(/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(d.upi)||/^\d{10}$/.test(d.upi)))bad("Enter a valid UPI ID (e.g. name@okaxis)");if(D.mobile!==undefined){if(d.name.length<2)bad("Enter your name");if(!/^[6-9]\d{9}$/.test(d.mobile))bad("Enter a valid 10-digit mobile number")}}
  if(t==="bank"){d.holder=str(D.holder,80);d.account=str(D.account,30).replace(/\s/g,"");d.ifsc=str(D.ifsc,15).toUpperCase();d.bank=str(D.bank,60);if(d.holder.length<3)bad("Enter the account holder name");if(!/^\d{9,18}$/.test(d.account))bad("Account number must be 9–18 digits");if(!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(d.ifsc))bad("Enter a valid 11-character IFSC (e.g. SBIN0001234)")}
  if(t==="crypto"){d.coin=["USDT","BTC","ETH","USDC"].includes(D.coin)?D.coin:"USDT";d.network=str(D.network,30);d.address=str(D.address,120).trim();d.name=str(D.name,80);if(d.address.length<20)bad("Enter a valid "+d.coin+" wallet address")}
  if(t==="binance"){d.pay_id=str(D.pay_id,40).replace(/\s/g,"");d.email=str(D.email,120);d.name=str(D.name,80);if(!/^\d{6,12}$/.test(d.pay_id))bad("Enter your Binance Pay ID (numbers only)");if(d.name.length<2)bad("Enter the account holder name")}
  if(t==="paypal"){d.email=str(D.email,120).trim();d.name=str(D.name,80);if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email))bad("Enter your PayPal email")}
  if(t==="qr"){d.qr=str(D.qr,200);if(!d.qr.startsWith("qr/"+u.id+"/"))bad("Upload your UPI QR image");d.label=str(D.label,60)}
  if(x.id){const ex=await env.DB.prepare("SELECT id FROM payout_methods WHERE id=? AND user_id=?").bind(int(x.id),u.id).first();if(!ex)nf("Method not found");await env.DB.prepare("UPDATE payout_methods SET type=?,details=? WHERE id=? AND user_id=?").bind(t,JSON.stringify(d),int(x.id),u.id).run();return J({ok:true,id:int(x.id)})}
  const n=await env.DB.prepare("SELECT count(*) n FROM payout_methods WHERE user_id=?").bind(u.id).first();if(n.n>=10)bad("Up to 10 methods");
  const r=await env.DB.prepare("INSERT INTO payout_methods(user_id,type,details,created_at) VALUES(?,?,?,?)").bind(u.id,t,JSON.stringify(d),now()).run();return J({ok:true,id:r.meta.last_row_id})}
 /* v16.1 money: Reseller Badge coupons (owner creates codes; buyers apply them on the badge checkout) */
 if(a==="coupons"){owner();
  if(M==="GET"){const r=await env.DB.prepare("SELECT * FROM coupons ORDER BY created_at DESC").all();return J({coupons:r.results})}
  if(M==="POST"&&!b){const x=await body();const code=str(x.code,24).toUpperCase().replace(/[^A-Z0-9_-]/g,"");if(code.length<3)bad("Enter a coupon code (3+ letters/numbers)");const pct=int(x.pct);if(!(pct>=1&&pct<=100))bad("Discount must be 1–100%");
   const purpose=x.purpose==="pin"?"pin":"badge";/* v16.18: Pin listing coupons live in the same table (purpose = pin) */
   await env.DB.prepare("INSERT INTO coupons(code,pct,purpose,active,uses,max_uses,created_at) VALUES(?,?,?,1,0,?,?) ON CONFLICT(code) DO UPDATE SET pct=excluded.pct,purpose=excluded.purpose,active=1,max_uses=excluded.max_uses").bind(code,pct,purpose,int(x.max_uses)||0,now()).run();return J({ok:true,code,pct,purpose})}
  if(M==="DELETE"&&b){await env.DB.prepare("DELETE FROM coupons WHERE code=?").bind(String(b).toUpperCase()).run();return J({ok:true})}}
 if(a==="badge"&&(b==="coupon"||b==="pay"||b==="buy-wallet")&&M==="POST"){needActive();const x=await body();const base=int(s.badge.price);let price=base,cp=null;
  const code=str(x.coupon||x.code||"",24).toUpperCase().trim();
  if(code){await rate(env,"cpn:"+u.id,20,3600000);cp=await env.DB.prepare("SELECT * FROM coupons WHERE code=? AND active=1 AND purpose='badge'").bind(code).first();if(!cp||(cp.max_uses>0&&cp.uses>=cp.max_uses))bad("Invalid coupon code");price=Math.max(0,Math.round(base*(100-cp.pct)/100))}
  if(b==="coupon"){if(!cp)bad("Enter a coupon code");return J({ok:true,code:cp.code,pct:cp.pct,price,base})}
  if(b==="buy-wallet"){await spend(env,u.id,price,"badge","badge","Reseller Badge "+s.badge.days+" days"+(cp?" · coupon "+cp.code:""));const until=await activateBadge(env,u.id,s);if(cp)await env.DB.prepare("UPDATE coupons SET uses=uses+1 WHERE code=?").bind(cp.code).run();return J({ok:true,reseller_until:until,price})}
  /* badge/pay: direct payment (UPI QR / bank / crypto / PayPal / Binance) → pending → owner approves in Admin → Payments */
  await rate(env,"pay:"+u.id,12,3600000);const method=["upi","crypto","binance","bank","paypal","intl","card"].includes(x.method)?x.method:bad("Choose a payment method");if((method==="intl"||method==="card")&&!s.payment[method])s.payment[method]=DEFAULT_SETTINGS.payment[method];if(method==="card"&&!(s.payment.card&&/^https:\/\//.test(s.payment.card.link||"")))bad("Card payments are not available right now");
  if(!s.payment[method]||(!s.payment[method].on&&method!=="upi"))bad("This payment method is not available right now");
  const utr=str(x.utr,100).replace(/\s/g,"");if(method==="upi"&&(!/^\d{12}$/.test(utr)||utrJunk(utr)))bad("Sahi 12-digit UTR daalein — UPI app ke payment details mein milega");if(method!=="upi"&&utr.length<6)bad("Enter the transaction ID / reference");
  const dup=await env.DB.prepare("SELECT id FROM payments WHERE utr=? AND status!='rejected'").bind(utr).first();if(dup)bad("This UTR / reference was already submitted");
  const r=await env.DB.prepare("INSERT INTO payments(user_id,purpose,ref_id,method,coin,amount,utr,proof,status,created_at) VALUES(?,'badge',NULL,?,?,?,?,NULL,'pending',?)").bind(u.id,method,str(x.coin,20)||null,price,utr,now()).run();
  if(cp)await env.DB.prepare("UPDATE coupons SET uses=uses+1 WHERE code=?").bind(cp.code).run();
  await notifyStaff(env,"Payment to check","₹"+fmtN(price)+" · Reseller Badge"+(cp?" (coupon "+cp.code+" −"+cp.pct+"%)":"")+" · "+method.toUpperCase()+" · ref "+utr,"#/admin/payments");oaPay(env,u,price,"badge",method,utr,cp?"Coupon: "+cp.code:"");/* v16.34 */
  return J({ok:true,id:r.meta.last_row_id,price})}
 /* ===EXT:money=== */
 /* v16.6 (Arbaaz, OmniFluxs My Listings): 📌 Pin = paid (top of Home for N hours), 🚀 Boost = free once per N hours, ✅ Sold */
 if(a==="listings"&&b&&["pin","boost","sold"].includes(c)&&M==="POST"){needActive();const l=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(b)).first();if(!l)nf();if(l.seller_id!==u.id)deny();const P=PROMO(s);
  const busy=await env.DB.prepare(`SELECT id FROM deals WHERE listing_id=? AND ${ACTIVE_DEAL}`).bind(l.id).first();if(busy)bad("This channel has an active deal — wait until it completes or is cancelled");
  if(c==="sold"){if(l.status==="sold")return J({ok:true});if(!["active","inactive","pending","unverified"].includes(l.status))bad("This listing can't be marked sold");await env.DB.prepare("UPDATE listings SET status='sold',sold_at=?,pinned_until=0,updated_at=? WHERE id=?").bind(now(),now(),l.id).run();await audit(env,u.id,"listing.sold",l.id);return J({ok:true})}
  if(l.status!=="active")bad(c==="pin"?"Only live listings can be pinned":"Only live listings can be boosted");
  if(c==="boost"){const wait=Number(l.boost_at||0)+P.boost_cooldown_hours*3600000-now();if(wait>0){const tm=Math.ceil(wait/60000);bad("Next free boost in "+Math.floor(tm/60)+"h "+(tm%60)+"m")}
   await env.DB.prepare("UPDATE listings SET boost_at=? WHERE id=?").bind(now(),l.id).run();await audit(env,u.id,"listing.boost",l.id);const l2=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(l.id).first();return J({ok:true,listing:listingOut(l2,null,u),next_at:now()+P.boost_cooldown_hours*3600000})}
  const x=await body();
  /* v16.18 (Arbaaz, OmniFluxs-style Pin sheet): choose a plan (1 Week … 1 Month) + optional Pin coupon; pay from Wallet or UPI QR (+ Crypto / PayPal only when switched on in Admin → Settings). Old app versions without a plan keep the single "Pin hours" price. */
  let price=P.pin_price,ms=P.pin_hours*3600000,label=P.pin_hours+"h",plan=null;
  if(x.plan!=null){plan=P.pin_plans[int(x.plan,-1)];if(!plan)bad("Choose a pin duration");price=plan.price;ms=plan.days*DAY;label=plan.label}
  const base=price;let cp=null;const code=str(x.coupon||"",24).toUpperCase().trim();
  if(code){await rate(env,"cpn:"+u.id,20,3600000);cp=await env.DB.prepare("SELECT * FROM coupons WHERE code=? AND active=1 AND purpose='pin'").bind(code).first();if(!cp||(cp.max_uses>0&&cp.uses>=cp.max_uses))bad("Invalid coupon code");price=Math.max(0,Math.round(base*(100-cp.pct)/100))}
  if(x.check)return J({ok:true,price,base,label,code:cp?cp.code:null,pct:cp?cp.pct:0});
  const note="Pin "+lid(l.id)+" · "+label+(cp?" · coupon "+cp.code:"");
  if(x.method==="wallet"){if(price>0)await spend(env,u.id,price,"pin","pin:"+l.id,note);const until=await applyPin(env,l.id,s,"Wallet",ms,plan?label:"");if(cp)await env.DB.prepare("UPDATE coupons SET uses=uses+1 WHERE code=?").bind(cp.code).run();
   bg(env,notifyStaff(env,"FYI: listing pinned 📌",l.title+" ("+lid(l.id)+") · "+label+" · ₹"+fmtN(price)+" from wallet"+(cp?" (coupon "+cp.code+")":""),"#/admin/listings",["owner"]));return J({ok:true,pinned_until:until,price})}
  const method=["upi","crypto","paypal"].includes(x.method)?x.method:bad("Choose Wallet or UPI");
  if(method!=="upi"&&!(s.payment[method]&&s.payment[method].on))bad("This payment method is not available right now");
  if(method==="upi"&&s.payment.upi&&s.payment.upi.on===false)bad("UPI payments are paused right now");
  await rate(env,"pay:"+u.id,12,3600000);
  const utr=str(x.utr,100).replace(/\s/g,"");if(method==="upi"&&(!/^\d{12}$/.test(utr)||utrJunk(utr)))bad("Sahi 12-digit UTR daalein — UPI app ke payment details mein milega");if(method!=="upi"&&utr.length<6)bad("Enter the transaction ID / reference");
  const dup=await env.DB.prepare("SELECT id FROM payments WHERE utr=? AND status!='rejected'").bind(utr).first();if(dup)bad("This UTR / reference was already submitted");
  const meta=JSON.stringify({label,days:plan?plan.days:0,hours:plan?0:P.pin_hours,coupon:cp?cp.code:null,base});
  const r=await env.DB.prepare("INSERT INTO payments(user_id,purpose,ref_id,method,coin,amount,utr,proof,status,created_at,meta) VALUES(?,'pin',?,?,?,?,?,NULL,'pending',?,?)").bind(u.id,l.id,method,str(x.coin,20)||null,price,utr,now(),meta).run();
  if(cp)await env.DB.prepare("UPDATE coupons SET uses=uses+1 WHERE code=?").bind(cp.code).run();
  await notifyStaff(env,"Payment to check","₹"+fmtN(price)+" · 📌 Pin "+lid(l.id)+" ("+l.title+") · "+label+(cp?" (coupon "+cp.code+" −"+cp.pct+"%)":"")+" · "+method.toUpperCase()+" · ref "+utr,"#/admin/payments");oaPay(env,u,price,"pin",method,utr,"Listing: "+lid(l.id)+" · "+l.title+(label?" · "+label:""));/* v16.34 */await audit(env,u.id,"listing.pin_request",l.id,{utr,label});
  return J({ok:true,pending:true,id:r.meta.last_row_id,price})}
 /* v16.1 sell helper (v_sell) — KYC gate, Facebook manual ownership check, refresh, pin request, KYC details */
 /* v16.6 (Arbaaz): KYC is no longer needed to list — listings go live at once; KYC and the ownership code only add trust badges */
 if(a==="listings"&&b&&c==="verify"&&M==="POST"){needActive();const l=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(b)).first();req.__vl=l;
  if(url.searchParams.get("auto")==="1"&&l&&l.seller_id===u.id){if(l.ownership_verified)return J({ok:true,listing:listingOut(l,null,u)});if(l.platform!=="YouTube"&&l.platform!=="Telegram")return J({ok:false,code:"manual_only"})}
  if(l&&l.seller_id===u.id&&!l.ownership_verified&&l.platform!=="YouTube"&&l.platform!=="Telegram"){await rate(env,"verify:"+u.id,30,3600000);
   if(!l.verify_attempts)await notifyStaff(env,"Check page ownership",l.title+" ("+lid(l.id)+") · "+l.platform+" · code "+l.verify_code+" — it is in the review queue: check the code is in the page bio before you approve it","#/admin/listings");
   await env.DB.prepare("UPDATE listings SET verify_attempts=verify_attempts+1,status=CASE WHEN status='pending' THEN '"+(sellerKycOk(s,u)?"active":"kyc_hold")+"' ELSE status END,updated_at=? WHERE id=?").bind(now(),l.id).run();
   return J({ok:false,manual:true,error:"Our team checks "+l.platform+" ownership by hand. Keep "+l.verify_code+" in your page's Bio / Intro until your listing is approved."})}}
 if(a==="my"&&b==="refresh"&&M==="POST"){needActive();await rate(env,"refresh:"+u.id,6,3600000);
  const r=await env.DB.prepare("SELECT * FROM listings WHERE seller_id=? AND platform IN ('YouTube','Telegram') AND status NOT IN ('deleted','sold')").bind(u.id).all();let n=0,f=0;
  for(const l of r.results){try{const ch=await fetchChannel(env,l.url);if(ch.subs>=0)await env.DB.prepare("UPDATE listings SET subs=?,videos=?,views=?,logo=COALESCE(NULLIF(?,''),logo),fetched_at=? WHERE id=?").bind(ch.subs,ch.videos||0,ch.views||0,ch.logo||"",now(),l.id).run();n++}catch(e){f++}}
  return J({ok:true,updated:n,failed:f,at:now()})}
 if(a==="my"&&b==="fetched"&&M==="GET"){need();const r=await env.DB.prepare("SELECT max(fetched_at) t FROM listings WHERE seller_id=? AND status!='deleted'").bind(u.id).first();return J({at:r&&r.t||0})}
 if(a==="listings"&&b&&c==="feature-request"&&M==="POST"){needActive();const l=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(b)).first();if(!l)nf();if(l.seller_id!==u.id)deny();
  if(l.status!=="active")bad("Only live listings can be pinned");await rate(env,"featreq:"+u.id,10,86400000);const x=await body();const plan=str(x.plan,30)||"1 Week",pay=str(x.pay,30)||"Wallet";
  await notifyStaff(env,"Pin request 📌",l.title+" ("+lid(l.id)+") · "+plan+" · pays by "+pay+" · "+u.name+" ("+u.email+")","#/admin/listings");
  await audit(env,u.id,"listing.feature_request",l.id,{plan,pay});await notify(env,u.id,"Pin request sent 📌","DigiFlix will confirm "+plan+" pinning for "+l.title+" and how to pay ("+pay+"). Nothing has been charged.","#/mylistings");return J({ok:true})}
 if(a==="kyc"&&!b&&M==="GET"){need();let k=await env.DB.prepare("SELECT * FROM kyc WHERE user_id=?").bind(u.id).first();
  /* v16.11: a 4-digit code the seller says out loud in the KYC video (new code after a rejection) */
  if(!["approved","pending"].includes(u.kyc_status)&&!(k&&k.video_code)){const vc=String(1000+Math.floor(Math.random()*9000));await env.DB.prepare("INSERT INTO kyc(user_id,video_code) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET video_code=COALESCE(kyc.video_code,excluded.video_code)").bind(u.id,vc).run();k=await env.DB.prepare("SELECT * FROM kyc WHERE user_id=?").bind(u.id).first()}
  return J({kyc:k?{country:k.country,email_verified:k.email_verified,doc_type:k.doc_type,f:!!k.id_front,bk:!!k.id_back,v:!!k.video,front_url:k.id_front?"/f/"+k.id_front:null,back_url:k.id_back?"/f/"+k.id_back:null,video_url:k.video?"/f/"+k.video:null,legal_name:k.legal_name||"",doc_number:k.doc_number||"",address:k.address||"",father_name:k.father_name||"",dob:k.dob||"",status:k.status,reason:k.reason,submitted_at:k.submitted_at,video_code:k.video_code||""}:{status:"none"},email:u.email,kyc_required:kycReq(s),kyc_exempt:kycExempt(u)})}
 if(a==="kyc"&&b==="step"&&M==="POST"){needActive();const x=await body();if(u.kyc_status==="approved")bad("You are already verified");if(u.kyc_status==="pending")bad("Your KYC is already under review");
  await env.DB.prepare("INSERT INTO kyc(user_id) VALUES(?) ON CONFLICT(user_id) DO NOTHING").bind(u.id).run();
  if(x.country){const cn=str(x.country,60);if(!KYC_DOCS[cn])bad("KYC is available for India, Pakistan, USA, Nepal and Bangladesh");await env.DB.prepare("UPDATE kyc SET country=? WHERE user_id=?").bind(cn,u.id).run();
   /* v16.3: documents depend on the country — a document from another country's list is cleared */
   const k0=await env.DB.prepare("SELECT doc_type FROM kyc WHERE user_id=?").bind(u.id).first();if(k0&&k0.doc_type&&!kycDocsFor(cn).includes(k0.doc_type))await env.DB.prepare("UPDATE kyc SET doc_type=NULL,id_front=NULL,id_back=NULL,doc_number=NULL WHERE user_id=?").bind(u.id).run()}
  if(x.doc_type){const k=await env.DB.prepare("SELECT doc_type,country FROM kyc WHERE user_id=?").bind(u.id).first();const dtp=str(x.doc_type,40);
   if(!k||!k.country)bad("Choose your country first");if(!kycDocsFor(k.country).includes(dtp))bad("For "+k.country+" please choose "+kycDocsFor(k.country).join(" or "));
   if(k&&k.doc_type&&k.doc_type!==dtp)await env.DB.prepare("UPDATE kyc SET doc_type=?,id_front=NULL,id_back=NULL,doc_number=NULL WHERE user_id=?").bind(dtp,u.id).run();else await env.DB.prepare("UPDATE kyc SET doc_type=? WHERE user_id=?").bind(dtp,u.id).run()}
  if(x.doc_number!=null){const kk=await env.DB.prepare("SELECT doc_type FROM kyc WHERE user_id=?").bind(u.id).first();if(kk&&/^pan/i.test(kk.doc_type||"")){x.doc_number=String(x.doc_number).toUpperCase().replace(/\s/g,"");if(!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(x.doc_number))bad("Enter a valid PAN number, e.g. ABCDE1234F")}}
  if(x.father_name!=null||x.dob!=null){const dob=x.dob!=null?str(x.dob,10):null;if(dob&&!/^\d{4}-\d{2}-\d{2}$/.test(dob))bad("Enter your date of birth");await env.DB.prepare("UPDATE kyc SET father_name=COALESCE(?,father_name),dob=COALESCE(?,dob) WHERE user_id=?").bind(x.father_name!=null?str(x.father_name,100):null,dob,u.id).run()}
  if(x.legal_name!=null||x.doc_number!=null||x.address!=null)await env.DB.prepare("UPDATE kyc SET legal_name=COALESCE(?,legal_name),doc_number=COALESCE(?,doc_number),address=COALESCE(?,address) WHERE user_id=?").bind(x.legal_name!=null?str(x.legal_name,100):null,x.doc_number!=null?str(x.doc_number,40):null,x.address!=null?str(x.address,300):null,u.id).run();
  if(x.email_confirm){/* the Google account email is already verified by Google at sign-in */await env.DB.prepare("UPDATE kyc SET email_verified=1 WHERE user_id=?").bind(u.id).run()}
  return J({ok:true})}
 if(a==="kyc"&&b==="submit"&&M==="POST"){needActive();const k=await env.DB.prepare("SELECT * FROM kyc WHERE user_id=?").bind(u.id).first();
  if(k&&k.id_front){if(!str(k.legal_name))bad("Enter your legal name as printed on your document");if(!str(k.doc_number))bad("Enter your document number");if(k.doc_type&&kycNeedsBack(k.doc_type)&&!k.id_back)bad("Upload the back side of your "+k.doc_type);if(/^pan/i.test(k.doc_type||"")){if(!str(k.father_name))bad("Enter your father's name as printed on your PAN card");if(!str(k.dob))bad("Enter your date of birth as printed on your PAN card")}}
  if(k&&k.country&&k.doc_type&&!kycDocsFor(k.country).includes(k.doc_type))bad("Choose your document again — for "+k.country+" use "+kycDocsFor(k.country).join(" or "))}
 if(a==="admin"&&b==="kyc"&&!c&&M==="GET"){owner();const r=await env.DB.prepare("SELECT k.*,u.name,u.email,u.avatar FROM kyc k JOIN users u ON u.id=k.user_id WHERE k.status IN ('pending','approved','rejected') ORDER BY (k.status='pending') DESC, k.submitted_at DESC LIMIT 200").all();
  return J({kyc:r.results.map(k=>({user_id:k.user_id,name:k.name,email:k.email,avatar:k.avatar,country:k.country,doc_type:k.doc_type,legal_name:k.legal_name||"",doc_number:k.doc_number||"",address:k.address||"",father_name:k.father_name||"",dob:k.dob||"",email_verified:!!k.email_verified,status:k.status,reason:k.reason,submitted_at:k.submitted_at,id_front:k.id_front?"/f/"+k.id_front:null,id_back:k.id_back?"/f/"+k.id_back:null,video:k.video?"/f/"+k.video:null,video_code:k.video_code||"",reviewed_at:k.reviewed_at||null}))})}
 /* ===EXT:sell=== */
 /* --- trade: saved listings, listing reports, deal transfer email --- */
 if(a==="saved"&&!b&&M==="GET"){need();const r=await env.DB.prepare(`SELECT l.*,u.name sname,u.avatar savatar,u.kyc_status skyc,u.reseller_until sres,u.suspended ssus,(SELECT count(*) FROM deals d WHERE d.listing_id=l.id AND d.${ACTIVE_DEAL}) in_deal FROM saved sv JOIN listings l ON l.id=sv.listing_id JOIN users u ON u.id=l.seller_id WHERE sv.user_id=? AND l.status IN ('active','sold') AND (COALESCE(u.suspended,0)=0 OR l.seller_id=sv.user_id) ORDER BY sv.created_at DESC LIMIT 200`).bind(u.id).all();
  const ids=(await env.DB.prepare("SELECT listing_id FROM saved WHERE user_id=?").bind(u.id).all()).results.map(x=>x.listing_id);
  return J({ids,lids:ids.map(lid),listings:r.results.map(l=>listingOut(l,{id:l.seller_id,name:l.sname,avatar:l.savatar,kyc:l.skyc==="approved",reseller:Number(l.sres||0)>now(),suspended:!!l.ssus},null))})}
 if(a==="saved"&&!b&&M==="POST"){needActive();await rate(env,"save:"+u.id,120,3600000);const x=await body();/* v16.47: sample listings never start a chat or a deal */if(/^DEMO\d/i.test(String(x.listing_id||""))||Number(x.listing_id)<0)bad(DEMO_MSG,{code:"demo_listing"});const l=await env.DB.prepare("SELECT id,status,seller_id FROM listings WHERE id=?").bind(unlid(x.listing_id)).first();if(!l||!["active","sold"].includes(l.status))nf("Listing not found");if(l.seller_id!==u.id&&await sellerSuspended(env,l.seller_id))nf("This listing is not available");
  await env.DB.prepare("INSERT OR IGNORE INTO saved(user_id,listing_id,created_at) VALUES(?,?,?)").bind(u.id,l.id,now()).run();return J({ok:true,saved:true})}
 if(a==="saved"&&b&&M==="DELETE"){need();await env.DB.prepare("DELETE FROM saved WHERE user_id=? AND listing_id=?").bind(u.id,unlid(b)).run();return J({ok:true,saved:false})}
 if(a==="listings"&&b&&c==="report"&&M==="POST"){needActive();await rate(env,"report:"+u.id,10,3600000);const l=await env.DB.prepare("SELECT id,title FROM listings WHERE id=?").bind(unlid(b)).first();if(!l)nf("Listing not found");const x=await body();const why=str(x.reason,500);if(why.length<5)bad("Tell us what is wrong with this listing");
  await notifyStaff(env,"Listing reported",lid(l.id)+" · "+l.title+" — "+why+" (by "+u.name+")","#/listing/"+lid(l.id),["owner","agent"]);await audit(env,u.id,"listing.report",l.id,{why});return J({ok:true})}
 if(a==="deals"&&b&&c==="transfer_email"){need();const d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(int(b)).first();if(!d)nf("Deal not found");
  if(M==="POST"){if(u.id!==d.buyer_id)deny();if(["completed","cancelled"].includes(d.phase))bad("This deal is closed");const x=await body();const e=str(x.email,120).toLowerCase();if(!/^[a-z0-9](?:[a-z0-9.+_-]{0,62})@gmail\.com$/.test(e))bad("Enter a valid Gmail, e.g. yourname@gmail.com");
   await env.DB.prepare("UPDATE deals SET transfer_email=?,updated_at=? WHERE id=?").bind(e,now(),d.id).run();return J({ok:true,email:e})}
  if(u.id!==d.buyer_id&&u.id!==d.agent_id&&!isOwner(u)&&!(u.id===d.seller_id&&d.type==="fastest"&&d.phase==="transfer"&&!d.xfer))return J({email:null,hidden:true});return J({email:d.transfer_email||null})}
 if(a==="deals"&&b&&c==="review"){need();const d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(int(b)).first();if(!d)nf("Deal not found");
  if(M==="POST"){if(u.id!==d.buyer_id)deny("Only the buyer can review");if(d.phase!=="completed")bad("You can review after the deal is completed");const x=await body();const st=Math.max(1,Math.min(5,int(x.stars,5)));const tx=str(x.text,400);
   await env.DB.prepare("INSERT INTO reviews(deal_id,buyer_id,seller_id,stars,text,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(deal_id) DO UPDATE SET stars=excluded.stars,text=excluded.text,updated_at=excluded.updated_at").bind(d.id,u.id,d.seller_id,st,tx,now(),now()).run();
   if(d.seller_id)await notify(env,d.seller_id,"New review "+"★".repeat(st),dealNo(d.id)+(tx?": "+tx.slice(0,80):""),"#/seller/"+d.seller_id);return J({ok:true})}
  if(![d.buyer_id,d.seller_id,d.agent_id].includes(u.id)&&!isOwner(u))deny();const r=await env.DB.prepare("SELECT stars,text,created_at FROM reviews WHERE deal_id=?").bind(d.id).first();return J({review:r||null})}
 if(a==="sellers"&&b&&c==="reviews"&&M==="GET"){const r=await env.DB.prepare("SELECT r.stars,r.text,r.created_at,u.name FROM reviews r LEFT JOIN users u ON u.id=r.buyer_id WHERE r.seller_id=? ORDER BY r.created_at DESC LIMIT 50").bind(b).all();/* v16.47: rating includes "Seller cancelled" marks (1★ each) */const ag=await sellerRating(env,b);const mk=(await env.DB.prepare("SELECT id,deal_id,stars,created_at FROM seller_marks WHERE seller_id=? AND waived_at IS NULL ORDER BY created_at DESC LIMIT 20").bind(b).all().catch(()=>({results:[]}))).results;const ow=u&&isOwner(u);
  return J({count:ag.count,avg:ag.avg,late_cancels:ag.late_cancels,marks:mk.map(m=>({...(ow?{id:m.id}:{}),stars:m.stars,deal_no:dealNo(m.deal_id),at:m.created_at})),reviews:r.results.map(x=>{const p=String(x.name||"Buyer").trim().split(/\s+/);return {name:p[0]+(p[1]?" "+p[1][0]+".":""),stars:x.stars,text:x.text,at:x.created_at}})})}
 /* v16.47: owner waives a "Seller cancelled" mark (e.g. the buyer caused the cancel) — the 1★ leaves the rating */
 /* v16.48: owner removes a "Buyer late-cancelled" mark */
 if(a==="admin"&&b==="buyer-marks"&&c&&M==="POST"){owner();const r=await env.DB.prepare("UPDATE buyer_marks SET waived_at=?,waived_by=? WHERE id=? AND waived_at IS NULL").bind(now(),u.id,int(c)).run();if(!r.meta.changes)nf("Mark not found");await audit(env,u.id,"buyer.mark_waive",int(c));return J({ok:true})}
 if(a==="admin"&&b==="seller-marks"&&c&&M==="POST"){owner();const r=await env.DB.prepare("UPDATE seller_marks SET waived_at=?,waived_by=? WHERE id=? AND waived_at IS NULL").bind(now(),u.id,int(c)).run();if(!r.meta.changes)nf("Mark not found");await audit(env,u.id,"seller.mark_waive",int(c));return J({ok:true})}
 if(a==="deals"&&b&&c==="freeze"&&M==="POST"){owner();const d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(int(b)).first();if(!d)nf("Deal not found");if(["completed","cancelled"].includes(d.phase))bad("This deal is closed");
  const cv=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();await env.DB.prepare("UPDATE deals SET dispute=?,updated_at=? WHERE id=?").bind("DigiFlix: deal frozen for review",now(),d.id).run();
  if(cv)await sysMsg(env,cv.id,"🧊 DigiFlix froze this deal for review. No payment step moves until the team decides.");for(const z of [d.buyer_id,d.seller_id])await notify(env,z,"Deal frozen",dealNo(d.id)+": DigiFlix is reviewing this deal.","#/deal/"+d.id);await audit(env,u.id,"deal.freeze",d.id);return J({ok:true})}
 /* v16.4 sell flow (OmniFluxs style) — helper a73bac41. WhatsApp number is admin-only: stored in listings.whatsapp, returned ONLY to the listing's seller and staff, never scanned by the moderation agent (modItems reads title/description only). */
 if(!listingOut.__sf){const _lo=listingOut;listingOut=function(l,seller,viewer){const o=_lo(l,seller,viewer);if(!l||!o)return o;o.adsense_change=l.adsense_change||null;o.negotiable=l.negotiable==null?null:!!l.negotiable;if(viewer&&(viewer.id===l.seller_id||isStaff(viewer)))o.whatsapp=l.whatsapp||null;return o};listingOut.__sf=1}
 const SF_MON=["monetized","half","not","demonetized","adsense_disabled"];
 const sfWa=v=>{const r=String(v||"").trim();const n=r.replace(/\D/g,"");if(n.length<10||n.length>15)bad("Enter your WhatsApp number with country code, e.g. +91 98765 43210");return "+"+n};
 const sfAd=(v,pf)=>pf!=="YouTube"?null:(v==="on"||v==="off"?v:null);
 if(a==="listings"&&!b&&M==="POST"){needActive();await rate(env,"create:"+u.id,20,3600000);const x=await body();
  const cat=s.categories.find(k=>k.k===x.platform);if(!cat||!cat.on)bad("This category is not open yet");
  const price=int(x.price);if(price<MINLP(s))bad(MINLPMSG(s));if(price>1e9)bad("Price too high");
  const wa=sfWa(x.whatsapp);
  let ch;
  if(cat.auto){try{ch=await fetchChannel(env,x.url)}catch(e){
    /* the channel could not be fetched automatically: the seller typed name + subscribers by hand; ownership is still checked against the real channel at Verify */
    const t=str(x.title,100),n=int(x.subs);if(!(x.manual&&t&&n>0&&detectPlatform(x.url)===x.platform))throw e;
    ch={platform:x.platform,channel_id:str(x.url,200).toLowerCase().replace(/^https?:\/\/(www\.|m\.)?/,"").replace(/\/+$/,""),url:str(x.url,300),title:t,logo:"",subs:n,videos:0,views:0,country:"",started_at:"",handle:""}}
   if(ch.platform!==x.platform)bad("That link is not a "+x.platform+" channel");if(ch.subs===-1)bad("Make the subscriber count public first")}
  else{ch={platform:x.platform,channel_id:str(x.url,200).toLowerCase()||null,url:str(x.url,300),title:str(x.title,100),logo:"",subs:int(x.subs),videos:0,views:0,country:"",started_at:"",handle:""};if(!ch.title)bad("Enter the page / account name");if(x.platform==="Facebook"&&!/facebook\.com|fb\.com|fb\.me/i.test(ch.url))bad("Paste your Facebook Page link")}
  const me=minError(s,ch.platform,ch.subs);if(me)bad(me,{code:"min_subs"});
  if(ch.channel_id){const dup=await env.DB.prepare("SELECT id,seller_id FROM listings WHERE platform=? AND channel_id=? AND status IN ('unverified','pending','active')").bind(ch.platform,ch.channel_id).first();if(dup)bad(dup.seller_id===u.id?"You already listed this channel ("+lid(dup.id)+")":"This channel is already listed on DigiFlix")}
  /* v16.4: deal type comes from the seller's Profile → Deal Preferences (no choice in the sell wizard) */let dp=["both","fastest","safest"].includes(u.deal_pref)?u.deal_pref:"both";if(ch.platform!=="YouTube")dp="safest";
  const mon=SF_MON.includes(x.monetization)?x.monetization:"not";
  const l=await env.DB.prepare(`INSERT INTO listings(seller_id,platform,url,channel_id,handle,title,logo,subs,videos,views,country,started_at,category,price,revenue,monetization,strike_copyright,strike_community,strike_warning,deal_pref,description,verify_code,status,fetched_at,created_at,updated_at,whatsapp,adsense_change,negotiable) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'unverified',?,?,?,?,?,?) RETURNING *`)
   .bind(u.id,ch.platform,ch.url,ch.channel_id,ch.handle||"",ch.title,ch.logo||"",ch.subs,ch.videos||0,ch.views||0,ch.country||"",ch.started_at||"",s.niches.includes(x.category)?x.category:"Other",price,Math.max(0,int(x.revenue)),mon,x.strike_copyright?1:0,x.strike_community?1:0,x.strike_warning?1:0,dp,str(x.description,2000),makeCode(),now(),now(),now(),wa,sfAd(x.adsense_change,ch.platform),x.negotiable==null?null:(x.negotiable?1:0)).first();
  await audit(env,u.id,"listing.create",l.id);/* v16.6: a draft until the seller taps Submit & Go Live */return J({listing:listingOut(l,null,u)})}
 /* v16.6 (Arbaaz): Submit & Go Live — a finished listing is live on Home at once (no admin review, no KYC needed); admin only watches */
  if(a==="listings"&&b&&c==="publish"&&M==="POST"){needActive();const l=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(b)).first();if(!l)nf();if(l.seller_id!==u.id)deny();
   if(l.status==="active")return J({ok:true,listing:listingOut(l,null,u)});
   /* v16.11: only KYC-approved sellers can go live (drafts stay saved) */{const ge=kycGateErr(s,u);if(ge)bad(ge,{code:"kyc_required",kyc:u.kyc_status||"none"})}
   /* v16.14: going live needs channel ownership verified (code in the bio / description) and the minimum subscribers — KYC is asked only at withdrawal */
   /* v16.46: Facebook (and other hand-checked platforms) — say plainly that the team approves it, instead of "tap Verify" */if(!l.ownership_verified&&!kycExempt(u)&&l.platform!=="YouTube"&&l.platform!=="Telegram")bad("Our team checks "+l.platform+" ownership by hand — keep "+(l.verify_code||"your code")+" in your page's Bio / Intro. Your listing goes live as soon as they approve it (you'll get a notification).",{code:"manual_review"});
   if(!l.ownership_verified&&!kycExempt(u))bad("Verify your channel first — put your code "+(l.verify_code||"")+" in the channel bio / description and tap Verify. Your listing is saved as a draft.",{code:"verify_required"});
   {const ms=int(s.min_subs&&s.min_subs[l.platform],0);if(ms&&int(l.subs)<ms&&!kycExempt(u))bad("Minimum "+fmtN(ms)+" "+(l.platform==="YouTube"?"subscribers":"followers")+" needed to list on DigiFlix. Your listing is saved as a draft.",{code:"min_subs"})}
   if(!["unverified","pending","kyc_hold"].includes(l.status))bad(l.status==="rejected"?"This listing was removed by DigiFlix — contact support":l.status==="inactive"?"This listing is paused — tap Activate":"This listing can't go live");
   if(!(int(l.price)>=MINLP(s)))bad(int(l.price)>=1?MINLPMSG(s):"Add a price first");
   if(l.channel_id){const dup=await env.DB.prepare("SELECT id FROM listings WHERE platform=? AND channel_id=? AND id!=? AND status='active'").bind(l.platform,l.channel_id,l.id).first();if(dup)bad("This channel is already live on DigiFlix ("+lid(dup.id)+")")}
   await env.DB.prepare("UPDATE listings SET status='active',reject_reason=NULL,auto_approved=1,approved_by=COALESCE(approved_by,'auto'),created_at=?,updated_at=? WHERE id=?").bind(now(),now(),l.id).run();
   await audit(env,u.id,"listing.publish",l.id);await notify(env,u.id,"Listing Live! 🎉",l.title+" is now live on the marketplace.","#/listing/"+lid(l.id));
   bg(env,notifyStaff(env,"FYI: new listing live",l.title+" ("+lid(l.id)+") · "+l.platform+" · ₹"+fmtN(l.price)+(l.ownership_verified?" · ✓ verified":" · not verified")+" · went live automatically","#/admin/listings",["owner","agent"]));ownerAlert(env,"listing","📢 Nayi listing LIVE: "+l.title+" ("+lid(l.id)+")\n"+l.platform+" · ₹"+fmtN(l.price)+" · "+fmtN(l.subs||0)+" "+(l.platform==="YouTube"?"subs":"followers")+(l.ownership_verified?" · ✓ verified":" · not verified")+"\nSeller: "+oaWho(u)+"\n"+SEO_ORIGIN+"/#/listing/"+lid(l.id));/* v16.34 */
   const l2=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(l.id).first();return J({ok:true,listing:listingOut(l2,null,u)})}
 if(a==="listings"&&b&&!c&&M==="PATCH"){const x=await body();
  if(x.whatsapp!=null||x.adsense_change!==undefined||x.negotiable!==undefined||(x.monetization&&SF_MON.includes(x.monetization))){needActive();const l=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(b)).first();if(!l)nf();if(l.seller_id!==u.id&&!isStaff(u))deny();if(l.status==="sold")bad("A sold listing can't be edited");
   const set=[],v=[];const F=(col,val)=>{set.push(col+"=?");v.push(val)};
   if(x.whatsapp!=null)F("whatsapp",sfWa(x.whatsapp));if(x.adsense_change!==undefined)F("adsense_change",sfAd(x.adsense_change,l.platform));if(x.negotiable!==undefined)F("negotiable",x.negotiable==null?null:(x.negotiable?1:0));
   if(x.monetization&&SF_MON.includes(x.monetization))F("monetization",x.monetization);
   F("updated_at",now());v.push(l.id);await env.DB.prepare(`UPDATE listings SET ${set.join(",")} WHERE id=?`).bind(...v).run();
   const rest=Object.keys(x).filter(k=>!["whatsapp","adsense_change","negotiable","monetization"].includes(k));
   if(!rest.length){await audit(env,u.id,"listing.edit",l.id,{fields:Object.keys(x)});const l2=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(l.id).first();return J({ok:true,listing:listingOut(l2,null,u)})}}}
 if(a==="listings"&&b&&c==="verify"&&M==="POST"){needActive();const l=req.__vl!==undefined?req.__vl:await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(b)).first();if(!l)nf();if(l.seller_id!==u.id)deny();
  if(!l.ownership_verified&&(l.platform==="YouTube"||l.platform==="Telegram")){
   /* v16.6: the verify step checks by itself every few seconds (?auto=1) — its own, higher limit; only a tap counts as an attempt */const AUTO=url.searchParams.get("auto")==="1";
   if(AUTO)await rate(env,"vauto:"+u.id,900,3600000);else await Promise.all([rate(env,"verify:"+u.id,60,3600000),env.DB.prepare("UPDATE listings SET verify_attempts=verify_attempts+1 WHERE id=?").bind(l.id).run()]);
   const pfn=l.platform;let ch=null;try{ch=await fetchChannel(env,l.url)}catch(e){ch=null}
    const code=String(l.verify_code||"").toUpperCase();let found=!!ch&&codeFound(ch.about,code);
    /* v16.6: if the YouTube Data API copy doesn't show it (yet), read the channel's About page directly */
    if(!found&&pfn==="YouTube"){const cid=(ch&&ch.channel_id)||l.channel_id||"";const hd=(ch&&ch.handle)||l.handle||"";const pg=await ytPageText(cid,hd).catch(()=>"");if(codeFound(pg,code))found=true}
    if(!ch&&!found)return J({ok:false,code:"fetch_failed",error:"We couldn't open your "+pfn+" channel right now. Check the link is public and try again in a minute."});
    if(!found){if(ch)await env.DB.prepare("UPDATE listings SET subs=CASE WHEN ?>=0 THEN ? ELSE subs END,videos=?,views=?,logo=COALESCE(NULLIF(?,''),logo),fetched_at=? WHERE id=?").bind(ch.subs,ch.subs,ch.videos||0,ch.views||0,ch.logo||"",now(),l.id).run();
     return J({ok:false,code:"not_found",error:"Code not found — paste the code in your channel's About/Description, Save, wait 1–2 min, then retry."})}
    ch=ch||{};
    if(ch.channel_id&&ch.channel_id!==l.channel_id){const dup=await env.DB.prepare("SELECT id FROM listings WHERE platform=? AND channel_id=? AND id!=? AND status IN ('unverified','pending','active')").bind(l.platform,ch.channel_id,l.id).first();if(dup)return J({ok:false,error:"This channel is already listed on DigiFlix ("+lid(dup.id)+")."})}
    const seller=await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(u.id).first();const auto=isReseller(seller);
    /* v16.6 (Arbaaz): every listing is live at once; the code only adds the green ✓ Verified tick */
    const st=l.status==="pending"?"active":l.status;/* a draft stays a draft until Submit & Go Live */const A1=st==="active"&&l.status!=="active"?1:0;
    await env.DB.prepare("UPDATE listings SET ownership_verified=1,verified_at=?,status=?,auto_approved=CASE WHEN ? THEN 1 ELSE auto_approved END,approved_by=CASE WHEN ? THEN 'auto' ELSE approved_by END,subs=CASE WHEN ?>=0 THEN ? ELSE subs END,videos=CASE WHEN ?>0 THEN ? ELSE videos END,views=CASE WHEN ?>0 THEN ? ELSE views END,channel_id=COALESCE(NULLIF(?,''),channel_id),title=COALESCE(NULLIF(?,''),title),logo=COALESCE(NULLIF(?,''),logo),country=COALESCE(NULLIF(?,''),country),handle=COALESCE(NULLIF(?,''),handle),started_at=COALESCE(NULLIF(?,''),started_at),fetched_at=?,updated_at=? WHERE id=?")
     .bind(now(),st,A1,A1,ch.subs==null?-1:ch.subs,ch.subs==null?-1:ch.subs,ch.videos||0,ch.videos||0,ch.views||0,ch.views||0,ch.channel_id||"",ch.title||"",ch.logo||"",ch.country||"",ch.handle||"",ch.started_at||"",now(),now(),l.id).run();
   await audit(env,u.id,"listing.verified",l.id,{auto,live:st==="active"});
   await notify(env,u.id,"Channel verified ✅",l.title+" now shows the green ✓ Verified tick. You can remove the code from your channel now.","#/listing/"+lid(l.id));
   const l2=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(l.id).first();return J({ok:true,listing:listingOut(l2,null,u)})}}
 /* v16.4 profile (helper a73bac41): private mobile number — users.mobile, returned only to the user (me / boot) and in owner/staff admin user lists (meOut is used only for those); never in sellers/listings/chat; not in moderation scans (modItems reads name/bio only) */
 if(!meOut.__sf){const _mo=meOut;meOut=function(x,s2){const o=_mo(x,s2);if(o&&x)o.mobile=x.mobile||null;return o};meOut.__sf=1}
 if(a==="me"&&b==="mobile"&&M==="POST"){needActive();const x=await body();const raw=str(x.mobile,32);let v=null;
  if(raw){const n=raw.replace(/\D/g,"");if(!/^\+/.test(raw)||n.length<8||n.length>15)bad("Enter your mobile number with country code, e.g. +91 98765 43210");v="+"+n}
  await env.DB.prepare("UPDATE users SET mobile=? WHERE id=?").bind(v,u.id).run();await audit(env,u.id,"me.mobile",null,{set:!!v});return J({ok:true,mobile:v})}
 /* public profile extras: country (from KYC, approved sellers only), online status — no contact details */
 if(a==="sellers"&&b&&c==="extra"&&M==="GET"){const [ru,rk]=await env.DB.batch([env.DB.prepare("SELECT id,last_seen,kyc_status,banned,role FROM users WHERE id=?").bind(b),env.DB.prepare("SELECT country FROM kyc WHERE user_id=?").bind(b)]);const x=ru.results[0];if(!x||x.banned)nf("Seller not found");
  const k=rk.results[0];const ls=(x.role==="owner"||x.role==="agent")?0:Number(x.last_seen||0);/* v16.25: owner/staff never online / last seen */return J({country:x.kyc_status==="approved"&&k&&k.country?k.country:null,online:ls>0&&now()-ls<10*60000,last_seen:ls?Math.floor(ls/60000)*60000:null})}
 /* ===EXT:sell164=== */
 /* ===EXT:v164 escrow transfer=== */
 if(a==="admin"&&b==="escrow"){staff();if(M==="POST"){owner();const x=await body();const e=str(x.email,120).trim().toLowerCase();if(e&&!/^[a-z0-9](?:[a-z0-9.+_-]{0,62})@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(e))bad("Enter a valid email, e.g. ytdigiflix@gmail.com");
   if(x.email!==undefined){await setCfg(env,"escrow_email",e);await audit(env,u.id,"escrow.email",null,{set:!!e})}
   if(x.methods!==undefined||x.verified_discount!==undefined||x.cancel_refund_hours!==undefined||x.yt_direct!==undefined||x.auto_confirm_hours!==undefined){const s2=JSON.parse(await cfg(env,"settings")||"{}");const cur=publicSettings(await settings(env)).deal;const ALLM=["upi","bank","wallet","crypto","binance"];
    const ms=x.methods!==undefined?[...new Set((Array.isArray(x.methods)?x.methods:[]).map(String))].filter(k=>ALLM.includes(k)):cur.methods;if(!ms.length)bad("Keep at least one payment method");
    const vd=x.verified_discount!==undefined?Math.max(0,Math.min(3,Math.round(Number(x.verified_discount)*100)/100||0)):cur.verified_discount;const crh=x.cancel_refund_hours!==undefined?Math.max(0,Math.min(168,Math.round(Number(x.cancel_refund_hours))||0)):cur.cancel_refund_hours;s2.deal={methods:ms,verified_discount:vd,cancel_refund_hours:crh,yt_direct:x.yt_direct!==undefined?!!x.yt_direct:cur.yt_direct,auto_confirm_hours:x.auto_confirm_hours!==undefined?Math.max(1,Math.min(720,Math.round(Number(x.auto_confirm_hours))||48)):cur.auto_confirm_hours};await setCfg(env,"settings",JSON.stringify(s2));if(typeof CFGC!=="undefined")CFGC.delete("settings");await audit(env,u.id,"deal.settings",null,s2.deal)}
   return J({ok:true,email:x.email!==undefined?e:await escEmail(env),deal:publicSettings(await settings(env)).deal})}
  return J({email:await escEmail(env),default:ESC_DEFAULT,can_edit:isOwner(u),deal:publicSettings(await settings(env)).deal})}
 if(a==="admin"&&b==="transfers"&&M==="GET"){staff();const f=url.searchParams.get("s")||"open";const em=await escEmail(env);
  const wh=f==="done"?"d.xfer=1 AND d.phase IN ('completed','cancelled')":f==="all"?"d.xfer=1":"d.xfer=1 AND d.phase NOT IN ('completed','cancelled')";
  const r=await env.DB.prepare(`SELECT d.*,l.title ltitle,l.platform lplat,l.handle lhandle,s.name sname,b.name bname,ag.name agname FROM deals d LEFT JOIN listings l ON l.id=d.listing_id LEFT JOIN users s ON s.id=d.seller_id LEFT JOIN users b ON b.id=d.buyer_id LEFT JOIN users ag ON ag.id=d.agent_id WHERE ${wh} ORDER BY COALESCE(d.paid_at,d.created_at) DESC LIMIT 200`).all();
  const cnt=await env.DB.prepare("SELECT sum(CASE WHEN phase NOT IN ('completed','cancelled') THEN 1 ELSE 0 END) open, sum(CASE WHEN phase IN ('completed','cancelled') THEN 1 ELSE 0 END) done FROM deals WHERE xfer=1").first();
  const out=[];for(const d of r.results){await tickDeal(env,d);const x=xferOut(d,"staff",true,em);out.push({id:d.id,no:dealNo(d.id),type:d.type,phase:d.phase,phase_text:PHASE_TXT[d.phase]||d.phase,price:d.price,channel:d.ltitle,handle:d.lhandle,platform:d.lplat,lid:lid(d.listing_id),seller:d.sname,buyer:d.bname,agent:d.agname,buyer_gmail:d.transfer_email||null,fee:d.fee,fee_pct:d.fee_pct,held:d.type==="fastest"&&!d.direct&&d.paid_at&&!d.released?d.price+d.fee:0,released:!!d.released,xfer_paid_at:d.xfer_paid_at||null,paid_at:d.paid_at,buyer_paid_at:d.buyer_paid_at,seller_got_at:d.seller_got_at,transferred_at:d.transferred_at,completed_at:d.completed_at,cancelled_at:d.cancelled_at,dispute:d.dispute,x,can:isOwner(u)||d.agent_id===u.id})}
  return J({transfers:out,email:em,counts:{open:cnt&&cnt.open||0,done:cnt&&cnt.done||0},server_now:now()})}
 /* chat photos (deal + support chats): stored privately, shown only to people who can see the chat */
 if(a==="convs"&&b&&c==="image"&&M==="POST"){needActive();const cv=await env.DB.prepare("SELECT * FROM convs WHERE id=?").bind(int(b)).first();if(!(await canSeeConv(env,u,cv)))deny();
  const part=cv.buyer_id===u.id||cv.seller_id===u.id||isStaff(u)&&(cv.kind==="support"||cv.deal_id);if(!part)deny("Read-only");
  /* v16.19: a listing chat with a suspended user is closed (deal chats stay open for the escrow team) */if(!isStaff(u)&&cv.kind!=="support"&&!cv.deal_id&&await sellerSuspended(env,cv.buyer_id===u.id?cv.seller_id:cv.buyer_id))deny("This user is suspended — this chat is closed.");await rate(env,"cimg:"+u.id,40,3600000);
  const ct=(req.headers.get("content-type")||"").split(";")[0].trim();if(!/^image\/(jpeg|png|webp)$/.test(ct))bad("Please send a JPG, PNG or WebP image");const buf=await req.arrayBuffer();if(!buf.byteLength)bad("Empty file");if(buf.byteLength>6e6)bad("Image too large (max 6 MB)");
  const key="cimg/"+cv.id+"/"+rid(12)+"."+ct.split("/")[1].replace("jpeg","jpg");await env.FILES.put(key,buf,{httpMetadata:{contentType:ct}});
  const cap=str(url.searchParams.get("caption")||"",200);const purpose=url.searchParams.get("purpose")||"";
  /* v16.10: a caption with contact details → the photo + caption are held back like a text message (Security Alert card) */
  const isP=cv.buyer_id===u.id||cv.seller_id===u.id;const CF=cap&&(isP||!isStaff(u))?chatFind(cap):[];
  const r=CF.length?await env.DB.prepare("INSERT INTO messages(conv_id,sender_id,body,img,raw,flagged,viol,created_at) VALUES(?,?,?,?,?,1,?,?)").bind(cv.id,u.id,"📷 Photo",key,cap,chatRule(CF),now()).run()
   :await env.DB.prepare("INSERT INTO messages(conv_id,sender_id,body,img,created_at) VALUES(?,?,?,?,?)").bind(cv.id,u.id,cap||"📷 Photo",key,now()).run();
  await env.DB.prepare("UPDATE convs SET last_at=?,last_text=? WHERE id=?").bind(now(),CF.length?ALERT_LAST:"📷 Photo",cv.id).run();
  if(CF.length&&isP&&!isStaff(u))await cvStrike(env,u,cv,r.meta.last_row_id,CF);/* v16.33 */
  if(CF.length)bg(env,modChat(env,u,cv.id).catch(e=>console.log("modChat",e&&e.stack||e)));
  await env.DB.prepare("INSERT INTO conv_reads(conv_id,user_id,last_id) VALUES(?,?,?) ON CONFLICT(conv_id,user_id) DO UPDATE SET last_id=max(last_id,excluded.last_id)").bind(cv.id,u.id,r.meta.last_row_id).run();
  if(purpose==="ytproof"&&cv.deal_id){const d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(cv.deal_id).first();
   if(d&&d.direct===2&&d.phase==="direct"&&d.y_own_at&&!d.y_ready_at&&(d.agent_id===u.id||isOwner(u)||(isStaff(u)&&u.id!==d.buyer_id&&u.id!==d.seller_id))){const first=!d.y_proof_at;await env.DB.prepare("UPDATE deals SET y_proof=?,y_proof_at=?,updated_at=? WHERE id=?").bind(key,now(),now(),d.id).run();
    await sysMsg(env,cv.id,"🛡 Channel secured by DigiFlix Escrow — the seller was removed from the channel. YouTube Studio proof screenshot is posted above. Buyer: tap “Ready to pay” in the deal card.");
    if(first){await notify(env,d.buyer_id,"Channel secured — ready to pay?",dealNo(d.id)+": escrow holds the channel. Tap “Ready to pay” in the deal card.","#/deal/"+d.id);await notify(env,d.seller_id,"Channel secured by escrow",dealNo(d.id)+": the buyer will pay you next.","#/deal/"+d.id)}}}
  if(purpose==="payshot"&&cv.deal_id){const d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(cv.deal_id).first();if(d&&d.buyer_id===u.id&&(d.phase==="payment"||d.phase==="direct"))await env.DB.prepare("UPDATE deals SET pay_shot=?,updated_at=? WHERE id=?").bind(key,now(),d.id).run()}
  return J({ok:true,id:r.meta.last_row_id,flagged:CF.length>0,alert:CF.length>0})}
 if(a==="convs"&&b&&c==="img"&&P[3]&&M==="GET"){need();const cv=await env.DB.prepare("SELECT * FROM convs WHERE id=?").bind(int(b)).first();if(!(await canSeeConv(env,u,cv)))deny();const name=String(P[3]).replace(/[^a-z0-9.\-]/gi,"").replace(/^[.\-]+/,"");/* v16.41: ticket files are "tk-…" */
  const rg=name.startsWith("tk-")&&req.headers.get("range");/* v16.41: a ticket video plays with range requests */
  const o=await env.FILES.get("cimg/"+cv.id+"/"+name,rg?{range:req.headers}:undefined);if(!o)nf("Not found");const hd={"content-type":(o.httpMetadata&&o.httpMetadata.contentType)||"image/jpeg","cache-control":"private, max-age=86400","x-content-type-options":"nosniff","accept-ranges":"bytes"};
  if(rg&&o.range&&o.range.offset!=null){const off=o.range.offset,len=o.range.length!=null?o.range.length:o.size-off;hd["content-range"]="bytes "+off+"-"+(off+len-1)+"/"+o.size;hd["content-length"]=String(len);return new Response(o.body,{status:206,headers:hd})}
  return new Response(o.body,{headers:hd})}
 /* v16.41: a ticket's photo (JPG/PNG/WebP ≤ 6 MB) or short video (MP4/MOV/WebM ≤ 25 MB) — only into the person's own support chat */
 if(a==="convs"&&b&&c==="tkfile"&&M==="POST"){needActive();const cv=await env.DB.prepare("SELECT * FROM convs WHERE id=?").bind(int(b)).first();if(!cv||cv.kind!=="support"||cv.buyer_id!==u.id)deny();await rate(env,"tkf:"+u.id,20,3600000);
  const ct=(req.headers.get("content-type")||"").split(";")[0].trim();const vid=/^video\/(mp4|quicktime|webm)$/.test(ct);if(!vid&&!/^image\/(jpeg|png|webp)$/.test(ct))bad("Photo (JPG / PNG) ya video (MP4) hi bhejein");
  const buf=await req.arrayBuffer();if(!buf.byteLength)bad("Empty file");const mx=vid?25e6:6e6;if(buf.byteLength>mx)bad((vid?"Video":"Photo")+" bahut bada hai (max "+Math.round(mx/1e6)+" MB)");
  const key="cimg/"+cv.id+"/tk-"+rid(12).toLowerCase()+"."+ct.split("/")[1].replace("jpeg","jpg").replace("quicktime","mov");await env.FILES.put(key,buf,{httpMetadata:{contentType:ct}});return J({key,video:vid})}
 /* v16.4: deal ending — seller receipt (no buyer details), buyer invoice, rate the buyer, rate DigiFlix escrow */
 if(a==="deals"&&b&&c==="invoice"&&M==="GET"){need();const d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(int(b)).first();if(!d)nf("Deal not found");const who=url.searchParams.get("who")==="buyer"?"buyer":"seller";const st=isStaff(u)&&u.id!==d.buyer_id&&u.id!==d.seller_id;
  const l=await env.DB.prepare("SELECT title,platform,handle FROM listings WHERE id=?").bind(d.listing_id).first()||{};const FAST=d.type==="fastest"&&!d.direct;
  if(who==="seller"){if(u.id!==d.seller_id&&!st)deny();const done=FAST?(d.phase==="completed"||!!d.released):!!d.seller_got_at;if(!done)bad("The receipt is ready when your part of the deal is done");
   const su=await env.DB.prepare("SELECT name FROM users WHERE id=?").bind(d.seller_id).first();
   return J({who,no:"RCPT-"+(5000+d.id),deal_no:dealNo(d.id),date:FAST?(d.xfer_paid_at||d.completed_at):d.seller_got_at,channel:l.title,platform:l.platform,handle:l.handle,type:d.type,price:d.price,fee:d.fee,fee_pct:d.fee_pct,fee_paid_by:"buyer",deductions:0,net:d.price,paid_via:FAST?"Released by DigiFlix Escrow to your wallet":"Paid by the buyer directly to you",seller_name:su&&su.name})}
  if(u.id!==d.buyer_id&&!st)deny();if(d.phase!=="completed")bad("The invoice is ready when the deal is completed");
  const [su,bu,rv]=await Promise.all([env.DB.prepare("SELECT name FROM users WHERE id=?").bind(d.seller_id).first(),env.DB.prepare("SELECT name FROM users WHERE id=?").bind(d.buyer_id).first(),sellerRating(env,d.seller_id)/* v16.47: incl. "Seller cancelled" marks */]);
  return J({who,no:"INV-"+(5000+d.id),deal_no:dealNo(d.id),date:d.completed_at,channel:l.title,platform:l.platform,handle:l.handle,type:d.type,price:d.price,fee:d.fee,fee_pct:d.fee_pct,deductions:0,total:d.price+d.fee,paid_via:FAST?"Price + fee paid into DigiFlix Escrow":"Fee paid to DigiFlix · price paid to the seller directly",seller_name:su&&su.name,seller_rating:rv&&rv.count?{avg:rv.avg,count:rv.count}:null,buyer_name:bu&&bu.name})}
 if(a==="deals"&&b&&(c==="rate-buyer"||c==="rate-escrow")){need();const d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(int(b)).first();if(!d)nf("Deal not found");const tb=c==="rate-buyer"?"buyer_reviews":"escrow_reviews";
  if(M==="POST"){const x=await body();const sts=Math.max(1,Math.min(5,int(x.stars,5)));const tx=str(x.text||"",400).trim();
   if(c==="rate-buyer"){if(u.id!==d.seller_id)deny("Only the seller can rate the buyer");if(!(d.type==="fastest"?(d.phase==="completed"||d.released):(d.seller_got_at||d.phase==="completed")))bad("You can rate the buyer after your part of the deal is done")}
   else{if(u.id!==d.buyer_id)deny("Only the buyer can rate DigiFlix escrow");if(d.phase!=="completed")bad("You can rate after the deal is completed")}
   await env.DB.prepare(`INSERT INTO ${tb}(deal_id,seller_id,buyer_id,stars,text,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(deal_id) DO UPDATE SET stars=excluded.stars,text=excluded.text,updated_at=excluded.updated_at`).bind(d.id,d.seller_id,d.buyer_id,sts,tx,now(),now()).run();
   if(c==="rate-escrow")await notifyStaff(env,"New escrow rating "+"★".repeat(sts),dealNo(d.id)+(tx?": "+tx.slice(0,80):""),"#/admin/transfers?s=ratings",["owner"]);
   else await notify(env,d.buyer_id,"The seller rated you "+"★".repeat(sts),dealNo(d.id),"#/seller/"+d.buyer_id);return J({ok:true})}
  if(![d.buyer_id,d.seller_id,d.agent_id].includes(u.id)&&!isStaff(u))deny();const r=await env.DB.prepare(`SELECT stars,text,created_at FROM ${tb} WHERE deal_id=?`).bind(d.id).first();return J({review:r||null})}
 if(a==="users"&&b&&c==="buyer-rating"&&M==="GET"){const r=await env.DB.prepare("SELECT r.stars,r.text,r.created_at,u.name FROM buyer_reviews r LEFT JOIN users u ON u.id=r.seller_id WHERE r.buyer_id=? ORDER BY r.created_at DESC LIMIT 30").bind(b).all();const ag=await env.DB.prepare("SELECT count(*) n, avg(stars) a FROM buyer_reviews WHERE buyer_id=?").bind(b).first();
  return J({count:ag.n||0,avg:ag.n?Math.round(ag.a*10)/10:null,reviews:r.results.map(x=>{const p=String(x.name||"Seller").trim().split(/\s+/);return {name:p[0]+(p[1]?" "+p[1][0]+".":""),stars:x.stars,text:x.text,at:x.created_at}})})}
 if(a==="admin"&&b==="escrow-ratings"&&M==="GET"){owner();const r=await env.DB.prepare("SELECT e.*,b.name bname,l.title ltitle FROM escrow_reviews e LEFT JOIN users b ON b.id=e.buyer_id LEFT JOIN deals d ON d.id=e.deal_id LEFT JOIN listings l ON l.id=d.listing_id ORDER BY e.created_at DESC LIMIT 200").all();const ag=await env.DB.prepare("SELECT count(*) n, avg(stars) a FROM escrow_reviews").first();
  return J({count:ag.n||0,avg:ag.n?Math.round(ag.a*10)/10:null,ratings:r.results.map(x=>({deal_id:x.deal_id,no:dealNo(x.deal_id),stars:x.stars,text:x.text,buyer:x.bname,channel:x.ltitle,at:x.created_at}))})}
 /* the escrow ownership-transfer steps (only deals that use it; everything else falls through to the v16.x handler below) */
 if(a==="deals"&&b&&c==="act"&&M==="POST"){const x=await body();const act=String(x.action||"");
  /* v16.15: YouTube DIRECT PAYMENT flow — seller payment details → buyer pays the seller directly → seller confirms → seller adds the buyer as Manager
     → 7-day YouTube wait → seller makes the buyer Primary Owner → buyer confirms → completed. Every step is posted in the deal timeline (system messages). */
  if(/^dp_/.test(act)){needActive();let d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(int(b)).first();if(!d)nf("Deal not found");if(!d.direct)bad("This deal doesn't use direct payment");await tickDeal(env,d);
   const isB=u.id===d.buyer_id,isS=u.id===d.seller_id,isO=isOwner(u),isA=u.id===d.agent_id||isO;if(!isB&&!isS&&!isA)deny();
   const cv=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();const cid=cv&&cv.id;const W_=(cond,msg)=>{if(!cond)bad(msg||"That step isn't available now")};
   W_(d.phase==="direct",d.phase==="awaiting_payment"?"The escrow fee must be paid first":"This deal is closed");
   const fmtIST=t=>new Date(t).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})+" IST";const T7=7*DAY;
   const V2=d.direct===2,isE=u.id===d.agent_id||isO||(isStaff(u)&&!isB&&!isS);
   if(V2&&["dp_manager","dp_primary"].includes(act))bad("This step isn't part of this deal");if(!V2&&/^dp_(inv|acc|eprim|eown|ready|badd|bacc|btrans)$/.test(act))bad("This step isn't part of this deal");
   const yNo=(m)=>bad(m||"That step isn't available now");
   if(act==="dp_inv"){W_(isS||isO,"Only the seller can do this");W_(!d.y_acc_at,"Escrow already accepted the Manager invite");W_(!d.y_inv_at,"You already told escrow the invite was sent");
    await env.DB.prepare("UPDATE deals SET y_inv_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
    await sysMsg(env,cid,"📨 Seller sent the Manager invite to DigiFlix Escrow. Escrow: accept it in YouTube, then tap “Invite accepted” — the 7-day timer starts then.");
    if(d.agent_id)await notify(env,d.agent_id,"Accept the seller's Manager invite",dealNo(d.id)+": the seller invited the escrow Gmail as Manager.","#/deal/"+d.id);else await notifyStaff(env,"Accept the seller's Manager invite",dealNo(d.id),"#/deal/"+d.id,["owner","agent"])}
   else if(act==="dp_acc"){W_(isE,"Only DigiFlix Escrow can do this");W_(d.y_inv_at,"Wait until the seller sends the Manager invite");W_(!d.y_acc_at,"The Manager invite is already accepted");
    const t0=now(),hu=t0+T7;await env.DB.prepare("UPDATE deals SET y_acc_at=?,hold_until=?,y_t1_note=NULL,updated_at=? WHERE id=?").bind(t0,hu,now(),d.id).run();
    await sysMsg(env,cid,"✅ DigiFlix Escrow accepted the Manager invite on "+fmtIST(t0)+". 7-day timer started — YouTube allows the Primary Owner transfer on "+fmtIST(hu)+".");
    await notify(env,d.seller_id,"Escrow accepted your invite",dealNo(d.id)+": 7-day timer started. Primary Owner transfer allowed on "+fmtIST(hu)+".","#/deal/"+d.id);
    await notify(env,d.buyer_id,"Escrow is Manager now",dealNo(d.id)+": 7-day timer started ("+fmtIST(hu)+"). No payment yet.","#/deal/"+d.id)}
   else if(act==="dp_eprim"){W_(isS||isO,"Only the seller can do this");W_(d.y_acc_at,"Wait until escrow accepts the Manager invite");W_(!d.y_prim_at,"Already done");W_(now()>=d.hold_until,"YouTube allows this only after the 7-day timer ends");
    await env.DB.prepare("UPDATE deals SET y_prim_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
    await sysMsg(env,cid,"👑 Seller says DigiFlix Escrow is now the Primary Owner. Escrow: check in YouTube Studio, then tap “Primary ownership accepted”.");
    if(d.agent_id)await notify(env,d.agent_id,"Accept primary ownership",dealNo(d.id)+": the seller transferred Primary Ownership to escrow.","#/deal/"+d.id);else await notifyStaff(env,"Accept primary ownership",dealNo(d.id),"#/deal/"+d.id,["owner","agent"])}
   else if(act==="dp_eown"){W_(isE,"Only DigiFlix Escrow can do this");W_(d.y_prim_at,"Wait until the seller makes escrow the Primary Owner");W_(!d.y_own_at,"Already accepted");
    await env.DB.prepare("UPDATE deals SET y_own_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();await escHoldSet(env,d);/* v16.47 */
    await sysMsg(env,cid,"🛡 DigiFlix Escrow accepted primary ownership — the channel is now held by escrow. Escrow removes the seller from the channel and posts a YouTube Studio screenshot here as proof.");
    await notify(env,d.seller_id,"Escrow is Primary Owner",dealNo(d.id)+": escrow holds the channel now.","#/deal/"+d.id);await notify(env,d.buyer_id,"Channel held by escrow",dealNo(d.id)+": escrow now holds the channel. The proof screenshot comes next, then you pay the seller.","#/deal/"+d.id)}
   else if(act==="dp_ready"){W_(isB,"Only the buyer can do this");W_(d.y_proof_at,"Wait until escrow posts the proof screenshot");W_(!d.y_ready_at,"Already done");
    await env.DB.prepare("UPDATE deals SET y_ready_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
    await sysMsg(env,cid,"🙋 Buyer is ready to pay. Seller: enter your payment details (UPI ID, or bank account) in the deal card and tap “Send”.");
    await notify(env,d.seller_id,"Enter your payment details",dealNo(d.id)+": the buyer is ready to pay you ₹"+fmtN(d.price)+".","#/deal/"+d.id)}
   else if(act==="dp_badd"){W_(isE,"Only DigiFlix Escrow can do this");W_(d.seller_got_at,"Wait until the seller accepts the payment");W_(!d.y_badd_at,"Already done");const tm=await env.DB.prepare("SELECT transfer_email FROM deals WHERE id=?").bind(d.id).first();W_(tm&&tm.transfer_email,"The buyer hasn't added a Gmail yet");
    await env.DB.prepare("UPDATE deals SET y_badd_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
    await sysMsg(env,cid,"📩 DigiFlix Escrow invited the buyer as Manager. Buyer: accept the invite from your Gmail, then tap “Invite accepted” — your 7-day timer starts then.");
    await notify(env,d.buyer_id,"Accept the Manager invite",dealNo(d.id)+": check your Gmail and accept the YouTube Manager invite.","#/deal/"+d.id)}
   else if(act==="dp_bacc"){W_(isB||isE,"Only the buyer can do this");W_(d.y_badd_at,"Wait until escrow invites you as Manager");W_(!d.y_bacc_at,"Already accepted");
    const t0=now(),hu=t0+T7;await env.DB.prepare("UPDATE deals SET y_bacc_at=?,y_t2_until=?,y_t2_note=NULL,updated_at=? WHERE id=?").bind(t0,hu,now(),d.id).run();
    await sysMsg(env,cid,"✅ Buyer accepted the Manager invite on "+fmtIST(t0)+". Buyer's 7-day timer started — Primary Owner transfer on "+fmtIST(hu)+".");
    if(d.agent_id)await notify(env,d.agent_id,"Buyer accepted the invite",dealNo(d.id)+": buyer's 7-day timer ends "+fmtIST(hu)+".","#/deal/"+d.id)}
   else if(act==="dp_btrans"){W_(isE,"Only DigiFlix Escrow can do this");W_(d.y_bacc_at,"The buyer must accept the Manager invite first");W_(!d.transferred_at,"Already done");W_(now()>=d.y_t2_until,"YouTube allows this only after the buyer's 7-day timer ends");
    await env.DB.prepare("UPDATE deals SET transferred_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();const h=Number(publicSettings(await settings(env)).deal.auto_confirm_hours)||48;
    await sysMsg(env,cid,"👑 DigiFlix Escrow made the buyer the Primary Owner and left the channel. Buyer: check YouTube Studio → Settings → Permissions, then tap “I am Primary Owner”. (Completes automatically in "+h+" hours.)");
    await notify(env,d.buyer_id,"You are the Primary Owner",dealNo(d.id)+": confirm in the deal card — tap “I am Primary Owner”.","#/deal/"+d.id)}
   else if(act==="dp_details"){if(V2){W_(isS||isO,"Only the seller can do this");W_(d.y_ready_at,"Wait until escrow holds the channel and the buyer is ready to pay")}W_(isS||isO);W_(!d.buyer_paid_at||d.pay_nr_at,"Payment details can't be changed after the buyer sent the payment");W_(!d.seller_got_at,"The payment is already confirmed");
    const upi=str(x.upi||"",80).trim(),nm=str(x.name||"",80).trim(),ac=str(x.acct||"",30).replace(/\s/g,""),ifsc=str(x.ifsc||"",15).trim().toUpperCase();const det={};
    if(upi){if(!/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9.]{1,40}$/.test(upi))bad("Enter a valid UPI ID, e.g. name@okaxis");det.upi=upi}
    if(nm||ac||ifsc){if(nm.length<2)bad("Enter the account holder name");if(!/^\d{6,20}$/.test(ac))bad("Enter a valid account number");if(!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc))bad("Enter a valid IFSC code, e.g. SBIN0001234");Object.assign(det,{name:nm,acct:ac,ifsc})}
    if(!det.upi&&!det.acct)bad("Enter your UPI ID (or bank account details)");det.kind=det.upi?"upi":"bank";
    const again=!!d.pay_det;await env.DB.prepare("UPDATE deals SET pay_det=?,pay_det_at=?,updated_at=? WHERE id=?").bind(JSON.stringify(det),now(),now(),d.id).run();
    await sysMsg(env,cid,(again?"✏️ Seller updated the payment details.":"💳 Seller sent the payment details.")+" Buyer: they are in your deal card (Payment card) with Copy buttons. Pay ₹"+fmtN(d.price)+" directly to the seller, then tap “I have paid”.");
    await notify(env,d.buyer_id,"Seller's payment details",dealNo(d.id)+": pay ₹"+fmtN(d.price)+" to the seller, then tap “I have paid”.","#/deal/"+d.id)}
   else if(act==="dp_paid"){W_(isB,"Only the buyer can do this");W_(d.pay_det,"Wait for the seller's payment details");W_(!d.buyer_paid_at||d.pay_nr_at,"You already told the seller");W_(!d.seller_got_at);
    const ref=V2?"":str(x.ref||"",60).trim();if(ref&&ref.length<6)bad("The UTR / transaction ID looks too short");if(V2){W_(d.y_ready_at);const ps=await env.DB.prepare("SELECT pay_shot FROM deals WHERE id=?").bind(d.id).first();W_(ps&&ps.pay_shot,"Upload your payment screenshot first");d.pay_shot=ps.pay_shot}
    await env.DB.prepare("UPDATE deals SET buyer_paid_ref=?,buyer_paid_at=?,pay_nr_at=NULL,updated_at=? WHERE id=?").bind(ref||null,now(),now(),d.id).run();
    await sysMsg(env,cid,"💸 Buyer says the payment of ₹"+fmtN(d.price)+" was sent"+(ref?" (UTR "+ref+")":"")+(d.pay_shot?" · screenshot added":"")+". Seller: check your account, then tap “"+(V2?"Accept payment":"Payment received")+"” or “Not received”.");
    await notify(env,d.seller_id,"Buyer says payment sent",dealNo(d.id)+": check your account and confirm.","#/deal/"+d.id)}
   else if(act==="dp_not_received"){W_(isS||isO);W_(d.buyer_paid_at&&!d.pay_nr_at&&!d.seller_got_at);const why=str(x.reason||"",300).trim();
    await env.DB.prepare("UPDATE deals SET pay_nr_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
    await sysMsg(env,cid,"⚠️ Seller says the payment was NOT received"+(why?" — "+why:"")+". Buyer: check the payment"+(V2?" and upload the right screenshot":" / add the UTR or screenshot")+", then tap “I have paid” again — or tap “Raise dispute” and DigiFlix support will help.");
    await notify(env,d.buyer_id,"Seller didn't receive the payment",dealNo(d.id)+": check the payment and tell the seller again, or raise a dispute.","#/deal/"+d.id);
    await notifyStaff(env,"Direct payment not received",dealNo(d.id)+(why?": "+why:""),"#/deal/"+d.id,["owner","agent"])}
   else if(act==="dp_received"&&V2){W_(isS||isO,"Only the seller can do this");W_(d.buyer_paid_at&&!d.pay_nr_at&&!d.seller_got_at,"Wait until the buyer says the payment was sent");
    await env.DB.prepare("UPDATE deals SET seller_got_at=?,pay_nr_at=NULL,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
    await sysMsg(env,cid,"✅ Seller accepted the payment of ₹"+fmtN(d.price)+". The seller's part is done — congratulations, channel sold! DigiFlix Escrow now invites the buyer as Manager.");
    await notify(env,d.seller_id,"Congratulations! Channel sold",dealNo(d.id)+": your part is done. Your receipt is in the deal card.","#/deal/"+d.id);
    await notify(env,d.buyer_id,"Payment accepted",dealNo(d.id)+": the seller got your payment. DigiFlix Escrow will invite you as Manager next.","#/deal/"+d.id);
    if(d.agent_id)await notify(env,d.agent_id,"Invite the buyer as Manager",dealNo(d.id)+": the seller accepted the payment.","#/deal/"+d.id);else await notifyStaff(env,"Invite the buyer as Manager",dealNo(d.id),"#/deal/"+d.id,["owner","agent"])}
   else if(act==="dp_received"){W_(isS||isO);W_(d.buyer_paid_at&&!d.seller_got_at,"Wait until the buyer says the payment was sent");
    await env.DB.prepare("UPDATE deals SET seller_got_at=?,pay_nr_at=NULL,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
    await sysMsg(env,cid,"✅ Seller confirmed the payment was received. Seller: transfer ownership now — add the buyer's Gmail as Manager on the YouTube channel (YouTube Studio → Settings → Permissions → Invite), then tap “Buyer added as Manager”.");
    await notify(env,d.seller_id,"Add the buyer as Manager",dealNo(d.id)+": invite the buyer's Gmail as Manager of the channel.","#/deal/"+d.id);
    await notify(env,d.buyer_id,"Payment confirmed ✅",dealNo(d.id)+": the seller got your payment and will add you as Manager next.","#/deal/"+d.id)}
   else if(act==="dp_manager"){W_(isS||isO);W_(d.seller_got_at&&!d.dp_mgr_at,"Confirm the payment first");const tm=await env.DB.prepare("SELECT transfer_email FROM deals WHERE id=?").bind(d.id).first();W_(tm&&tm.transfer_email,"The buyer hasn't added a Gmail yet — ask them in this chat to add it in the deal card");
    const t0=now(),hu=t0+T7;await env.DB.prepare("UPDATE deals SET dp_mgr_at=?,hold_until=?,dp_t_note=NULL,updated_at=? WHERE id=?").bind(t0,hu,now(),d.id).run();
    await sysMsg(env,cid,"📩 Seller added the buyer as Manager on "+fmtIST(t0)+". Buyer: accept the invite from your Gmail. YouTube allows the Primary Owner transfer after 7 days — the timer ends "+fmtIST(hu)+".");
    await notify(env,d.buyer_id,"Accept the Manager invite",dealNo(d.id)+": check your Gmail and accept the YouTube invite. Primary Owner after 7 days ("+fmtIST(hu)+").","#/deal/"+d.id)}
   else if(act==="dp_end_timer"&&V2){W_(isO,"Owner only");
    if(d.y_bacc_at&&!d.transferred_at&&now()<d.y_t2_until){await env.DB.prepare("UPDATE deals SET y_t2_until=?,updated_at=? WHERE id=?").bind(now()-1,now(),d.id).run()}
    else if(d.y_acc_at&&!d.y_prim_at&&now()<d.hold_until){await env.DB.prepare("UPDATE deals SET hold_until=?,updated_at=? WHERE id=?").bind(now()-1,now(),d.id).run()}
    else bad("No timer is running");await audit(env,u.id,"deal.end_timer",d.id);d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(d.id).first();await tickDeal(env,d)}
   else if(act==="dp_end_timer"){W_(isO,"Owner only");W_(d.dp_mgr_at&&!d.transferred_at&&now()<d.hold_until,"No timer is running");await env.DB.prepare("UPDATE deals SET hold_until=?,updated_at=? WHERE id=?").bind(now()-1,now(),d.id).run();await audit(env,u.id,"deal.end_timer",d.id);d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(d.id).first();await tickDeal(env,d)}
   else if(act==="dp_primary"){W_(isS||isO);W_(d.dp_mgr_at&&!d.transferred_at,"Add the buyer as Manager first");W_(now()>=d.hold_until,"YouTube allows this only after the 7-day timer ends");
    await env.DB.prepare("UPDATE deals SET transferred_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
    await sysMsg(env,cid,"👑 Seller says the buyer is now the Primary Owner. Buyer: check in YouTube Studio → Settings → Permissions, then tap “I received the channel”.");
    await notify(env,d.buyer_id,"You are the Primary Owner",dealNo(d.id)+": confirm you received the channel.","#/deal/"+d.id)}
   else if(act==="dp_confirm"){W_(isB||isO,"Only the buyer can do this");W_(d.transferred_at,V2?"Wait until escrow makes you the Primary Owner":"Wait until the seller makes you the Primary Owner");if(V2)await sysMsg(env,cid,"🎉 Buyer confirmed: “I am Primary Owner”. Congratulations — channel received!");await completeDeal(env,d)}
   else bad("Unknown action");
   await audit(env,u.id,"deal."+act,d.id);d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(d.id).first();return J({deal:await dealOut(env,d,u)})}
  const XA=["seller_payout","access_given","access_ok","xfer_primary","xfer_own","end_hold","pay_request","pay_details","buyer_paid","pay_not_received","buyer_added","buyer_accepted","transferred"];
  if(XA.includes(act)){let d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(int(b)).first();
   if(d&&d.xfer){needActive();await tickDeal(env,d);const isB=u.id===d.buyer_id,isS=u.id===d.seller_id,isA=u.id===d.agent_id||isOwner(u);if(!isB&&!isS&&!isA)deny();
    const cv=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();const cid=cv&&cv.id;const ph=d.phase;const FAST=d.type==="fastest";
    const s1=FAST?ph==="transfer"&&!d.xfer_own_at:["access","hold"].includes(ph);/* steps 1-4: seller → DigiFlix */
    const s6=FAST?ph==="transfer"&&!!d.xfer_acc_at:ph==="transfer";/* step 6: DigiFlix → buyer (Fastest: the same day DigiFlix accepts the seller's invite) */
    const W_=(cond,msg)=>{if(!cond)bad(msg||"That step isn't available now")};const T7=7*DAY;
    const staffIds=async()=>{const r=await env.DB.prepare("SELECT id FROM users WHERE role='owner' AND banned=0").all();const ids=new Set(r.results.map(z=>z.id));if(d.agent_id)ids.add(d.agent_id);return [...ids]};
    const tell=async(t,bd)=>{for(const z of await staffIds())await notify(env,z,t,bd,"#/admin/transfers")};
    const fmtIST=t=>new Date(t).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})+" IST";
    if(act==="access_given"){W_(isS&&s1&&!d.xfer_acc_at);
     await env.DB.prepare("UPDATE deals SET access_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
     await sysMsg(env,cid,"📨 Seller invited the DigiFlix escrow account to the channel as Manager. Waiting for DigiFlix to accept the invite.");
     await tell("Seller sent the Manager invite",dealNo(d.id)+": accept it in the escrow Gmail, then tap “Manager invite accepted”.");
     await notify(env,d.buyer_id,"Seller invited DigiFlix escrow",dealNo(d.id)+": waiting for DigiFlix to accept the invite.","#/deal/"+d.id)}
    else if(act==="access_ok"){W_(isA&&s1&&!d.xfer_acc_at,"The Manager invite is already accepted");const t0=now(),hu=t0+T7;
     await env.DB.prepare("UPDATE deals SET phase=?,hold_until=?,xfer_acc_at=?,access_at=COALESCE(access_at,?),updated_at=? WHERE id=?").bind(FAST?"transfer":"hold",hu,t0,t0,t0,d.id).run();
     await sysMsg(env,cid,"🔒 DigiFlix accepted the Manager invite on "+fmtIST(t0)+". The 7-day Google timer ends exactly on "+fmtIST(hu)+". (Google allows the Primary Owner change only after 7 days as Manager.)");
     for(const z of [d.buyer_id,d.seller_id])await notify(env,z,"7-day timer started",dealNo(d.id)+": DigiFlix accepted the Manager invite. Timer ends "+fmtIST(hu)+".","#/deal/"+d.id)}
    else if(act==="end_hold"){W_(isOwner(u));if(s1&&d.xfer_acc_at&&!d.xfer_own_at&&now()<d.hold_until){await env.DB.prepare("UPDATE deals SET hold_until=?,updated_at=? WHERE id=?").bind(now()-1,now(),d.id).run()}
     else if(s6&&d.xfer_bacc_at&&!d.transferred_at&&d.xfer_t2_until>now()){await env.DB.prepare("UPDATE deals SET xfer_t2_until=?,updated_at=? WHERE id=?").bind(now()-1,now(),d.id).run()}else bad("No timer is running");await audit(env,u.id,"deal.end_timer",d.id)}
    else if(act==="xfer_primary"){W_(isS&&s1&&d.xfer_acc_at&&!d.xfer_prim_at);W_(now()>=d.hold_until,"Google allows this only after the 7-day timer ends");
     await env.DB.prepare("UPDATE deals SET xfer_prim_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
     await sysMsg(env,cid,"👑 Seller made the DigiFlix escrow account the Primary Owner. DigiFlix is now checking the channel and will post screenshots here.");
     await tell("Seller made you Primary Owner",dealNo(d.id)+": remove the seller's access, check the channel, post screenshots in the deal chat, then tap “Channel secured”.");
     await notify(env,d.buyer_id,"Ownership moving to DigiFlix",dealNo(d.id)+": DigiFlix is checking the channel.","#/deal/"+d.id)}
    else if(act==="xfer_own"){W_(isA&&s1&&d.xfer_acc_at&&!d.xfer_own_at,"Accept the Manager invite first");W_(now()>=d.hold_until||d.xfer_prim_at,"The 7-day timer is still running");
     await env.DB.prepare("UPDATE deals SET xfer_own_at=?,xfer_prim_at=COALESCE(xfer_prim_at,?),updated_at=? WHERE id=?").bind(now(),now(),now(),d.id).run();await escHoldSet(env,d);/* v16.47 */
     await sysMsg(env,cid,"🛡 Channel secured — DigiFlix escrow is the Primary Owner and checked the channel."+(FAST?" Your part is done, seller. Next: DigiFlix makes the buyer the Primary Owner — the deal then completes and ₹"+fmtN(d.price)+" goes to the seller's DigiFlix wallet instantly.":" Next: the buyer pays the seller directly."));
     await notify(env,d.seller_id,"Channel secured ✅",dealNo(d.id)+(FAST?": your part is done. ₹"+fmtN(d.price)+" comes to your DigiFlix wallet the moment the buyer is made Primary Owner.":": the buyer will now ask for your payment details."),"#/deal/"+d.id);
     if(FAST){await notify(env,d.buyer_id,"Channel secured",dealNo(d.id)+": DigiFlix is now the Primary Owner and will make you the Primary Owner next.","#/deal/"+d.id);await tell("Make the buyer Primary Owner",dealNo(d.id)+": primary ownership received — make the buyer the Primary Owner; the seller's ₹"+fmtN(d.price)+" is credited to his wallet automatically when the deal completes.")}
     d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(d.id).first();await tickDeal(env,d);await audit(env,u.id,"deal.channel_secured",d.id)}
    else if(act==="seller_payout"){/* v16.39: no early payout — the seller's wallet is credited automatically when the deal completes */bad(d.released?"The seller is already paid":"The seller is paid automatically into his DigiFlix wallet when the buyer becomes the Primary Owner (deal complete)")}
    else if(act==="pay_request"){W_(isB&&!FAST&&ph==="payment"&&!d.buyer_paid_at);
     await env.DB.prepare("UPDATE deals SET pay_req_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
     await sysMsg(env,cid,"💳 Buyer is ready to pay. Seller: open the deal card and send your UPI ID or bank details (only this buyer and DigiFlix see them).");
     await notify(env,d.seller_id,"Buyer wants to pay you",dealNo(d.id)+": send your UPI ID or bank details.","#/deal/"+d.id)}
    else if(act==="pay_details"){W_(isS&&!FAST&&ph==="payment"&&!d.buyer_paid_at,"Payment details can't be changed after the buyer sent the payment");let det;
     if(x.kind==="upi"){const v=str(x.upi,80).trim();if(!/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9.]{1,40}$/.test(v))bad("Enter a valid UPI ID, e.g. name@okaxis");det={kind:"upi",upi:v}}
     else if(x.kind==="bank"){const nm=str(x.name,80).trim(),ac=str(x.acct,30).replace(/\s/g,""),ifsc=str(x.ifsc,15).trim().toUpperCase();if(nm.length<2)bad("Enter the account holder name");if(!/^\d{6,20}$/.test(ac))bad("Enter a valid account number");if(!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc))bad("Enter a valid IFSC code, e.g. SBIN0001234");det={kind:"bank",name:nm,acct:ac,ifsc}}
     else bad("Choose UPI or bank account");
     await env.DB.prepare("UPDATE deals SET pay_det=?,pay_det_at=?,pay_req_at=COALESCE(pay_req_at,?),updated_at=? WHERE id=?").bind(JSON.stringify(det),now(),now(),now(),d.id).run();
     await sysMsg(env,cid,"✅ Seller sent the payment details. Buyer: they are in your deal card with Copy buttons.");
     await notify(env,d.buyer_id,"Payment details received",dealNo(d.id)+": pay the seller "+"₹"+fmtN(d.price)+", then tap “I have sent the payment”.","#/deal/"+d.id)}
    else if(act==="buyer_paid"){W_(isB&&!FAST&&ph==="payment"&&d.pay_det&&!d.buyer_paid_at,"Wait for the seller's payment details");const ref=str(x.ref||"",60).trim();
     await env.DB.prepare("UPDATE deals SET buyer_paid_ref=?,buyer_paid_at=?,pay_nr_at=NULL,updated_at=? WHERE id=?").bind(ref||null,now(),now(),d.id).run();
     await sysMsg(env,cid,"💸 Buyer says the payment was sent"+(ref?" (ref "+ref+")":"")+(d.pay_shot?" and added a screenshot":"")+". Seller: check your account, then tap “Payment received” or “Not received”.");
     await notify(env,d.seller_id,"Buyer sent the payment",dealNo(d.id)+": check your account and confirm.","#/deal/"+d.id)}
    else if(act==="pay_not_received"){W_(isS&&!FAST&&ph==="payment"&&d.buyer_paid_at);const why=str(x.reason,400).trim()||"Seller says the payment was not received";
     await env.DB.prepare("UPDATE deals SET pay_nr_at=?,dispute=?,updated_at=? WHERE id=?").bind(now(),"Seller: payment not received — "+why,now(),d.id).run();
     await sysMsg(env,cid,"⚠️ Seller says the payment was NOT received. DigiFlix support is reviewing this deal now.");
     await notifyStaff(env,"Payment not received",dealNo(d.id)+": "+why,"#/admin/transfers",["owner","agent"]);await notify(env,d.buyer_id,"Seller didn't receive the payment",dealNo(d.id)+": DigiFlix support will help — check the deal chat.","#/deal/"+d.id)}
    else if(act==="buyer_added"){W_(isA&&s6&&!d.xfer_badd_at,FAST?"Accept the seller's Manager invite first":"Wait until the seller confirms the payment");
     await env.DB.prepare("UPDATE deals SET xfer_badd_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
     /* v16.46: Fastest has no buyer button — the buyer tells escrow in the chat */const BTX=FAST?"then tell DigiFlix escrow in this chat":"then tap “I accepted the invite”";await sysMsg(env,cid,"📩 DigiFlix invited the buyer's Gmail to the channel as Manager. Buyer: accept the invite from your email, "+BTX+".");
     await notify(env,d.buyer_id,"Accept the Manager invite",dealNo(d.id)+": check your Gmail, accept the invite, "+BTX+".","#/deal/"+d.id)}
    else if(act==="buyer_accepted"){W_((isB||isA)&&s6&&d.xfer_badd_at&&!d.xfer_bacc_at);const t0=now(),t2=t0+T7;
     await env.DB.prepare("UPDATE deals SET xfer_bacc_at=?,xfer_t2_until=?,updated_at=? WHERE id=?").bind(t0,t2,now(),d.id).run();
     await notify(env,d.buyer_id,"Your 7-day timer started",dealNo(d.id)+": you become Primary Owner after "+fmtIST(t2)+".","#/deal/"+d.id);
     if(isB)await tell("Buyer accepted the Manager invite",dealNo(d.id)+": buyer's 7-day timer ends "+fmtIST(t2)+".")}
    else if(act==="transferred"){W_(isA&&s6&&d.xfer_bacc_at&&!d.transferred_at,"The buyer must accept the Manager invite first");W_(!FAST||d.xfer_own_at,"DigiFlix must receive primary ownership from the seller first");W_(now()>=d.xfer_t2_until,"The buyer's 7-day timer is still running");
     await env.DB.prepare("UPDATE deals SET transferred_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();
     if(FAST){d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(d.id).first();await sysMsg(env,cid,"👑 DigiFlix made the buyer the Primary Owner.");await completeDeal(env,d);await audit(env,u.id,"deal.fast_transferred",d.id)}
     else await notify(env,d.buyer_id,"You are the Primary Owner",dealNo(d.id)+": check YouTube Studio, then tap “Ownership received”.","#/deal/"+d.id)}
    d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(d.id).first();return J({deal:await dealOut(env,d,u)})}}}
 /* ===EXT:trade=== */
 /* --- boot / me --- */
 if(a==="boot"){if(M==="GET")bg(env,countVisit(env,req));let unread=0,notifs=0,bal=null;if(u){/* v16.2: the three counts in one D1 round trip */
   const [rn,ru,rb]=await env.DB.batch([env.DB.prepare("SELECT count(*) n FROM notifications WHERE user_id=? AND read=0").bind(u.id),
    env.DB.prepare(`SELECT count(*) n FROM messages m JOIN convs c ON c.id=m.conv_id WHERE (c.buyer_id=? OR c.seller_id=? OR c.deal_id IN (SELECT id FROM deals WHERE agent_id=?)) AND m.sender_id!=? AND m.id>COALESCE((SELECT last_id FROM conv_reads r WHERE r.conv_id=c.id AND r.user_id=?),0)`).bind(u.id,u.id,u.id,u.id,u.id),
    env.DB.prepare("SELECT bucket,COALESCE(sum(amount),0) s FROM ledger WHERE user_id=? GROUP BY bucket").bind(u.id)]);
   notifs=rn.results[0].n;unread=ru.results[0].n;bal={deposit:0,earnings:0};for(const x of rb.results)bal[x.bucket]=x.s;
   /* v16.19: a suspended account only has its support chat, so only that counts as unread */if(u.suspended&&!isStaff(u)){const su=await env.DB.prepare(`SELECT count(*) n FROM messages m JOIN convs c ON c.id=m.conv_id WHERE c.kind='support' AND c.buyer_id=? AND m.sender_id!=? AND m.id>COALESCE((SELECT last_id FROM conv_reads r WHERE r.conv_id=c.id AND r.user_id=?),0)`).bind(u.id,u.id,u.id).first();unread=su?su.n:0}}
  const ann=await annSummary(env,u).catch(()=>null);
  /* v16.33: fresh one-strike warnings in the user's own chats (popup anywhere in the app) */
  let cvw;if(u&&!isStaff(u)){try{const q=(await env.DB.prepare("SELECT w.sysmsg_id id,w.conv_id,w.suspend_at,w.user_id,x.name,CASE WHEN c.seller_id=w.user_id THEN 'Seller' ELSE 'Buyer' END role FROM cv_warn w JOIN convs c ON c.id=w.conv_id JOIN users x ON x.id=w.user_id WHERE w.status='pending' AND (c.buyer_id=? OR c.seller_id=?) AND w.created_at>? ORDER BY w.id DESC LIMIT 3").bind(u.id,u.id,now()-1800000).all()).results;if(q.length)cvw=q.map(r=>({id:r.id,conv_id:r.conv_id,suspend_at:r.suspend_at,state:"pending",target:{name:r.name,role:r.role,me:r.user_id===u.id}}))}catch(e){}}
  return J({me:meOut(u),settings:{...publicSettings(s),fx:await fxInfo(env,s)},unread,notifs,balance:bal,ann,cvw,server_now:now(),google:!!(await cfg(env,"google_client_id"))})}
 if(a==="auth"&&b==="logout"&&M==="POST"){const t=cookie(req,"dfx_s");if(t)await env.DB.prepare("DELETE FROM sessions WHERE id=?").bind(await sha(t)).run();return J({ok:true},200,{"set-cookie":"dfx_s=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax"})}
 if(a==="me"&&M==="PATCH"){need();const x=await body();if(x.name)await env.DB.prepare("UPDATE users SET name=? WHERE id=?").bind(str(x.name,60),u.id).run();if(["both","fastest","safest"].includes(x.deal_pref))await env.DB.prepare("UPDATE users SET deal_pref=? WHERE id=?").bind(x.deal_pref,u.id).run();return J({ok:true})}
 /* --- public marketplace --- */
 if(a==="listings"&&!b&&M==="GET"){const pf=url.searchParams.get("pf");const q=str(url.searchParams.get("q"),60).toLowerCase();
  let sql=`SELECT l.*,u.name sname,u.avatar savatar,u.kyc_status skyc,u.reseller_until sres,u.created_at ssince,u.suspended ssus,(SELECT count(*) FROM deals d WHERE d.listing_id=l.id AND d.${ACTIVE_DEAL}) in_deal FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.status='active' AND u.banned=0 AND COALESCE(u.suspended,0)=0`/* v16.20: a suspended seller's listings are hidden from Home, search, categories, pinned/featured (rows kept; they come back on Unsuspend) */;const bind=[];
  if(pf&&pf!=="All"){sql+=" AND l.platform=?";bind.push(pf)}if(q){sql+=" AND (lower(l.title) LIKE ? OR lower(l.category) LIKE ?)";bind.push("%"+q+"%","%"+q+"%")}
  /* v16.6: 📌 pinned listings first (paid, for N hours), then featured, then by date — a free 🚀 boost moves a listing up as if it was listed 3 hours before the boost (higher, not the top) */const PRM=PROMO(s);sql+=" ORDER BY COALESCE(u.suspended,0) ASC, (COALESCE(l.pinned_until,0)>?) DESC, l.featured DESC, (CASE WHEN COALESCE(l.boost_at,0)>? THEN MAX(COALESCE(l.created_at,0),l.boost_at-10800000) ELSE COALESCE(l.created_at,0) END) DESC LIMIT 300";bind.push(now(),now()-PRM.boost_hours*3600000);const r=await env.DB.prepare(sql).bind(...bind).all();
  return J({listings:r.results.map(l=>listingOut(l,{id:l.seller_id,name:l.sname,avatar:l.savatar,kyc:l.skyc==="approved",reseller:Number(l.sres||0)>now(),suspended:!!l.ssus},null)).concat(/* v16.47: sample listings after the real ones (Admin switch) */demoList(s,pf,q))})}
 if(a==="listings"&&b&&!c&&M==="GET"){const id=unlid(b);
  /* v16.47: a sample listing (DEMO1…) — read-only page; 404 once the owner switches samples off */if(id<0){const dx=DEMO_ON(s)&&DEMO_L.find(z=>-z.n===id);if(!dx)nf("Listing not found");return J({listing:demoOut(dx),my_deal:null})}
  /* v16.2: listing, seller, seller stats and my open deal in ONE D1 round trip (was 6) */
  const SID="(SELECT seller_id FROM listings WHERE id=?)";
  const bq=[env.DB.prepare(`SELECT l.*,(SELECT count(*) FROM deals d WHERE d.listing_id=l.id AND d.${ACTIVE_DEAL}) in_deal FROM listings l WHERE id=?`).bind(id),env.DB.prepare("SELECT * FROM users WHERE id="+SID).bind(id),env.DB.prepare("SELECT count(*) n, COALESCE(sum(price),0) v FROM deals WHERE seller_id="+SID+" AND phase='completed'").bind(id),env.DB.prepare("SELECT count(*) n FROM listings WHERE seller_id="+SID+" AND status='active'").bind(id)];
  if(u)bq.push(env.DB.prepare(`SELECT id FROM deals WHERE listing_id=? AND buyer_id=? AND ${ACTIVE_DEAL} ORDER BY id DESC LIMIT 1`).bind(id,u.id));
  const br=await env.DB.batch(bq);const l=br[0].results[0];if(!l)nf("Listing not found");
  const mine=u&&(u.id===l.seller_id||isStaff(u));if(l.status!=="active"&&l.status!=="sold"&&!mine)nf("Listing not found");
  /* v16.20: seller suspended → the listing is hidden from everyone but the seller, staff and a buyer with an open deal on it */if(!mine&&br[1].results[0]&&br[1].results[0].suspended&&!(u&&br[4]&&br[4].results[0]))nf("This listing is not available");
  if(!mine)bg(env,env.DB.prepare("UPDATE listings SET page_views=page_views+1 WHERE id=?").bind(id).run());
  const su=br[1].results[0];const stt={deals:br[2].results[0].n,volume:br[2].results[0].v,listings:br[3].results[0].n};
  let myDeal=null;if(u&&br[4].results[0])myDeal=br[4].results[0].id;
  const lo=listingOut(l,sellerOut(su,stt),u);if(su&&su.suspended)lo.sus_hidden=true;return J({listing:lo,my_deal:myDeal})}
 if(a==="sellers"&&b){/* v16.2: one D1 round trip (was 4) */const [ru,rd,rl,r]=await env.DB.batch([env.DB.prepare("SELECT * FROM users WHERE id=? AND banned=0").bind(b),env.DB.prepare("SELECT count(*) n, COALESCE(sum(price),0) v FROM deals WHERE seller_id=? AND phase='completed'").bind(b),env.DB.prepare("SELECT count(*) n FROM listings WHERE seller_id=? AND status='active'").bind(b),env.DB.prepare("SELECT * FROM listings WHERE seller_id=? AND status IN ('active','sold') ORDER BY updated_at DESC LIMIT 50").bind(b)]);
  const su=ru.results[0];if(!su)nf("Seller not found");
  /* v16.20: a suspended seller shows no channels to anyone else (count 0); rows are kept for Unsuspend */const hideL=!!su.suspended&&!(u&&u.id===su.id);
  /* v16.48: "Buyer late-cancelled" marks → warning box at the top of this person's profile (ids only for the owner, to remove one) */const bl=await buyerMarks(env,su.id,!!(u&&isOwner(u)));
  /* v16.49: the buyer himself and the owner also see whether Safest is locked (and how many completed deals unlock it) */const sl=bl.count&&u&&(u.id===su.id||isOwner(u))?await safestLock(env,su.id):null;
  return J({seller:sellerOut(su,{deals:rd.results[0].n,volume:rd.results[0].v,listings:hideL?0:rl.results[0].n}),listings:hideL?[]:r.results.map(l=>listingOut(l,null,null)),listings_hidden:hideL,buyer_late:bl,safest_lock:sl})}
 if(a==="top-sellers"){const r=await env.DB.prepare("SELECT u.*,count(d.id) deals,COALESCE(sum(d.price),0) vol,(CASE WHEN COALESCE(u.suspended,0)=1 THEN 0 ELSE (SELECT count(*) FROM listings l WHERE l.seller_id=u.id AND l.status='active') END) lst FROM users u JOIN deals d ON d.seller_id=u.id AND d.phase='completed' WHERE u.banned=0 GROUP BY u.id ORDER BY deals DESC, vol DESC LIMIT 100").all();
  return J({sellers:r.results.map(x=>({...sellerOut(x),deals:x.deals,volume:x.vol,listings:x.lst,points:x.deals*40+Math.round(x.vol/1000)+(x.kyc_status==="approved"?100:0)}))})}
 /* --- selling --- */
 if(a==="sell"&&b==="fetch"&&M==="POST"){needActive();const x=await body();const pf=detectPlatform(x.url);
  const cat=s.categories.find(k=>k.k===(pf||x.platform));if(cat&&!cat.on)bad(cat.label+" listings are coming soon");
  /* v16.2: the rate-limit write and the YouTube lookup run at the same time */
  const [,d]=await Promise.all([rate(env,"fetch:"+u.id,40,3600000),fetchChannel(env,x.url)]);if(d.manual)return J({channel:d});
  if(d.subs===-1)bad("This channel hides its subscriber count. Make it public in YouTube Studio → Settings → Channel → Advanced, then try again.");
  const dup=await env.DB.prepare("SELECT id,seller_id FROM listings WHERE platform=? AND channel_id=? AND status IN ('unverified','pending','active')").bind(d.platform,d.channel_id).first();
  const min=minError(s,d.platform,d.subs);delete d.about;
  return J({channel:d,min_error:min,min:int(s.min_subs[d.platform]),duplicate:dup?(dup.seller_id===u.id?"You already listed this channel ("+lid(dup.id)+")":"This channel is already listed on DigiFlix"):null})}
 if(a==="listings"&&!b&&M==="POST"){needActive();await rate(env,"create:"+u.id,20,3600000);const x=await body();
  const cat=s.categories.find(k=>k.k===x.platform);if(!cat||!cat.on)bad("This category is not open yet");
  const price=int(x.price);if(price<MINLP(s))bad(MINLPMSG(s));if(price>1e9)bad("Price too high");
  let ch;
  if(cat.auto){ch=await fetchChannel(env,x.url);if(ch.platform!==x.platform)bad("That link is not a "+x.platform+" channel");if(ch.subs===-1)bad("Make the subscriber count public first")}
  else{ch={platform:x.platform,channel_id:str(x.url,200).toLowerCase()||null,url:str(x.url,300),title:str(x.title,100),logo:"",subs:int(x.subs),videos:0,views:0,country:"",started_at:"",handle:""};if(!ch.title)bad("Enter the page / account name");if(x.platform==="Facebook"&&!/facebook\.com|fb\.com|fb\.me/i.test(ch.url))bad("Paste your Facebook Page link")}
  const me=minError(s,ch.platform,ch.subs);if(me)bad(me,{code:"min_subs"});
  if(ch.channel_id){const dup=await env.DB.prepare("SELECT id,seller_id FROM listings WHERE platform=? AND channel_id=? AND status IN ('unverified','pending','active')").bind(ch.platform,ch.channel_id).first();if(dup)bad(dup.seller_id===u.id?"You already listed this channel ("+lid(dup.id)+")":"This channel is already listed on DigiFlix")}
  let dp=["both","fastest","safest"].includes(x.deal_pref)?x.deal_pref:"both";if(ch.platform!=="YouTube")dp="safest";
  const mon=["monetized","half","not"].includes(x.monetization)?x.monetization:"not";
  const r=await env.DB.prepare(`INSERT INTO listings(seller_id,platform,url,channel_id,handle,title,logo,subs,videos,views,country,started_at,category,price,revenue,monetization,strike_copyright,strike_community,strike_warning,deal_pref,description,verify_code,status,fetched_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'unverified',?,?,?) RETURNING *`)
   .bind(u.id,ch.platform,ch.url,ch.channel_id,ch.handle||"",ch.title,ch.logo||"",ch.subs,ch.videos||0,ch.views||0,ch.country||"",ch.started_at||"",s.niches.includes(x.category)?x.category:"Other",price,Math.max(0,int(x.revenue)),mon,x.strike_copyright?1:0,x.strike_community?1:0,x.strike_warning?1:0,dp,str(x.description,2000),makeCode(),now(),now(),now()).first();
  const l=r;const id=l.id;await audit(env,u.id,"listing.create",id);return J({listing:listingOut(l,null,u)})}
 if(a==="listings"&&b&&c==="verify"&&M==="POST"){needActive();const l=req.__vl!==undefined?req.__vl:await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(b)).first();if(!l)nf();if(l.seller_id!==u.id)deny();
  if(l.ownership_verified)return J({ok:true,listing:listingOut(l,null,u)});
  await Promise.all([rate(env,"verify:"+u.id,30,3600000),env.DB.prepare("UPDATE listings SET verify_attempts=verify_attempts+1 WHERE id=?").bind(l.id).run()]);
  if(l.platform!=="YouTube"&&l.platform!=="Telegram")return J({ok:false,error:"Ownership of "+l.platform+" listings is checked by our team. Put the code "+l.verify_code+" in your page's About/bio — an admin will confirm it.",manual:true});
  const ch=await fetchChannel(env,l.url);
  const found=codeFound(ch.about,l.verify_code);
  if(!found){await env.DB.prepare("UPDATE listings SET subs=?,videos=?,views=?,logo=COALESCE(NULLIF(?,''),logo),fetched_at=? WHERE id=?").bind(Math.max(ch.subs,0),ch.videos||0,ch.views||0,ch.logo||"",now(),l.id).run();
   return J({ok:false,error:"Code not found in your channel's About section"+(l.platform==="Telegram"?" (channel description)":"")+". Paste "+l.verify_code+" there, save, wait a minute, then tap Verify again."})}
  const seller=await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(u.id).first();const auto=isReseller(seller);
  const st=l.status==="pending"?"active":l.status;/* v16.6 */
  await env.DB.prepare("UPDATE listings SET ownership_verified=1,verified_at=?,status=?,auto_approved=?,approved_by=CASE WHEN ? THEN 'auto' ELSE approved_by END,subs=?,videos=?,views=?,updated_at=? WHERE id=?").bind(now(),st,auto&&st==="active"?1:0,auto&&st==="active"?1:0,Math.max(ch.subs,0),ch.videos||0,ch.views||0,now(),l.id).run();
  await audit(env,u.id,"listing.verified",l.id,{auto});
  if(st==="active")await notify(env,u.id,"Listing live ✅",l.title+" is verified and live (Reseller auto-approval).","#/listing/"+lid(l.id));
  else{await notify(env,u.id,"Ownership verified ✅",l.title+" is now in the review queue. You can remove the code from your About section.","#/mylistings");await notifyStaff(env,"Listing waiting for review",l.title+" · "+l.platform+" · ₹"+fmtN(l.price),"#/admin/listings",["owner","agent"])}
  const l2=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(l.id).first();return J({ok:true,listing:listingOut(l2,null,u)})}
 if(a==="listings"&&b&&!c&&M==="PATCH"){needActive();const l=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(b)).first();if(!l)nf();const st_=isStaff(u);if(l.seller_id!==u.id&&!st_)deny();const x=await body();
  if(l.status==="sold")bad("A sold listing can't be edited");
  const set=[],v=[];const F=(col,val)=>{set.push(col+"=?");v.push(val)};
  if(x.price!=null){const p=int(x.price);if(p<MINLP(s))bad(MINLPMSG(s));F("price",p)}
  if(x.description!=null)F("description",str(x.description,2000));if(x.category&&s.niches.includes(x.category))F("category",x.category);
  if(x.monetization&&["monetized","half","not"].includes(x.monetization))F("monetization",x.monetization);
  for(const k of ["strike_copyright","strike_community","strike_warning"])if(x[k]!=null)F(k,x[k]?1:0);
  if(x.revenue!=null)F("revenue",Math.max(0,int(x.revenue)));
  if(x.deal_pref&&["both","fastest","safest"].includes(x.deal_pref))F("deal_pref",l.platform==="YouTube"?x.deal_pref:"safest");
  if(x.screenshots&&Array.isArray(x.screenshots))F("screenshots",JSON.stringify(x.screenshots.filter(z=>JSON.parse(l.screenshots||"[]").includes(z))));
  if(x.status==="inactive"&&l.status==="active")F("status","inactive");
  if(x.status==="active"&&l.status==="inactive"&&!st_&&!sellerKycOk(s,u))bad(kycGateErr(s,u),{code:"kyc_required",kyc:u.kyc_status||"none"});
  if(x.status==="active"&&l.status==="inactive"&&(l.seller_id===u.id||st_))F("status",l.approved_by||l.auto_approved||st_?"active":"pending");
  if(st_){if(x.title)F("title",str(x.title,100));if(x.subs!=null)F("subs",int(x.subs))}
  if(!set.length)return J({ok:true});F("updated_at",now());v.push(l.id);await env.DB.prepare(`UPDATE listings SET ${set.join(",")} WHERE id=?`).bind(...v).run();await audit(env,u.id,"listing.edit",l.id,x);
  const l2=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(l.id).first();return J({ok:true,listing:listingOut(l2,null,u)})}
 if(a==="listings"&&b&&!c&&M==="DELETE"){needActive();const l=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(b)).first();if(!l)nf();if(l.seller_id!==u.id&&!isOwner(u))deny();
  const d=await env.DB.prepare(`SELECT id FROM deals WHERE listing_id=? AND ${ACTIVE_DEAL}`).bind(l.id).first();if(d)bad("This listing is in a deal");
  await env.DB.prepare("UPDATE listings SET status='deleted',updated_at=? WHERE id=?").bind(now(),l.id).run();await audit(env,u.id,"listing.delete",l.id);return J({ok:true})}
 /* v16.49: which deal options this buyer may start (Safest locked after a late cancel until 2 completed deals) */
 if(a==="my"&&b==="deal-access"&&M==="GET"){need();const lk=await safestLock(env,u.id);return J({safest_locked:lk.locked,need:lk.need,done:lk.done,msg:lk.locked?SAFEST_LOCK_MSG:""})}
 if(a==="my"&&b==="listings"){need();const r=await env.DB.prepare(`SELECT l.*,(SELECT count(*) FROM deals d WHERE d.listing_id=l.id AND d.${ACTIVE_DEAL}) in_deal FROM listings l WHERE seller_id=? AND status!='deleted' ORDER BY id DESC`).bind(u.id).all();const sh_=!!(u._sus||u.suspended);return J({listings:r.results.map(l=>({...listingOut(l,null,u),sus_hidden:sh_})),sus_hidden:sh_})}
 if(a==="upload"&&M==="POST"){needActive();return upload(req,env,u,url)}

 /* --- KYC --- */
 if(a==="kyc"&&!b&&M==="GET"){need();const k=await env.DB.prepare("SELECT country,email_verified,doc_type,id_front IS NOT NULL f,id_back IS NOT NULL bk,video IS NOT NULL v,status,reason,submitted_at FROM kyc WHERE user_id=?").bind(u.id).first();return J({kyc:k||{status:"none"},email:u.email})}
 if(a==="kyc"&&b==="step"&&M==="POST"){needActive();const x=await body();if(u.kyc_status==="approved")bad("You are already verified");
  if(x.country)await env.DB.prepare("INSERT INTO kyc(user_id,country) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET country=excluded.country").bind(u.id,str(x.country,60)).run();
  if(x.doc_type)await env.DB.prepare("INSERT INTO kyc(user_id,doc_type) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET doc_type=excluded.doc_type").bind(u.id,str(x.doc_type,40)).run();
  if(x.email_confirm){/* the Google account email is already verified by Google at sign-in */await env.DB.prepare("INSERT INTO kyc(user_id,email_verified) VALUES(?,1) ON CONFLICT(user_id) DO UPDATE SET email_verified=1").bind(u.id).run()}
  return J({ok:true})}
 if(a==="kyc"&&b==="submit"&&M==="POST"){needActive();const k=await env.DB.prepare("SELECT * FROM kyc WHERE user_id=?").bind(u.id).first();
  if(!k||!k.country)bad("Choose your country");if(!k.email_verified)bad("Confirm your email");if(!k.id_front)bad("Upload the front of your ID");if(!k.video)bad("Record the 5-second face video");
  await env.DB.prepare("UPDATE kyc SET status='pending',submitted_at=?,reason=NULL WHERE user_id=?").bind(now(),u.id).run();await env.DB.prepare("UPDATE users SET kyc_status='pending' WHERE id=?").bind(u.id).run();
  await notifyStaff(env,"KYC waiting for review",u.name+" ("+u.email+")","#/admin/kyc");ownerAlert(env,"kyc","🪪 Naya KYC submit hua\nUser: "+oaWho(u)+(k.country?"\nCountry: "+k.country:"")+(k.doc_type?" · "+k.doc_type:"")+"\n\nAdmin → KYC mein documents check karke approve karo\n"+OA_ADM+"/kyc");/* v16.34 */return J({ok:true})}
 /* --- chat --- */

 /* ===== v16.21 OWNER CONSOLE (Arbaaz 1:54–2:01 AM PT Nov 2): owner sees every chat + every ticket from the normal Chats / Support tabs,
    posts "Owner Message" (red tick, never contact-filtered), warns / strikes / suspends a party from inside the chat. Owner only — every
    /api/oc route answers 403 to anyone else. ===== */
 if(a==="oc"){need();if(!isOwner(u))deny("Owner only");
  const ocParty=async(cv,who)=>{const id=who==="seller"?cv.seller_id:who==="buyer"?cv.buyer_id:null;if(!id)bad("Pick buyer or seller");const t=await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(id).first();if(!t)nf("User not found");return t};
  const ocConv=async id=>{const cv=await env.DB.prepare("SELECT * FROM convs WHERE id=?").bind(int(id)).first();if(!cv)nf("Chat not found");return cv};
  /* list: every chat on the site */
  if(b==="chats"&&M==="GET"){const r=await env.DB.prepare(`SELECT c.*,l.title ltitle,l.logo llogo,l.platform lpf,ub.name bname,ub.avatar bav,ub.suspended bsus,ub.role brole,us.name sname,us.avatar sav,us.suspended ssus,us.role srole,
    d.phase dphase,d.type dtype,d.dispute ddisp,d.y_acc_at dyacc,d.xfer_acc_at dxacc,
    (SELECT count(*) FROM messages m WHERE m.conv_id=c.id AND COALESCE(m.flagged,0)>0) flags,
    (SELECT count(*) FROM mod_flags f WHERE f.conv_id=c.id) mflags,
    (SELECT count(*) FROM user_warns w WHERE w.conv_id=c.id) warns,
    (SELECT count(*) FROM user_warns w WHERE w.user_id=c.buyer_id AND w.kind='copyright') bcopy,(SELECT count(*) FROM user_warns w WHERE w.user_id=c.buyer_id AND w.kind='guidelines') bguide,(SELECT count(*) FROM user_warns w WHERE w.user_id=c.buyer_id AND w.kind='strike') bstrk,
    (SELECT count(*) FROM user_warns w WHERE w.user_id=c.seller_id AND w.kind='copyright') scopy,(SELECT count(*) FROM user_warns w WHERE w.user_id=c.seller_id AND w.kind='guidelines') sguide,(SELECT count(*) FROM user_warns w WHERE w.user_id=c.seller_id AND w.kind='strike') sstrk,
    (SELECT count(*) FROM messages m WHERE m.conv_id=c.id AND m.sender_id!=? AND COALESCE(m.system,0)=0 AND m.id>COALESCE((SELECT last_id FROM conv_reads r WHERE r.conv_id=c.id AND r.user_id=?),0)) unread,
    (SELECT sender_id FROM messages m WHERE m.conv_id=c.id AND (COALESCE(m.system,0)=0 OR m.body LIKE '🎫 Ticket T-% closed by%') ORDER BY m.id DESC LIMIT 1) lsnd
    FROM convs c LEFT JOIN listings l ON l.id=c.listing_id LEFT JOIN users ub ON ub.id=c.buyer_id LEFT JOIN users us ON us.id=c.seller_id LEFT JOIN deals d ON d.id=c.deal_id
    ORDER BY c.last_at DESC LIMIT 500`).bind(u.id,u.id).all();
   /* v16.22 (Arbaaz 4:30 AM): owner tiles — Listed for sale / In escrow (7-day) / Pending / On hold / Suspended / Site traffic, live counts */
   const DOPEN="phase NOT IN ('completed','cancelled')",DHOLD="COALESCE(dispute,'')<>''",DESC="(phase='hold' OR COALESCE(y_acc_at,0)>0 OR COALESCE(xfer_acc_at,0)>0)";
   let stats=null;try{const today=new Date(Date.now()+19800000).toISOString().slice(0,10);
    const kq=await env.DB.batch([env.DB.prepare("SELECT count(*) n FROM listings WHERE status='active'"),
     env.DB.prepare(`SELECT count(*) n FROM deals WHERE ${DOPEN} AND NOT ${DHOLD} AND ${DESC}`),
     env.DB.prepare(`SELECT count(*) n FROM deals WHERE ${DOPEN} AND NOT ${DHOLD} AND phase='awaiting_payment'`),
     env.DB.prepare(`SELECT count(*) n FROM deals WHERE ${DOPEN} AND ${DHOLD}`),
     env.DB.prepare("SELECT count(*) n FROM users WHERE suspended=1 AND deleted_at IS NULL"),
     env.DB.prepare("SELECT COALESCE(SUM(CASE WHEN day=? THEN views END),0) vt,COALESCE(SUM(CASE WHEN day=? THEN uniq END),0) ut,COALESCE(SUM(views),0) va,COALESCE(SUM(uniq),0) ua,MIN(day) since FROM visits_daily").bind(today,today)]);
    const g=i=>(kq[i]&&kq[i].results&&kq[i].results[0]&&kq[i].results[0].n)||0;const v=(kq[5]&&kq[5].results&&kq[5].results[0])||{};
    stats={listed:g(0),escrow:g(1),pending:g(2),onhold:g(3),suspended_users:g(4),visits_today:v.vt||0,visitors_today:v.ut||0,visits_total:v.va||0,visitors_total:v.ua||0,visits_since:v.since||null}}catch(e){console.log("oc stats",e&&e.message);stats=null}
   const dcat=c=>!c.deal_id||c.dphase==="completed"||c.dphase==="cancelled"?null:c.ddisp?"onhold":(c.dphase==="hold"||c.dyacc||c.dxacc)?"escrow":c.dphase==="awaiting_payment"?"pending":null;
   const st=c=>c.kind==="support"?"support":!c.deal_id?"predeal":c.dphase==="completed"?"completed":c.dphase==="cancelled"?"cancelled":c.ddisp?"stopped":"running";
   const P_=(id,nm,av,sus,role,cp,gd,sk)=>id?{id,name:nm||"User",avatar:av||null,suspended:!!sus,staff:role==="owner"||role==="agent",copyright:cp||0,guidelines:gd||0,strikes:sk||0}:null;
   return J({me:u.id,stats,convs:r.results.map(c=>({id:c.id,kind:c.kind,buyer:P_(c.buyer_id,c.bname,c.bav,c.bsus,c.brole,c.bcopy,c.bguide,c.bstrk),seller:P_(c.seller_id,c.sname,c.sav,c.ssus,c.srole,c.scopy,c.sguide,c.sstrk),
    listing_title:c.ltitle||null,listing_logo:c.llogo||null,platform:c.lpf||null,lid:c.listing_id?lid(c.listing_id):null,deal_id:c.deal_id||null,deal_no:c.deal_id?dealNo(c.deal_id):null,deal_phase:c.dphase||null,deal_type:c.dtype||null,
    status:st(c),last_at:c.last_at,last_text:c.last_text||"",blocked_last:c.last_text===ALERT_LAST,flags:c.flags||0,mod_flags:c.mflags||0,warns:c.warns||0,
    flagged:(c.flags||0)+(c.mflags||0)>0,dcat:dcat(c),unread:c.unread||0,mine:c.buyer_id===u.id?"buyer":c.seller_id===u.id?"seller":null,
    waiting:c.kind==="support"&&!!c.lsnd&&c.lsnd===c.buyer_id}))})}
  /* one chat: standing of both parties (warnings, strikes, suspension) for the owner header */
  if(b==="convs"&&c&&!P[3]&&M==="GET"){const cv=await ocConv(c);const head=await convHead(env,cv,u);const sd=async id=>{if(!id)return null;const x=await env.DB.prepare("SELECT id,name,email,role,suspended,suspend_reason,suspended_at,kyc_status,created_at,cv_sus_at FROM users WHERE id=?").bind(id).first();if(!x)return null;
     const w=(await env.DB.prepare("SELECT kind,count(*) n FROM user_warns WHERE user_id=? GROUP BY kind").bind(id).all()).results;const m={};for(const r of w)m[r.kind]=r.n;
     return {id:x.id,name:x.name,email:x.email,staff:x.role==="owner"||x.role==="agent",suspended:!!x.suspended,sus_pending:x.cv_sus_at?Number(x.cv_sus_at):null,suspend_reason:x.suspend_reason||null,suspended_at:x.suspended_at||null,kyc:x.kyc_status==="approved",warns:(m.copyright||0)+(m.guidelines||0),strikes:m.strike||0,copyright:m.copyright||0,guidelines:m.guidelines||0}};
   const mf=(await env.DB.prepare("SELECT id,user_id,field,label,found,status,created_at FROM mod_flags WHERE conv_id=? ORDER BY id DESC LIMIT 20").bind(cv.id).all().catch(()=>({results:[]}))).results;
   return J({head,buyer:await sd(cv.buyer_id),seller:await sd(cv.seller_id),mod_flags:mf})}
  /* Owner Message into any chat (not contact-filtered; links allowed) */
  if(b==="convs"&&c&&P[3]==="message"&&M==="POST"){const cv=await ocConv(c);await rate(env,"ocmsg:"+u.id,60,60000);const x=await body();const t=str(x.body,2000).trim();if(!t)bad("Type a message");
   const r=await env.DB.prepare("INSERT INTO messages(conv_id,sender_id,body,flagged,system,okind,created_at) VALUES(?,?,?,0,0,'owner',?)").bind(cv.id,u.id,t,now()).run();
   await env.DB.prepare("UPDATE convs SET last_at=?,last_text=? WHERE id=?").bind(now(),("DigiFlix: "+t).slice(0,120),cv.id).run();
   await env.DB.prepare("INSERT INTO conv_reads(conv_id,user_id,last_id) VALUES(?,?,?) ON CONFLICT(conv_id,user_id) DO UPDATE SET last_id=max(last_id,excluded.last_id)").bind(cv.id,u.id,r.meta.last_row_id).run();
   bg(env,chatNotify(env,cv,u,r.meta.last_row_id,t,true).catch(e=>console.log("chatNotify",e&&e.stack||e)));
   await audit(env,u.id,"oc.message",cv.id,{msg:r.meta.last_row_id});return J({ok:true,id:r.meta.last_row_id})}
  /* ⋮ menu: Copyright warning / Guidelines warning / Strike / Suspend / Unsuspend — for the buyer or the seller of this chat */
  if(b==="convs"&&c&&P[3]==="action"&&M==="POST"){const cv=await ocConv(c);const x=await body();const act=String(x.action||"");const t=await ocParty(cv,x.who);const note=str(x.note,300).trim();
   const roleW=t.id===cv.seller_id?(cv.kind==="support"?"User":"Seller"):(cv.kind==="support"?"User":"Buyer");const link="#/chat/"+cv.id;
   if(["copyright","guidelines","strike","suspend"].includes(act)){if(t.id===u.id)bad("You can't do this to your own account");if(isStaff(t))bad("Staff accounts can't be warned or suspended — change the role to User first");if(t.deleted_at)bad("This account is deleted")}
   const card=async txt=>{await env.DB.prepare("INSERT INTO messages(conv_id,sender_id,body,flagged,system,okind,created_at) VALUES(?,?,?,0,1,'warn',?)").bind(cv.id,"system",txt,now()).run();await env.DB.prepare("UPDATE convs SET last_at=?,last_text=? WHERE id=?").bind(now(),txt.slice(0,120),cv.id).run()};
   const W_={copyright:["Copyright warning","Copyright warning for "+t.name+" ("+roleW+"). Content shared here may break copyright rules. Fix it now — repeated issues lead to a strike and suspension."],
    guidelines:["Community Guidelines warning","Community Guidelines warning for "+t.name+" ("+roleW+"). Sharing contact details or links, or moving the deal outside DigiFlix, is not allowed. Repeated issues lead to a strike and suspension."],
    strike:["Strike","Strike issued to "+t.name+" ("+roleW+") for breaking DigiFlix rules. More strikes can lead to account suspension."]};
   if(W_[act]){await env.DB.prepare("INSERT INTO user_warns(user_id,kind,conv_id,note,by_id,created_at) VALUES(?,?,?,?,?,?)").bind(t.id,act,cv.id,note||null,u.id,now()).run();
    const [ti,tx]=W_[act];await card("⚠️ "+tx+(note?" Note from DigiFlix: "+note:""));
    const n=(await env.DB.prepare("SELECT count(*) n FROM user_warns WHERE user_id=? AND kind=?").bind(t.id,act).first()).n;
    await notifyNow(env,t.id,ti+" from DigiFlix",(act==="strike"?"You received a strike (total "+n+")":"You received a "+ti.toLowerCase())+(note?": "+note:"")+". Open the chat to see it.",link).catch(()=>{});
    await audit(env,u.id,"oc."+act,t.id,{conv:cv.id,note});return J({ok:true,count:n})}
   /* v16.22: Remove section — take the newest copyright warning / guidelines warning / strike off this user (owner only, confirm on the client) */
   if(["uncopyright","unguidelines","unstrike"].includes(act)){const k=act.slice(2);const row=await env.DB.prepare("SELECT id FROM user_warns WHERE user_id=? AND kind=? ORDER BY id DESC LIMIT 1").bind(t.id,k).first();
    if(!row)bad(k==="copyright"?"No copyright warning to remove":k==="strike"?"No strike to remove":"No warning to remove");
    await env.DB.prepare("DELETE FROM user_warns WHERE id=?").bind(row.id).run();
    const n=(await env.DB.prepare("SELECT count(*) n FROM user_warns WHERE user_id=? AND kind=?").bind(t.id,k).first()).n;
    const nm_={copyright:"Copyright warning",guidelines:"Guidelines warning",strike:"Strike"}[k];
    await card("✅ "+nm_+" removed for "+t.name+" ("+roleW+") by DigiFlix."+(note?" Note from DigiFlix: "+note:""));
    await notifyNow(env,t.id,nm_+" removed","DigiFlix removed a "+nm_.toLowerCase()+" from your account"+(note?": "+note:"")+".",link).catch(()=>{});
    await audit(env,u.id,"oc."+act,t.id,{conv:cv.id,removed:row.id,note});return J({ok:true,count:n})}
   if(act==="suspend"){const why=note||"Broke DigiFlix rules in chat C-"+cv.id;
    await env.DB.prepare("UPDATE users SET suspended=1,suspend_reason=?,suspended_at=CASE WHEN suspended=1 AND suspended_at IS NOT NULL THEN suspended_at ELSE ? END WHERE id=?").bind(why,now(),t.id).run();
    if(!t.suspended)await notifyNow(env,t.id,"Account suspended","Your DigiFlix account was suspended. Reason: "+why+". You can still view your listings and contact Support.","#/suspended").catch(()=>{});
    await card("🚫 "+t.name+" ("+roleW+") was suspended by DigiFlix. Reason: "+why);await audit(env,u.id,"oc.suspend",t.id,{conv:cv.id,reason:why});return J({ok:true})}
   if(act==="unsuspend"&&!t.suspended&&t.cv_sus_at){/* v16.33: cancel a pending one-strike suspension before it lands */await cvClear(env,t.id,"cancelled");await card("✅ DigiFlix cancelled the suspension warning — "+t.name+" ("+roleW+") is active again.");await audit(env,u.id,"oc.cv_cancel",t.id,{conv:cv.id});return J({ok:true,cancelled:true})}
   if(act==="unsuspend"){if(!t.suspended)bad("This account is not suspended");await susPinRestore(env,t.id);await env.DB.prepare("UPDATE users SET suspended=0,suspend_reason=NULL,suspended_at=NULL,cv_sus_at=NULL WHERE id=?").bind(t.id).run();await cvClear(env,t.id,"unsuspended");
    await env.DB.prepare("UPDATE mod_flags SET status='unsuspended',reviewed=1,resolved_by=?,updated_at=?,note='Unsuspended by admin' WHERE user_id=? AND status='suspended'").bind(u.id,now(),t.id).run().catch(()=>{});
    await notifyNow(env,t.id,"Account restored","Your DigiFlix account is active again. Everything works as before.","#/").catch(()=>{});
    await card("✅ "+t.name+" ("+roleW+") is active again — the suspension was removed by DigiFlix.");await audit(env,u.id,"oc.unsuspend",t.id,{conv:cv.id});return J({ok:true})}
   bad("Unknown action")}
  /* "+" → Message a user: open (or create) that user's support chat */
  if(b==="dm"&&M==="POST"){const x=await body();const t=await env.DB.prepare("SELECT id,name,deleted_at FROM users WHERE id=?").bind(str(x.user_id,40)).first();if(!t||t.deleted_at)nf("User not found");if(t.id===u.id)bad("That's your own account");
   let cv=await env.DB.prepare("SELECT * FROM convs WHERE kind='support' AND buyer_id=?").bind(t.id).first();
   if(!cv){const r=await env.DB.prepare("INSERT INTO convs(kind,buyer_id,created_at,last_at,last_text) VALUES('support',?,?,?,?)").bind(t.id,now(),now(),"Support chat").run();cv={id:r.meta.last_row_id};await sysMsg(env,cv.id,"👋 Hi! This is DigiFlix Support. Tell us how we can help — a team member will reply here.")}
   return J({conv_id:cv.id})}
  if(b==="users"&&M==="GET"){const q=str(url.searchParams.get("q"),60).toLowerCase().trim();if(q.length<2)return J({users:[]});const like="%"+q+"%";
   const r=await env.DB.prepare("SELECT id,name,email,avatar,role,suspended,kyc_status FROM users WHERE deleted_at IS NULL AND (lower(name) LIKE ? OR lower(email) LIKE ? OR lower(id) LIKE ?) ORDER BY last_seen DESC LIMIT 20").bind(like,like,like).all();
   return J({users:r.results.map(x=>({id:x.id,name:x.name,email:x.email,avatar:x.avatar,staff:x.role==="owner"||x.role==="agent",suspended:!!x.suspended,kyc:x.kyc_status==="approved"}))})}
  /* Support inbox: every ticket raised by every user + every support chat */
  if(b==="tickets"&&!c&&M==="GET"){const r=await env.DB.prepare(`SELECT m.id,m.conv_id,m.body,m.raw,m.created_at,c.buyer_id uid,us.name,us.email,us.avatar,us.suspended,ts.status tst,ts.at tat,
    (SELECT count(*) FROM messages x WHERE x.conv_id=m.conv_id AND x.id>m.id AND x.sender_id!=c.buyer_id AND COALESCE(x.system,0)=0) reps
    FROM messages m JOIN convs c ON c.id=m.conv_id AND c.kind='support' LEFT JOIN users us ON us.id=c.buyer_id LEFT JOIN ticket_state ts ON ts.msg_id=m.id
    WHERE m.sender_id=c.buyer_id AND (m.body LIKE '🎫 Ticket%' OR m.raw LIKE '🎫 Ticket%') ORDER BY m.id DESC LIMIT 400`).all();
   /* v16.40: each ticket's own thread (tagged "Re: T-<id>" replies) decides Pending / Replied — the same reading the user's "My tickets" uses */
   const PT={};try{const cm=(await env.DB.prepare(`SELECT m.id,m.conv_id,m.sender_id,CASE WHEN m.sender_id=c.buyer_id AND COALESCE(m.body,'')='' THEN m.raw ELSE m.body END body,COALESCE(m.system,0) sys,COALESCE(m.flagged,0) flagged,m.viol,m.img,m.created_at,c.buyer_id cb,COALESCE(us.suspended,0) csus
     FROM messages m JOIN convs c ON c.id=m.conv_id LEFT JOIN users us ON us.id=c.buyer_id WHERE c.kind='support' AND m.conv_id IN (SELECT DISTINCT m2.conv_id FROM messages m2 JOIN convs c2 ON c2.id=m2.conv_id AND c2.kind='support' WHERE m2.sender_id=c2.buyer_id AND (m2.body LIKE '🎫 Ticket%' OR m2.raw LIKE '🎫 Ticket%')) ORDER BY m.id LIMIT 20000`).all()).results;
    const stx=(await env.DB.prepare("SELECT msg_id,status FROM ticket_state").all()).results;const ST={};for(const z of stx)ST[z.msg_id]=z.status;
    const byU={};for(const m of cm)(byU[m.cb]=byU[m.cb]||{sus:!!m.csus,ms:[]}).ms.push(m);
    for(const k in byU)for(const o of tkParse(byU[k].ms,k,ST,byU[k].sus))PT[o.id]=o}catch(e){console.log("tkParse",e&&e.message)}
   const tk=r.results.map(x=>{const txt=String(x.body&&x.body.startsWith("🎫")?x.body:x.raw||"");const lines=txt.split("\n");const h=lines[0].replace("🎫 Ticket","").replace(/^\s*·\s*/,"");
    const P=PT[x.id]||{};const status=x.tst==="closed"?"closed":P.status||(x.reps>0?"replied":"open");
    return {id:x.id,no:"T-"+x.id,conv_id:x.conv_id,user:{id:x.uid,name:x.name||"User",email:x.email,avatar:x.avatar,suspended:!!x.suspended},category:h.split(" · ")[0]||"Other",deal:(h.match(/Deal: ([^·]+)/)||[])[1]||"",text:lines.slice(1).join("\n"),at:x.created_at,status,closed_at:x.tst==="closed"?x.tat:null,replies:P.replies!=null?P.replies:(x.reps||0),thread:P.thread||[],waiting:!!P.waiting&&status!=="closed",flag:P.flag||null,att:P.att||null}});
   const ord={open:0,replied:1,closed:2};tk.sort((p,q)=>ord[p.status]-ord[q.status]||q.at-p.at);
   const th=(await env.DB.prepare(`SELECT c.id,c.buyer_id,c.last_at,c.last_text,us.name,us.avatar,us.suspended,(SELECT sender_id FROM messages m WHERE m.conv_id=c.id AND (COALESCE(m.system,0)=0 OR m.body LIKE '🎫 Ticket T-% closed by%') ORDER BY m.id DESC LIMIT 1) lsnd,
    (SELECT count(*) FROM messages m WHERE m.conv_id=c.id AND COALESCE(m.system,0)=0 AND m.sender_id=c.buyer_id) n FROM convs c LEFT JOIN users us ON us.id=c.buyer_id WHERE c.kind='support' ORDER BY c.last_at DESC LIMIT 300`).all()).results
    .filter(x=>x.n>0).map(x=>({id:x.id,user:{id:x.buyer_id,name:x.name||"User",avatar:x.avatar,suspended:!!x.suspended},last_at:x.last_at,last_text:x.last_text,waiting:x.lsnd===x.buyer_id,mine:x.buyer_id===u.id}));
   const cnt={total:tk.length,open:tk.filter(t=>t.status==="open").length,replied:tk.filter(t=>t.status==="replied").length,closed:tk.filter(t=>t.status==="closed").length,threads:th.length,waiting:th.filter(t=>t.waiting).length};
   return J({tickets:tk,threads:th,counts:cnt})}
  if(b==="tickets"&&c&&M==="POST"){const m=await env.DB.prepare("SELECT m.*,c.buyer_id uid,c.kind ck FROM messages m JOIN convs c ON c.id=m.conv_id WHERE m.id=?").bind(int(c)).first();if(!m||m.ck!=="support"||m.sender_id!==m.uid)nf("Ticket not found");
   const cv=await env.DB.prepare("SELECT * FROM convs WHERE id=?").bind(m.conv_id).first();const x=await body();const no="T-"+m.id;
   if(x.action==="reply"){await rate(env,"ocmsg:"+u.id,60,60000);const t=str(x.body,2000).trim();if(!t)bad("Type a reply");
    const r=await env.DB.prepare("INSERT INTO messages(conv_id,sender_id,body,flagged,system,created_at) VALUES(?,?,?,0,0,?)").bind(cv.id,u.id,"Re: "+no+" · "+t,now()).run();
    await env.DB.prepare("UPDATE convs SET last_at=?,last_text=? WHERE id=?").bind(now(),("Re: "+no+" · "+t).slice(0,120),cv.id).run();
    await env.DB.prepare("INSERT INTO conv_reads(conv_id,user_id,last_id) VALUES(?,?,?) ON CONFLICT(conv_id,user_id) DO UPDATE SET last_id=max(last_id,excluded.last_id)").bind(cv.id,u.id,r.meta.last_row_id).run();
    bg(env,chatNotify(env,cv,u,r.meta.last_row_id,"Re: "+no+" · "+t,true).catch(e=>console.log("chatNotify",e&&e.stack||e)));await audit(env,u.id,"oc.ticket_reply",m.id);return J({ok:true,id:r.meta.last_row_id})}
   if(x.action==="close"||x.action==="reopen"){const st=x.action==="close"?"closed":"open";
    await env.DB.prepare("INSERT INTO ticket_state(msg_id,user_id,status,at,by_id) VALUES(?,?,?,?,?) ON CONFLICT(msg_id) DO UPDATE SET status=excluded.status,at=excluded.at,by_id=excluded.by_id").bind(m.id,m.uid,st,now(),u.id).run();
    await sysMsg(env,cv.id,"🎫 Ticket "+no+(st==="closed"?" closed":" reopened")+" by DigiFlix Support");
    await notifyNow(env,m.uid,st==="closed"?"Ticket closed":"Ticket reopened","Your support ticket "+no+(st==="closed"?" was closed. Message Support any time if you need more help.":" is open again."),"#/support").catch(()=>{});
    await audit(env,u.id,"oc.ticket_"+x.action,m.id);return J({ok:true,status:st})}
   bad("Unknown action")}
  nf()}
 if(a==="convs"&&!b&&M==="GET"){need();const r=await env.DB.prepare(`SELECT c.*,l.title ltitle,l.logo llogo,l.platform lpf,ub.name bname,ub.avatar bav,us.name sname,us.avatar sav,ub.kyc_status bkyc,ub.reseller_until bres,us.kyc_status skyc,us.reseller_until sres,ub.suspended bsus,us.suspended ssus,(SELECT phase FROM deals WHERE id=c.deal_id) dphase,(SELECT type FROM deals WHERE id=c.deal_id) dtype,(SELECT m2.system FROM messages m2 WHERE m2.conv_id=c.id ORDER BY m2.id DESC LIMIT 1) lsys,
   (SELECT count(*) FROM messages m WHERE m.conv_id=c.id AND m.sender_id!=? AND m.id>COALESCE((SELECT last_id FROM conv_reads r WHERE r.conv_id=c.id AND r.user_id=?),0)) unread
   FROM convs c LEFT JOIN listings l ON l.id=c.listing_id LEFT JOIN users ub ON ub.id=c.buyer_id LEFT JOIN users us ON us.id=c.seller_id
   WHERE c.buyer_id=? OR c.seller_id=? OR c.deal_id IN (SELECT id FROM deals WHERE agent_id=?) ORDER BY c.last_at DESC LIMIT 200`).bind(u.id,u.id,u.id,u.id,u.id).all();
  return J({convs:r.results.filter(c=>!u._susOK||c.kind==="support").map(c=>convOut(c,u))})}/* v16.19: a suspended account sees only its support chat */

 /* v16.44: payment pulse — a tiny read every few seconds so the owner hears a chime the moment a buyer submits a payment (any payment, or a wallet-paid deal)
    and a seller hears it when a payment on his deal is submitted or the deal gets paid. Only ids / times, nothing personal. */
 if(a==="pulse"&&!b&&M==="GET"){need();const st=isStaff(u);
  const [sp,sd,ap,aw]=await env.DB.batch([
   env.DB.prepare("SELECT COALESCE(max(p.id),0) v FROM payments p JOIN deals d ON d.id=p.ref_id WHERE p.purpose='deal' AND d.seller_id=?").bind(u.id),
   env.DB.prepare("SELECT COALESCE(max(paid_at),0) v FROM deals WHERE seller_id=?").bind(u.id),
   env.DB.prepare(st?"SELECT COALESCE(max(id),0) v FROM payments":"SELECT 0 v"),
   env.DB.prepare(st?"SELECT COALESCE(max(d.paid_at),0) v FROM deals d WHERE d.paid_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.purpose='deal' AND p.ref_id=d.id AND p.status='approved')":"SELECT 0 v")]);
  const v=r=>Number(r&&r.results&&r.results[0]&&r.results[0].v)||0;
  /* v16.44 (Arbaaz 3:19 AM): the person's newest approved / rejected payment — the page shows "Payment verified" / "verify nahi hua" at once, without a refresh */
  const lp=await env.DB.prepare("SELECT id,status,amount,utr,purpose,ref_id,reason,reviewed_at FROM payments WHERE user_id=? AND status IN ('approved','rejected') AND reviewed_at IS NOT NULL ORDER BY reviewed_at DESC LIMIT 1").bind(u.id).first().catch(()=>null);
  const me=lp?{id:lp.id,st:lp.status,amt:lp.amount,utr:lp.utr,pu:lp.purpose,dno:lp.purpose==="deal"&&lp.ref_id?dealNo(lp.ref_id):null,ref:lp.ref_id,why:lp.status==="rejected"?(lp.reason||null):null,at:lp.reviewed_at}:null;
  return J({s:{p:v(sp),d:v(sd)},me,...(st?{a:{p:v(ap),w:v(aw)}}:{})})}

 /* ===== v16.13 notifications API ===== */
 if(a==="push"&&b==="key"&&M==="GET"){const v=await vapid(env);return J({key:v.pub})}
 if(a==="push"&&b==="subscribe"&&M==="POST"){need();const x=await body();const ep=str(x.endpoint,800);if(!/^https:\/\//.test(ep))bad("Bad subscription");
  await env.DB.prepare("DELETE FROM push_subs WHERE endpoint=?").bind(ep).run();await env.DB.prepare("INSERT INTO push_subs(user_id,endpoint,p256dh,auth,ua,created_at) VALUES(?,?,?,?,?,?)").bind(u.id,ep,str(x.keys&&x.keys.p256dh,200),str(x.keys&&x.keys.auth,100),str(req.headers.get("user-agent"),160),now()).run();
  const ns=nsOf(u);ns.push=true;await env.DB.prepare("UPDATE users SET nset=? WHERE id=?").bind(JSON.stringify(ns),u.id).run();return J({ok:true})}
 if(a==="push"&&b==="unsubscribe"&&M==="POST"){need();const x=await body();if(x.endpoint)await env.DB.prepare("DELETE FROM push_subs WHERE endpoint=? AND user_id=?").bind(str(x.endpoint,800),u.id).run();if(x.all){await env.DB.prepare("DELETE FROM push_subs WHERE user_id=?").bind(u.id).run();const ns=nsOf(u);ns.push=false;await env.DB.prepare("UPDATE users SET nset=? WHERE id=?").bind(JSON.stringify(ns),u.id).run()}return J({ok:true})}
 if(a==="push"&&b==="test"&&M==="POST"){need();await rate(env,"pushtest:"+u.id,5,600000);const r=await pushUser(env,u.id,{title:"DigiFlix notifications are on ✅",body:"You'll get new messages, deal updates and listing alerts here.",url:ORIGIN+"/#/notif-settings",tag:"test"});return J({ok:true,...r})}
 if(a==="push"&&b==="latest"&&M==="GET"){if(!u)return J({title:"DigiFlix",body:"You have a new update",url:"/#/notifications"});const r=await env.DB.prepare("SELECT title,body,url,tag,at FROM push_last WHERE user_id=?").bind(u.id).first();if(r&&r.title==="⚠️ Warning in your chat")r.silent=true;/* v16.35: the other side of a contact warning is told silently (no alarm / vibration) */return J(r||{title:"DigiFlix",body:"You have a new update",url:"/#/notifications"})}
 if(a==="notif"&&b==="prefs"&&M==="GET"){need();const n=await ncfg(env);const P_=NPUB(n);const subs=(await env.DB.prepare("SELECT count(*) n FROM push_subs WHERE user_id=?").bind(u.id).first()).n;
  const r=await env.DB.prepare("SELECT lalert,tg_chat FROM users WHERE id=?").bind(u.id).first();let la={};try{la=JSON.parse(r&&r.lalert||"{}")}catch(e){}
  return J({nset:nsOf(u),lalert:la,email:u.email,push:{subs,ready:true},tg:{linked:!!(r&&r.tg_chat),bot:P_.tg_ok?P_.tg_bot:null},email_ready:P_.email_on})}
 if(a==="notif"&&b==="prefs"&&M==="POST"){need();const x=await body();
  if(x.nset&&typeof x.nset==="object"){const o=nsOf(u);for(const k of Object.keys(o))if(k in x.nset)o[k]=!!x.nset[k];await env.DB.prepare("UPDATE users SET nset=? WHERE id=?").bind(JSON.stringify(o),u.id).run();u={...u,nset:JSON.stringify(o)}}
  if(x.lalert&&typeof x.lalert==="object"){const L=x.lalert;const nv=v=>v===""||v==null?"":Math.max(0,Number(v)||0);const o={on:!!L.on,platforms:(Array.isArray(L.platforms)?L.platforms:[]).filter(p=>["YouTube","Facebook","Telegram"].includes(p)),cat:["all","mon","non"].includes(L.cat)?L.cat:"all",seller:L.seller==="verified"?"verified":"all",
    subs_from:nv(L.subs_from),subs_to:nv(L.subs_to),price_from:nv(L.price_from),price_to:nv(L.price_to),inc_from:nv(L.inc_from),inc_to:nv(L.inc_to),at:now()};await env.DB.prepare("UPDATE users SET lalert=? WHERE id=?").bind(JSON.stringify(o),u.id).run()}
  return J({ok:true,nset:nsOf(u)})}
 if(a==="tg"&&b==="link"&&M==="POST"){need();const n=await ncfg(env);if(!(n.tg_token&&n.tg_bot))return J({no_bot:true,error:"Telegram bot not set up yet"});await rate(env,"tglink:"+u.id,10,3600000);
  const tk="DFX"+[...crypto.getRandomValues(new Uint8Array(5))].map(x=>"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[x%32]).join("");await env.DB.prepare("UPDATE users SET tg_token=? WHERE id=?").bind(tk,u.id).run();
  return J({token:tk,bot:n.tg_bot,url:"https://t.me/"+n.tg_bot+"?start="+tk})}
 if(a==="tg"&&b==="unlink"&&M==="POST"){need();await env.DB.prepare("UPDATE users SET tg_chat=NULL,tg_token=NULL WHERE id=?").bind(u.id).run();return J({ok:true})}
 if(a==="tg"&&b==="hook"&&M==="POST"){const n=await ncfg(env);if(!n.tg_token||!n.tg_secret||c!==n.tg_secret)return J({ok:false},403);const x=await body();const m=x.message||x.edited_message||{};const chat=m.chat&&m.chat.id;const t=String(m.text||"");
  const k=(t.match(/DFX[A-Z0-9]{5}/)||[])[0];if(chat&&k){const tu=await env.DB.prepare("SELECT id,name FROM users WHERE tg_token=?").bind(k).first();if(tu){await env.DB.prepare("UPDATE users SET tg_chat=?,tg_token=NULL WHERE id=?").bind(String(chat),tu.id).run();await tgSend(env,chat,"✅ Linked to DigiFlix ("+tu.name+"). You'll get your DigiFlix notifications here.")}else await tgSend(env,chat,"This linking token is not valid any more. Generate a new one in DigiFlix → Notification Settings.")}
  else if(chat)await tgSend(env,chat,"Hi! To link this chat, open DigiFlix → Notification Settings → Telegram → Generate Linking Token and send the token here.");return J({ok:true})}
 if(a==="convs"&&!b&&M==="POST"){needActive();const x=await body();
  if(x.kind==="support"){let c=await env.DB.prepare("SELECT * FROM convs WHERE kind='support' AND buyer_id=?").bind(u.id).first();
   if(!c){const r=await env.DB.prepare("INSERT INTO convs(kind,buyer_id,created_at,last_at,last_text) VALUES('support',?,?,?,?)").bind(u.id,now(),now(),"Support chat").run();c={id:r.meta.last_row_id};await sysMsg(env,c.id,"👋 Hi! This is DigiFlix Support. Tell us how we can help — a team member will reply here.")}
   return J({conv_id:c.id})}
  /* v16.47: sample listings never start a chat or a deal */if(/^DEMO\d/i.test(String(x.listing_id||""))||Number(x.listing_id)<0)bad(DEMO_MSG,{code:"demo_listing"});const l=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(x.listing_id)).first();if(!l||l.status!=="active")nf("Listing not available");if(l.seller_id===u.id)bad("This is your own listing");
  /* v16.19: "Contact Seller" is closed for a suspended seller */if(!isStaff(u)&&await sellerSuspended(env,l.seller_id))deny(SELLER_SUS);
  const c=await convFor(env,l,u.id);
  /* v16.17 (Arbaaz 12:42/12:45 PM): the buyer's first chat on a listing sends a short automatic hello (title only, no price) — once per conversation, only while it has no messages */
  let auto=false;try{auto=await autoHello(env,c,l,u)}catch(e){console.log("autoHello",e&&e.stack||e)}
  return J({conv_id:c.id,auto_sent:auto})}
 if(a==="convs"&&b&&c==="messages"&&M==="GET"){need();const cv=await env.DB.prepare("SELECT * FROM convs WHERE id=?").bind(int(b)).first();if(!(await canSeeConv(env,u,cv)))deny();
  const after=int(url.searchParams.get("after"));const r=await env.DB.prepare("SELECT m.*,us.name sname,us.role srole FROM messages m LEFT JOIN users us ON us.id=m.sender_id WHERE conv_id=? AND m.id>? ORDER BY m.id ASC LIMIT 300").bind(cv.id,after).all();
  const part=cv.buyer_id===u.id||cv.seller_id===u.id||(u.role==="agent")||isOwner(u);/* v16.21: the owner's read mark drives the owner Chats unread count */
  if(r.results.length&&part){const last=r.results[r.results.length-1].id;await env.DB.prepare("INSERT INTO conv_reads(conv_id,user_id,last_id) VALUES(?,?,?) ON CONFLICT(conv_id,user_id) DO UPDATE SET last_id=max(last_id,excluded.last_id)").bind(cv.id,u.id,last).run()}
  const head=after?null:await convHead(env,cv,u);
  /* v16.10: a buyer / seller message with contact details (new ones are stored flagged; older ones are detected here, read-only) is
     returned as a Security Alert only — no text, no photo. The original is returned only to the owner, and only with ?admin=1 (Admin → Violations). */
  const adm=isOwner(u)&&url.searchParams.get("admin")==="1";const imgU=m=>m.img?"/api/convs/"+cv.id+"/img/"+String(m.img).split("/").pop():undefined;
  /* v16.12: pieces of a number split over several messages are dropped for everyone but the owner (one Security Alert card stands for them); a poll also returns
     recently hidden older messages ("masked") so a screen that already drew a piece removes it */
  let masked;if(after){const mk=(await env.DB.prepare("SELECT id,flagged FROM messages WHERE conv_id=? AND id<=? AND flagged=2 AND created_at>?").bind(cv.id,after,now()-900000).all().catch(()=>({results:[]}))).results;if(mk.length)masked=mk.map(x=>({id:x.id,drop:true}))}
  /* v16.24 (Arbaaz 6:29 AM): WhatsApp-style presence of the OTHER buyer/seller in a listing/deal chat — online (app open in the last 60 s), typing… (key press in this chat < 6 s ago) or last seen (minute). Nothing for support chats or staff/owner. */
  let pres,seen,seen2;if(cv.kind!=="support"&&(cv.buyer_id===u.id||cv.seller_id===u.id)){const oid=cv.buyer_id===u.id?cv.seller_id:cv.buyer_id;if(oid){try{const [pu,pt,pr]=await env.DB.batch([env.DB.prepare("SELECT last_seen,role FROM users WHERE id=? AND deleted_at IS NULL").bind(oid),env.DB.prepare("SELECT at FROM conv_typing WHERE conv_id=? AND user_id=? AND at>?").bind(cv.id,oid,now()-6000),env.DB.prepare("SELECT last_id FROM conv_reads WHERE conv_id=? AND user_id=?").bind(cv.id,oid)]);const x=pu.results[0];
   /* v16.25 (Arbaaz 7:32 AM): WhatsApp-style ticks — "seen" = the other buyer/seller's own read mark in this chat (conv_reads, moved when they open/view it) */seen=pr.results[0]?Number(pr.results[0].last_id||0):0;
   if(x&&x.role!=="owner"&&x.role!=="agent"){const ls=Number(x.last_seen||0);pres={online:ls>0&&now()-ls<60000,typing:!!pt.results[0],last_seen:ls?Math.floor(ls/60000)*60000:null}}}catch(e){}}}
  /* v16.25: the owner opening a buyer↔seller chat sees which buyer/seller messages were seen (owner only) */
  else if(cv.kind!=="support"&&isOwner(u)&&(cv.buyer_id||cv.seller_id)){try{const rs=(await env.DB.prepare("SELECT user_id,last_id FROM conv_reads WHERE conv_id=? AND user_id IN (?,?)").bind(cv.id,cv.buyer_id||"",cv.seller_id||"").all()).results;seen2={b:0,s:0};for(const x of rs){if(x.user_id===cv.buyer_id)seen2.b=Number(x.last_id||0);if(x.user_id===cv.seller_id)seen2.s=Number(x.last_id||0)}}catch(e){}}
  /* v16.33: one-strike warning cards carry the live state of the warned account (pending → countdown, suspended, or cleared by the admin) */
  const cvS={};{const ids=[...new Set(r.results.filter(m=>m.okind==="cvwarn").map(m=>{try{return JSON.parse(m.raw||"{}").uid}catch(e){return null}}).filter(Boolean))];if(ids.length){try{const q=(await env.DB.prepare("SELECT id,suspended,cv_sus_at FROM users WHERE id IN ("+ids.map(()=>"?").join(",")+")").bind(...ids).all()).results;for(const x of q)cvS[x.id]=x}catch(e){}}}
  /* v16.36: each one-strike card is linked to the blocked message it belongs to, so the chat shows ONE red Security Alert card per violation */
  const cvM={};{const sids=r.results.filter(m=>m.okind==="cvwarn").map(m=>m.id);if(sids.length){try{const q=(await env.DB.prepare("SELECT sysmsg_id,msg_id FROM cv_warn WHERE sysmsg_id IN ("+sids.map(()=>"?").join(",")+")").bind(...sids).all()).results;for(const x of q)cvM[x.sysmsg_id]=x.msg_id}catch(e){}}}
  return J({head,masked,pres,seen,seen2,messages:r.results.filter(m=>!(m.flagged===2&&!adm)).map(m=>{m=tkOld(cv,m);const snd=m.system?"system":m.sender_id===cv.buyer_id?"buyer":m.sender_id===cv.seller_id?"seller":(m.srole==="owner"||m.srole==="agent")?"staff":"other";
    /* v16.21: Owner Message (red tick, never filtered) and owner warning cards */
    if(m.okind==="cvwarn"){let j={};try{j=JSON.parse(m.raw||"{}")}catch(e){}const x=cvS[j.uid]||{};return {id:m.id,mine:false,sender:"system",cvwarn:true,system:true,name:"DigiFlix",body:m.body,target:{name:j.name||"User",role:j.role||"",me:j.uid===u.id},suspend_at:Number(x.cv_sus_at||j.at||0),state:x.suspended?"suspended":x.cv_sus_at?"pending":"cleared",mins:j.mins!=null?Number(j.mins):10,instant:j.mins===0,msg_id:cvM[m.id]!=null?Number(cvM[m.id]):null,flagged:false,at:m.created_at}}
    if(m.okind==="owner")return {id:m.id,mine:m.sender_id===u.id,sender:"owner",owner:true,name:"DigiFlix",body:m.body,flagged:false,system:false,at:m.created_at};
    if(m.okind==="warn")return {id:m.id,mine:false,sender:"system",warn:true,name:"DigiFlix",body:m.body,flagged:false,system:true,at:m.created_at};
   if((snd==="buyer"||snd==="seller")&&chatHidden(m)&&!tkShown(cv,m)||snd==="staff"&&m.flagged)return {id:m.id,mine:m.sender_id===u.id,sender:snd,name:snd==="staff"?"DigiFlix":m.sname,body:"",alert:true,rule:m.viol||chatRule(chatFind(m.raw||m.body)),flagged:true,system:false,at:m.created_at,raw:adm?(m.raw||m.body):undefined,img:adm?imgU(m):undefined,uid:adm?m.sender_id:undefined};
   return {id:m.id,mine:m.sender_id===u.id,sender:snd,name:m.system?"DigiFlix":snd==="staff"?"DigiFlix":m.sname,body:m.body,img:imgU(m),raw:isOwner(u)&&m.flagged?m.raw:undefined,flagged:!!m.flagged,system:!!m.system,at:m.created_at}})})}
 /* v16.24: "typing…" ping from the chat box (debounced in the app, ~1 per 2.5 s while typing) — buyer/seller of the chat only; stores just the time */
 if(a==="convs"&&b&&c==="typing"&&M==="POST"){need();const cv=await env.DB.prepare("SELECT id,buyer_id,seller_id,kind FROM convs WHERE id=?").bind(int(b)).first();if(!cv||cv.kind==="support"||!(cv.buyer_id===u.id||cv.seller_id===u.id))return J({ok:false});
  await env.DB.prepare("INSERT INTO conv_typing(conv_id,user_id,at) VALUES(?,?,?) ON CONFLICT(conv_id,user_id) DO UPDATE SET at=excluded.at").bind(cv.id,u.id,now()).run();return J({ok:true})}
 /* v16.24: app-open heartbeat (every ~25 s while the app is on screen) — currentUser() already moved last_seen */
 if(a==="presence"&&!b&&M==="POST"){need();return J({ok:true})}
 /* v16.8 (Arbaaz, OmniFluxs ref): chat ⋮ menu — Invite Escrow Agent / Report Chat */
 if(a==="convs"&&b&&c==="invite-agent"&&M==="POST"){needActive();const cv=await env.DB.prepare("SELECT * FROM convs WHERE id=?").bind(int(b)).first();if(!cv||!(cv.buyer_id===u.id||cv.seller_id===u.id))deny();
  await rate(env,"invagent:"+u.id+":"+cv.id,1,600000);
  await env.DB.prepare("INSERT INTO messages(conv_id,sender_id,body,flagged,system,created_at) VALUES(?,?,?,0,1,?)").bind(cv.id,null,"🛡 "+u.name+" invited the DigiFlix Escrow Agent to this chat. An agent will join and help here soon.",now()).run();
  await env.DB.prepare("UPDATE convs SET last_at=?,last_text=? WHERE id=?").bind(now(),"🛡 Escrow Agent invited",cv.id).run();
  await notifyStaff(env,"Escrow agent requested",u.name+" asked for an escrow agent in chat C-"+cv.id,cv.deal_id?"#/deal/"+cv.deal_id:"#/admin/chats",["owner","agent"]);await audit(env,u.id,"chat.invite_agent",cv.id);return J({ok:true})}
 if(a==="convs"&&b&&c==="report"&&M==="POST"){needActive();const cv=await env.DB.prepare("SELECT * FROM convs WHERE id=?").bind(int(b)).first();if(!cv||!(cv.buyer_id===u.id||cv.seller_id===u.id))deny();
  await rate(env,"repchat:"+u.id,10,3600000);const x=await body();const why=str(x.reason,500).trim();if(why.length<3)bad("Tell us what is wrong in this chat");
  await notifyStaff(env,"Chat reported","C-"+cv.id+" — "+why+" (by "+u.name+")",cv.deal_id?"#/deal/"+cv.deal_id:"#/admin/chats",["owner","agent"]);await audit(env,u.id,"chat.report",cv.id,{why});return J({ok:true})}
 if(a==="convs"&&b&&c==="messages"&&M==="POST"){needActive();const cv=await env.DB.prepare("SELECT * FROM convs WHERE id=?").bind(int(b)).first();if(!(await canSeeConv(env,u,cv)))deny();
  const part=cv.buyer_id===u.id||cv.seller_id===u.id||isStaff(u)&&(cv.kind==="support"||cv.deal_id);if(!part)deny("Read-only");
  /* v16.19: a listing chat with a suspended user is closed (deal chats stay open for the escrow team) */if(!isStaff(u)&&cv.kind!=="support"&&!cv.deal_id&&await sellerSuspended(env,cv.buyer_id===u.id?cv.seller_id:cv.buyer_id))deny("This user is suspended — this chat is closed.");
  await rate(env,"msg:"+u.id,40,60000);const x=await body();const t=await escMask(env,str(x.body,1500));if(!t)bad("Type a message");
  /* v16.10: buyer / seller messages are always screened (also when the account is staff); a hit is never shown — only the Security Alert card */
  const isP=cv.buyer_id===u.id||cv.seller_id===u.id;
  if(isP)bg(env,env.DB.prepare("DELETE FROM conv_typing WHERE conv_id=? AND user_id=?").bind(cv.id,u.id).run());/* v16.24: sent → no longer "typing…" */
  /* v16.12: everyone is screened (admins / escrow agents too); an escrow agent may still write an email address (escrow Gmail for the invite) */
  /* v16.40: a Support TICKET message (a new ticket, or "Re: T-<id> · …" on one of the person's own tickets). Inside tickets the chat contact rule
     never warns, hides or suspends: bare words ("maine koi number share nahi kiya") pass; REAL contact details (phone / email / UPI / handle) are only
     flagged to the admin (Support desk + Telegram) — the person sees nothing. The ticket goes only to DigiFlix, never to another user. */
  let TKM=null;if(cv.kind==="support"&&cv.buyer_id===u.id&&!isStaff(u)){if(/^🎫 Ticket · /.test(t))TKM={kind:"new"};else{const mm=t.match(/^Re: T-(\d+) · \S/);if(mm){const tk=await env.DB.prepare("SELECT id FROM messages WHERE id=? AND conv_id=? AND sender_id=? AND (body LIKE '🎫 Ticket%' OR raw LIKE '🎫 Ticket%')").bind(int(mm[1]),cv.id,u.id).first();if(tk)TKM={kind:"reply",tid:tk.id}}}}
  const TKF=TKM?tkFind(t):[];
  let CF=TKM?[]:chatFind(t);if(!isP&&isStaff(u))CF=CF.filter(f=>f.type!=="email");
  /* v16.12: a number or name split over 2–3 quick messages ("98765" + "43210", "whats" + "app") — joined with the same sender's last messages (3 min) and checked again */
  let joinRaw=null,joinIds=[];
  if(!CF.length&&!TKM){const pv=(await env.DB.prepare("SELECT id,body FROM messages WHERE conv_id=? AND sender_id=? AND COALESCE(system,0)=0 AND COALESCE(flagged,0)=0 AND img IS NULL AND created_at>? ORDER BY id DESC LIMIT 3").bind(cv.id,u.id,now()-180000).all()).results;
   const digity=x=>{const w=modDigits(String(x||"")).toLowerCase().replace(/[a-z\u0900-\u097f]+/g,k=>MODW[k]!=null?MODW[k]:"#");return /\d/.test(w)&&/^[\d\s\-_.|\/*,:~+()'"]*$/.test(w)};
   const shortw=x=>String(x||"").trim().split(/\s+/).length<=3;
   if(digity(t)){const parts=[];for(const p of pv){if(!digity(p.body))break;parts.unshift(p)}
    if(parts.length){const all=parts.map(p=>p.body).concat(t).join(" ");const D=modDigits(all).replace(/\D/g,"");if(/^(?:91|0)?[6-9]\d{9}$/.test(D)||D.length>=8&&parts.concat([{body:t}]).every(p=>modDigits(p.body).replace(/\D/g,"").length<=4)){joinRaw=all;joinIds=parts.map(p=>p.id)}}}
   if(!joinRaw&&shortw(t)&&pv[0]&&shortw(pv[0].body)){for(const all of [pv[0].body+" "+t,pv[0].body+t]){if(chatFind(all).length){joinRaw=pv[0].body+" ⏎ "+t;joinIds=[pv[0].id];break}}}
   if(joinRaw)CF=[{type:"phone",label:"Split over several messages",contact:true}].concat(chatFind(joinRaw.replace(/ ⏎ /g," ")))}
  const sc=CF.length?{flagged:true,body:"",rule:joinRaw?(chatRule(CF.slice(1))||"Shared contact details")+" (split over messages)":chatRule(CF)}:{flagged:false,body:t};
  if(joinIds.length)for(const id of joinIds)await env.DB.prepare("UPDATE messages SET raw=body,body='',flagged=2,viol=? WHERE id=? AND sender_id=? AND COALESCE(flagged,0)=0").bind(sc.rule,id,u.id).run();
  const tkRule=TKF.length?chatRule(TKF):null;/* v16.40: admin-only note on a ticket (flagged stays 0, so it is shown normally) */
  /* v16.41: a ticket (new or reply) may carry the photo / short video the person uploaded to /api/convs/<id>/tkfile */
  const tkAtt=TKM&&x.att&&new RegExp("^cimg/"+cv.id+"/tk-[a-z0-9]+\\.(jpg|png|webp|mp4|mov|webm)$").test(String(x.att))?String(x.att):null;
  const r=await env.DB.prepare("INSERT INTO messages(conv_id,sender_id,body,raw,flagged,viol,img,created_at) VALUES(?,?,?,?,?,?,?,?)").bind(cv.id,u.id,sc.body,sc.flagged?(joinRaw||t):null,sc.flagged?1:0,sc.rule||tkRule||null,tkAtt,now()).run();
  await env.DB.prepare("UPDATE convs SET last_at=?,last_text=? WHERE id=?").bind(now(),sc.flagged?ALERT_LAST:sc.body.slice(0,120),cv.id).run();
  await env.DB.prepare("INSERT INTO conv_reads(conv_id,user_id,last_id) VALUES(?,?,?) ON CONFLICT(conv_id,user_id) DO UPDATE SET last_id=max(last_id,excluded.last_id)").bind(cv.id,u.id,r.meta.last_row_id).run();
  let cvw=null;if(sc.flagged&&isP&&!isStaff(u))cvw=await cvStrike(env,u,cv,r.meta.last_row_id,CF);/* v16.33: one-strike rule */
 if(sc.flagged){await audit(env,u.id,"chat.flagged",cv.id,{msg:r.meta.last_row_id});if(cv.kind==="support"&&!isStaff(u))await notifyStaff(env,"Support message","from "+u.name,"#/admin/chats",["owner","agent"]);if(cv.kind==="support"&&!isStaff(u))ownerAlert(env,"support","💬 Support message\nUser: "+oaWho(u)+"\n(message mein contact details the — hide kar diya)\n\nAdmin → Chats → Support mein reply karo\n"+OA_ADM+"/chats")}
  else if(TKM){const tid=TKM.kind==="new"?r.meta.last_row_id:TKM.tid;const no="T-"+tid;const lines=t.split("\n");const head=TKM.kind==="new"?lines[0].replace(/^🎫 Ticket · /,""):"";const txt=(TKM.kind==="new"?lines.slice(1).join(" "):t.replace(/^Re: T-\d+ · /,"")).replace(/\s+/g," ").trim();
   if(tkRule)await audit(env,u.id,"ticket.contact_flag",cv.id,{msg:r.meta.last_row_id,rule:tkRule});
   await notifyStaff(env,TKM.kind==="new"?"New ticket "+no:"Ticket reply "+no,u.name+": "+txt.slice(0,80),"#/support",["owner","agent"]);
   ownerAlert(env,"support",(TKM.kind==="new"?"🎫 New ticket "+no+"\nUser: "+oaWho(u)+(head?"\nTopic: "+head:""):"💬 Ticket reply "+no+"\nUser: "+oaWho(u))+"\n“"+txt.slice(0,100)+(txt.length>100?"…":"")+"”"+(tkAtt?"\n📎 "+(/\.(mp4|mov|webm)$/.test(tkAtt)?"Video":"Photo")+" attached":"")+(tkRule?"\n⚠️ Ticket mein contact details: "+tkRule:"")+"\n\nAdmin → Support → Tickets mein reply karo\n"+SEO_ORIGIN+"/#/support")}
  else if(cv.kind==="support"&&!isStaff(u)){const recent=await env.DB.prepare("SELECT count(*) n FROM messages WHERE conv_id=? AND sender_id=? AND created_at>?").bind(cv.id,u.id,now()-600000).first();if(recent.n<=1)await notifyStaff(env,"Support message",u.name+": "+sc.body.slice(0,80),"#/admin/chats",["owner","agent"]);if(recent.n<=1)ownerAlert(env,"support","💬 Support message\nUser: "+oaWho(u)+"\n“"+String(sc.body||"").replace(/\s+/g," ").slice(0,100)+(String(sc.body||"").length>100?"…":"")+"”\n\nAdmin → Chats → Support mein reply karo\n"+OA_ADM+"/chats")}
  bg(env,chatNotify(env,cv,u,r.meta.last_row_id,sc.flagged?"":sc.body,isStaff(u)&&!isP).catch(e=>console.log("chatNotify",e&&e.stack||e)));
  return J({ok:true,id:r.meta.last_row_id,flagged:sc.flagged,alert:sc.flagged,body:sc.body,cvw})}
 /* --- deals --- */
 if(a==="deals"&&!b&&M==="POST"){needActive();await rate(env,"deal:"+u.id,15,3600000);const x=await body();/* v16.47: sample listings never start a chat or a deal */if(/^DEMO\d/i.test(String(x.listing_id||""))||Number(x.listing_id)<0)bad(DEMO_MSG,{code:"demo_listing"});const l=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(x.listing_id)).first();
  if(!l||l.status!=="active")nf("Listing not available");if(l.seller_id===u.id)bad("You can't buy your own listing");
  /* v16.19: no new deal with a suspended seller */if(await sellerSuspended(env,l.seller_id))deny(SELLER_SUS);
  const type=x.type==="fastest"?"fastest":"safest";
   /* v16.49: a buyer with an active late-cancel mark can't start a SAFEST deal (server-enforced) until he completes 2 deals */if(type==="safest"){const lk=await safestLock(env,u.id);if(lk.locked)bad(SAFEST_LOCK_MSG,{code:"safest_locked",lock:lk})}
   if(l.platform!=="YouTube"&&type==="fastest")bad("Fastest Deal is available for YouTube channels only");
  if(l.deal_pref!=="both"&&l.deal_pref!==type)bad("The seller accepts only the "+(l.deal_pref==="fastest"?"Fastest":"Safest")+" Deal for this channel");
  const ex=await env.DB.prepare(`SELECT * FROM deals WHERE listing_id=? AND ${ACTIVE_DEAL}`).bind(l.id).first();if(ex){await tickDeal(env,ex);if(ex.phase!=="cancelled"){if(ex.buyer_id===u.id)return J({deal_id:ex.id});bad("This channel is already in a deal with another buyer")}}
  const seller=await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(l.seller_id).first();const pct0=isReseller(seller)?s.fees.reseller:s.fees.escrow;
  /* v16.4: verified (KYC-approved) buyers get the escrow-fee discount; payment methods the buyer offers; buyer's Gmail captured at creation */
  const DS=publicSettings(s).deal;/* v16.11: the discount never takes the fee below half of the base fee (1% → 0.5% for verified buyers) */const disc=u.kyc_status==="approved"?Math.max(0,Math.min(pct0/2,Number(DS.verified_discount)||0)):0;const pct=Math.round((pct0-disc)*100)/100;const feeFull=Math.ceil(l.price*pct0/100);const fee=Math.ceil(l.price*pct/100);
  const pms=Array.isArray(x.pay_methods)?[...new Set(x.pay_methods.map(String))].filter(k=>DS.methods.includes(k)):[];
  let tmail=null;if(x.transfer_email){tmail=str(x.transfer_email,120).trim().toLowerCase();if(!/^[a-z0-9](?:[a-z0-9.+_-]{0,62})@gmail\.com$/.test(tmail))bad("Enter a valid Gmail, e.g. yourname@gmail.com")}
  /* v16.15: YouTube deals pay the channel price DIRECTLY to the seller (Admin → Deal settings → "YouTube direct payment", default ON) */const DIR=l.platform==="YouTube"&&type!=="fastest"&&DS.yt_direct!==false?2:0;/* v16.30 (Arbaaz 10:21 AM PT Nov 2): FASTEST always uses Pay Combined — the buyer pays the FULL amount once to DigiFlix escrow; the "YouTube direct payment" setting now applies to SAFEST deals only *//* v16.16: new deals use flow 2 (escrow takes the channel first) */
  const r=await env.DB.prepare("INSERT INTO deals(listing_id,buyer_id,seller_id,type,price,fee,fee_pct,phase,created_at,updated_at,fee_full,fee_disc,pay_methods,transfer_email,direct) VALUES(?,?,?,?,?,?,?,'awaiting_payment',?,?,?,?,?,?,?)").bind(l.id,u.id,l.seller_id,type,l.price,fee,pct,now(),now(),feeFull,disc,JSON.stringify(pms.length?pms:DS.methods),tmail,DIR).run();const did=r.meta.last_row_id;
  const cv=await convFor(env,l,u.id);await env.DB.prepare("UPDATE convs SET deal_id=? WHERE id=?").bind(did,cv.id).run();
  if(DIR)await sysMsg(env,cv.id,"🛡 Deal "+dealNo(did)+" started — YouTube direct payment: the buyer pays only the "+pct+"% escrow fee (₹"+fmtN(fee)+") to DigiFlix. The seller first gives the channel to DigiFlix Escrow (Manager → 7 days → Primary Owner). After escrow holds the channel, the buyer pays the channel price (₹"+fmtN(l.price)+") directly to the seller using the payment card in this deal. Escrow fee must be paid within 24 hours.");
  else await sysMsg(env,cv.id,"🛡 Deal "+dealNo(did)+" started — "+(type==="fastest"?"Fastest Deal: buyer pays the FULL amount ₹"+fmtN(l.price+fee)+" (price + "+pct+"% fee) once to DigiFlix Escrow (Pay Combined). Buyer: never pay the seller directly. The seller gives the channel to DigiFlix Escrow; after the 7-day holding period escrow makes the buyer Primary Owner — the deal then completes and the seller's money goes to his DigiFlix wallet instantly.":"Safest Deal: buyer pays the "+pct+"% escrow fee (₹"+fmtN(fee)+") to start. An escrow agent holds the channel for "+s.hold_days+" days before the buyer pays the seller.")+" Payment must be made within 24 hours.");
  await notify(env,l.seller_id,"New deal started",u.name+" started a "+(type==="fastest"?"Fastest":"Safest")+" Deal for "+l.title,"#/deal/"+did);ownerAlert(env,"deal","🤝 Naya deal: "+dealNo(did)+" — "+(type==="fastest"?"⚡ Fastest":"🛡 Safest")+"\nChannel: "+l.title+" ("+lid(l.id)+")\nPrice: ₹"+fmtN(l.price)+" · Fee: ₹"+fmtN(fee)+"\nBuyer: "+oaWho(u)+"\nSeller: "+oaWho(seller)+"\n(Payment abhi baaki)\n"+OA_ADM+"/deals");/* v16.34 */await audit(env,u.id,"deal.create",did,{type});
  return J({deal_id:did})}
 if(a==="deals"&&!b&&M==="GET"){need();const r=await env.DB.prepare("SELECT * FROM deals WHERE buyer_id=? OR seller_id=? OR agent_id=? ORDER BY id DESC LIMIT 100").bind(u.id,u.id,u.id).all();/* v16.43: the deals of one person are built side by side (was one after another — 5.9 s for 10 deals on a slow database link) */const out=await Promise.all(r.results.map(d=>dealOut(env,d,u)));return J({deals:out})}

 /* v16.27: YouTube Channel Monitor (Fastest YouTube deals) — real snapshots of the channel while the deal is open; buyer, seller and escrow staff can read it */
 if(a==="deals"&&b&&c==="monitor"&&M==="GET"){need();const d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(int(b)).first();if(!d)nf("Deal not found");if(![d.buyer_id,d.seller_id,d.agent_id].includes(u.id)&&!isStaff(u))deny();
  const l=await env.DB.prepare("SELECT id,platform,url,channel_id,handle,title,subs,videos,views FROM listings WHERE id=?").bind(d.listing_id).first();if(!l||l.platform!=="YouTube")return J({on:false});
  const open_=!["completed","cancelled"].includes(d.phase);let rows=(await env.DB.prepare("SELECT * FROM yt_mon WHERE deal_id=? ORDER BY id").bind(d.id).all()).results||[];
  const last=rows[rows.length-1];let err=null;
  if(open_&&(!last||now()-last.at>YTMON_EVERY)&&!(last&&now()-last.at<YTMON_MIN)){try{const sn=await ytSnap(env,l);const r=await env.DB.prepare("INSERT INTO yt_mon(deal_id,at,subs,videos,views,vids,cid,title,src) VALUES(?,?,?,?,?,?,?,?,?)").bind(d.id,now(),sn.subs,sn.videos,sn.views,JSON.stringify(sn.vids||[]),sn.cid||null,sn.title||null,sn.src).run();rows.push({id:r.meta.last_row_id,deal_id:d.id,at:now(),subs:sn.subs,videos:sn.videos,views:sn.views,vids:JSON.stringify(sn.vids||[]),cid:sn.cid,title:sn.title,src:sn.src})}catch(e){err=String(e&&e.message||e).slice(0,140)}}
  const P=r=>({at:r.at,subs:r.subs,videos:r.videos,views:r.views});const ev=[];
  for(let i=1;i<rows.length;i++){const a0=rows[i-1],a1=rows[i];const t=a1.at;
   if(a0.subs!=null&&a1.subs!=null){const dl=a1.subs-a0.subs;if(Math.abs(dl)>=Math.max(50,Math.round(a0.subs*.02)))ev.push({at:t,k:dl>0?"subs_up":"subs_down",imp:1,text:`Subscribers ${dl>0?"+":""}${dl.toLocaleString("en-IN")} (${a0.subs.toLocaleString("en-IN")} → ${a1.subs.toLocaleString("en-IN")})`})}
   if(a0.views!=null&&a1.views!=null){const dl=a1.views-a0.views;if(dl<0||dl>=Math.max(5000,Math.round(a0.views*.05)))ev.push({at:t,k:dl<0?"views_down":"views_up",imp:dl<0?1:0,text:`Total views ${dl>0?"+":""}${dl.toLocaleString("en-IN")}`})}
   if(a0.videos!=null&&a1.videos!=null&&a0.videos!==a1.videos)ev.push({at:t,k:"videos",imp:1,text:`Video count ${a0.videos} → ${a1.videos}`});
   let v0=[],v1=[];try{v0=JSON.parse(a0.vids||"[]");v1=JSON.parse(a1.vids||"[]")}catch(e){}
   if(v0.length&&v1.length){const s0=new Set(v0.map(x=>x.id)),s1=new Set(v1.map(x=>x.id));const oldest=Math.min(...v1.map(x=>Date.parse(x.p)||Infinity));
    for(const v of v1)if(!s0.has(v.id)&&(Date.parse(v.p)||0)>a0.at-86400000)ev.push({at:t,k:"new_video",imp:1,text:"New video: "+v.t,vid:v.id});
    for(const v of v0)if(!s1.has(v.id)&&(Date.parse(v.p)||0)>=oldest)ev.push({at:t,k:"video_gone",imp:1,text:"Video no longer available: "+v.t,vid:v.id})}}
  const f=rows[0],cur=rows[rows.length-1];const cid=(cur&&cur.cid)||l.channel_id||null;
  return J({on:true,active:open_,title:(cur&&cur.title)||l.title,channel_id:cid,channel_url:cid?"https://www.youtube.com/channel/"+cid:l.url,started_at:f?f.at:null,last_at:cur?cur.at:null,checks:rows.length,every_h:YTMON_EVERY/3600000,
   first:f?P(f):null,cur:cur?P(cur):null,events:ev.reverse(),important:ev.filter(e=>e.imp).length,new_videos:ev.filter(e=>e.k==="new_video").length,gone_videos:ev.filter(e=>e.k==="video_gone").length,err,src:cur?cur.src:null,listed:{subs:l.subs,videos:l.videos,views:l.views}})}
 if(a==="deals"&&b&&!c&&M==="GET"){need();const d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(int(b)).first();if(!d)nf("Deal not found");if(![d.buyer_id,d.seller_id,d.agent_id].includes(u.id)&&!isOwner(u))deny();return J({deal:await dealOut(env,d,u)})}
 if(a==="deals"&&b&&c==="act"&&M==="POST"){needActive();let d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(int(b)).first();if(!d)nf("Deal not found");await tickDeal(env,d);
  const x=await body();const act=x.action;const isB=u.id===d.buyer_id,isS=u.id===d.seller_id,isA=u.id===d.agent_id||isOwner(u);if(!isB&&!isS&&!isA)deny();
  const cv=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(d.id).first();const cid=cv&&cv.id;const ph=d.phase;
  const W=(cond,msg)=>{if(!cond)bad(msg||"That step isn't available now")};
  if(act==="pay_wallet"){W(isB&&ph==="awaiting_payment");const due=await dealDue(d);await spend(env,u.id,due,"deal_payment","deal:"+d.id,dealNo(d.id));await markDealPaid(env,d,"wallet")}
  else if(act==="access_given"){W(isS&&ph==="access");await env.DB.prepare("UPDATE deals SET access_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();await sysMsg(env,cid,"📨 Seller says the escrow agent has been added to the channel. Agent: confirm the access to start the "+s.hold_days+"-day hold.");if(d.agent_id)await notify(env,d.agent_id,"Seller added you",dealNo(d.id)+": confirm channel access.","#/deal/"+d.id)}
  else if(act==="access_ok"){W(isA&&ph==="access");const hu=now()+int(s.hold_days,7)*DAY;await env.DB.prepare("UPDATE deals SET phase='hold',hold_until=?,access_at=COALESCE(access_at,?),updated_at=? WHERE id=?").bind(hu,now(),now(),d.id).run();
   await sysMsg(env,cid,"🔒 Agent confirmed access. Holding period started — ends "+new Date(hu).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})+" IST. (YouTube allows primary-owner transfer only after 7 days.)");for(const z of [d.buyer_id,d.seller_id])await notify(env,z,"Holding period started",dealNo(d.id)+": 7-day hold is running.","#/deal/"+d.id)}
  else if(act==="end_hold"){W(isOwner(u)&&ph==="hold");await env.DB.prepare("UPDATE deals SET hold_until=? WHERE id=?").bind(now()-1,d.id).run();d.hold_until=now()-1;await tickDeal(env,d);await audit(env,u.id,"deal.end_hold",d.id)}
  else if(act==="buyer_paid"){W(isB&&ph==="payment");const ref=str(x.ref,60);if(ref.length<6)bad("Enter the payment reference (UTR / transaction ID)");await env.DB.prepare("UPDATE deals SET buyer_paid_ref=?,buyer_paid_at=?,updated_at=? WHERE id=?").bind(ref,now(),now(),d.id).run();await sysMsg(env,cid,"💸 Buyer says the channel price was paid to the seller (ref "+ref+"). Seller: check and tap “Payment received”.");await notify(env,d.seller_id,"Buyer paid you",dealNo(d.id)+": confirm you received the money.","#/deal/"+d.id)}
  else if(act==="seller_received"){W((isS||isOwner(u))&&ph==="payment"&&d.buyer_paid_at);await env.DB.prepare("UPDATE deals SET seller_got_at=?,phase='transfer',updated_at=? WHERE id=?").bind(now(),now(),d.id).run();await sysMsg(env,cid,"✅ Seller confirmed the payment. Agent: transfer primary ownership of the channel to the buyer now.");if(d.agent_id)await notify(env,d.agent_id,"Transfer ownership",dealNo(d.id)+": seller got paid — transfer the channel to the buyer.","#/deal/"+d.id)}
  else if(act==="transferred"){W(ph==="transfer"&&(d.type==="fastest"?(isS||isOwner(u)):isA));await env.DB.prepare("UPDATE deals SET transferred_at=?,updated_at=? WHERE id=?").bind(now(),now(),d.id).run();await sysMsg(env,cid,"🔑 "+(d.type==="fastest"?"Seller":"Agent")+" says the channel ownership was transferred. Buyer: check that you are the Primary Owner, then tap “I received the channel”.");await notify(env,d.buyer_id,"Channel transferred",dealNo(d.id)+": confirm you received it.","#/deal/"+d.id)}
  else if(act==="confirm"){W(isB&&ph==="transfer"&&d.transferred_at,"Wait until the channel is transferred to you");await completeDeal(env,d)}
  else if(act==="dispute"){W((isB||isS)&&ph!=="completed"&&ph!=="cancelled");const why=str(x.reason,500);if(why.length<5)bad("Tell us what went wrong");await env.DB.prepare("UPDATE deals SET dispute=?,updated_at=? WHERE id=?").bind((isB?"Buyer: ":"Seller: ")+why,now(),d.id).run();await sysMsg(env,cid,"⚠️ A problem was reported on this deal. DigiFlix staff will review it. Funds stay frozen in escrow.");await notifyStaff(env,"Deal dispute",dealNo(d.id)+": "+why,"#/admin/deals",["owner","agent"])}
  else if(act==="cancel"){if(isOwner(u)){await cancelDeal(env,d,str(x.reason,200)||"Cancelled by DigiFlix",!!x.refund,u.id)}else{/* v16.5: buyer/seller cancel. Fastest = admin only. Safest = before payment, or after the escrow fee is paid until the channel is secured
   (DigiFlix Primary Owner). Buyer cancelling within N hours of paying (Admin setting, default 24) gets the escrow fee back to the wallet; after that no refund.
   A seller cancelling after payment always refunds the buyer. Reason is required and saved on the deal. */
   W(d.type!=="fastest"||!!d.direct,"Only DigiFlix admin can cancel a Fastest deal — contact DigiFlix escrow in the deal chat");W(isB||isS);
   W(!d.dispute,"A dispute is open on this deal — DigiFlix support will decide");
   const cOk=ph==="awaiting_payment"||(["access","hold"].includes(ph)&&!d.xfer_own_at&&!d.buyer_paid_at&&!d.transferred_at)||(ph==="direct"&&!d.buyer_paid_at&&!d.seller_got_at);
   W(cOk,d.direct?"Cancel isn't available after the buyer has paid the seller — tap “Raise dispute” instead":"Cancel isn't available after the channel is secured — tap “Raise dispute” instead");
   const why=str(x.reason,200).trim();if(why.length<3)bad("Choose why you are cancelling");
   const who=isB?"buyer":"seller";let refund=false,rtxt="";
   if(d.paid_at&&ph!=="awaiting_payment"){const hrs=Number(publicSettings(await settings(env)).deal.cancel_refund_hours);const inWin=now()-d.paid_at<=hrs*3600000;
    refund=isS||inWin;rtxt=refund?"":" · escrow fee not refunded (cancelled more than "+hrs+"h after payment)"}
   /* v16.47 (Arbaaz 8:23 AM PT Nov 3): the SELLER may still cancel after DigiFlix Escrow became Primary Owner, but it costs him — one "Seller cancelled" mark that counts
      as a 1★ rating in his seller rating and shows on his profile (the owner can waive it). The channel stays with escrow (listing esc_since kept), so the next buyer's
      deal starts with escrow already holding it — no new 7-day wait. Buyer cancels and admin cancels never add a mark. */
   const late=isS&&!!(d.y_prim_at||d.y_own_at||d.xfer_prim_at||d.xfer_own_at);
   /* v16.48: a BUYER cancelling after the 7-day hold gets a "Buyer late-cancelled" mark (warning box on his profile). Seller and admin cancels never add it. */
   const lateB=isB&&buyerLate(d);
   await cancelDeal(env,d,"Cancelled by the "+who+(d.paid_at?"":" before payment")+" — "+why+rtxt+(late?" · seller rating −1★ (cancelled after DigiFlix Escrow became Primary Owner)":"")+(lateB?" · buyer late-cancel mark (cancelled after the 7-day hold)":""),refund,u.id);
   if(lateB){const br=await env.DB.prepare("INSERT OR IGNORE INTO buyer_marks(buyer_id,deal_id,kind,created_at) VALUES(?,?,'late_cancel',?)").bind(d.buyer_id,d.id,now()).run();
    if(br.meta&&br.meta.changes){await notify(env,d.buyer_id,"Deal cancelled ℹ️",dealNo(d.id)+": deal 7-din ke hold ke baad cancel hui. Agli deals mein abhi sirf Fastest (pehle poora payment escrow mein) milega — "+SAFEST_UNLOCK+" deal poori karne ke baad Safest wapas khul jayega.","#/seller/"+d.buyer_id);await audit(env,u.id,"buyer.late_cancel",d.id)}}
   if(late){const mr=await env.DB.prepare("INSERT OR IGNORE INTO seller_marks(seller_id,deal_id,kind,stars,created_at) VALUES(?,?,'late_cancel',1,?)").bind(d.seller_id,d.id,now()).run();
    if(mr.meta&&mr.meta.changes){await notify(env,d.seller_id,"Rating lowered ⚠️",dealNo(d.id)+": you cancelled after DigiFlix Escrow became Primary Owner — a 1★ “Seller cancelled” mark was added to your rating.","#/seller/"+d.seller_id);await audit(env,u.id,"seller.late_cancel",d.id)}}}}
  else if(act==="release"){W(isOwner(u)&&ph!=="completed"&&ph!=="cancelled");if(d.type==="safest"&&!d.transferred_at)await env.DB.prepare("UPDATE deals SET transferred_at=? WHERE id=?").bind(now(),d.id).run();await completeDeal(env,d);await audit(env,u.id,"deal.release",d.id)}
  else if(act==="assign"){W(isOwner(u));const ag=await env.DB.prepare("SELECT id,role FROM users WHERE id=?").bind(str(x.agent_id,40)).first();if(!ag||!isStaff(ag))bad("Pick an agent");await env.DB.prepare("UPDATE deals SET agent_id=?,updated_at=? WHERE id=?").bind(ag.id,now(),d.id).run();await sysMsg(env,cid,"👮 A DigiFlix escrow agent joined this deal.");await notify(env,ag.id,"Deal assigned",dealNo(d.id),"#/deal/"+d.id)}
  else bad("Unknown action");
  d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(d.id).first();return J({deal:await dealOut(env,d,u)})}
 /* --- payments (manual UPI/crypto/bank, reviewed by the owner) --- */
 if(a==="payments"&&!b&&M==="POST"){needActive();await rate(env,"pay:"+u.id,12,3600000);const x=await body();
  const purpose=["deposit","badge","deal"].includes(x.purpose)?x.purpose:bad("Unknown payment");const method=["upi","crypto","binance","bank","paypal","intl","card"].includes(x.method)?x.method:bad("Choose a payment method");if((method==="intl"||method==="card")&&!s.payment[method])s.payment[method]=DEFAULT_SETTINGS.payment[method];if(method==="card"&&!(s.payment.card&&/^https:\/\//.test(s.payment.card.link||"")))bad("Card payments are not available right now");
  /* v16.44: a Fastest deal's bank transfer goes to DigiFlix Escrow's own account (Admin → Bank Details (Escrow)), checked below — not the top-up bank switch */
  if(!(purpose==="deal"&&method==="bank")&&(!s.payment[method]||(!s.payment[method].on&&method!=="upi")))bad("This payment method is not available right now");
  let amount=int(x.amount);let ref=null;let fb=false;
  if(purpose==="badge"){amount=int(s.badge.price)}
  if(purpose==="deal"){const d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(int(x.ref_id)).first();if(!d||d.buyer_id!==u.id)nf("Deal not found");if(d.phase!=="awaiting_payment")bad("This deal is already paid");
   fb=FASTBANK(d);if(fb){if(method!=="bank"||x.qid)bad("Fastest Deal ka payment sirf Bank Transfer (DigiFlix Escrow account) ya DigiFlix Wallet se hota hai — UPI QR se nahi.",{code:"fast_bank_only"});
    if(!EBANK(s).set)bad("Bank details abhi set nahi hain — Support se contact karein",{code:"ebank_unset"});
    const pp=await env.DB.prepare("SELECT id FROM payments WHERE purpose='deal' AND ref_id=? AND status='pending'").bind(d.id).first();if(pp)bad("Payment pehle hi submit ho chuka hai — DigiFlix verify kar raha hai.")}
   else if(method==="bank"&&!(s.payment.bank&&s.payment.bank.on))bad("This payment method is not available right now");
   amount=await dealDue(d);ref=d.id}
  if(purpose==="deposit"&&amount<int(s.min_deposit,100))bad("Minimum deposit is ₹"+fmtN(s.min_deposit));
  /* v16.10: a payment from the QR page carries its QR id — refused once that QR has expired */
  let qs=null;if(x.qid){qs=await env.DB.prepare("SELECT * FROM qr_sessions WHERE id=? AND user_id=?").bind(str(x.qid,40),u.id).first();if(!qs)bad("QR not found — generate a new QR");
   if(qs.payment_id)bad("This QR was already used — generate a new QR");if(now()>qs.expires_at+QRCFG(s).grace_sec*1000)bad("QR expired — money will not be added. Generate a new QR and pay again.",{code:"qr_expired"});
   if(qs.purpose!==purpose||(purpose==="deal"&&qs.ref_id!==ref))bad("This QR is for a different payment");if(purpose==="deposit")amount=qs.amount}
  if(qs&&qs.gw_id)bad("Ye QR automatic hai — payment apne aap detect ho jayegi, UTR ki zaroorat nahi.");
  let utr=str(x.utr,100).replace(/\s/g,"");if(fb){utr=utr.toUpperCase();if(!(/^\d{12}$/.test(utr)||(/^[A-Z0-9]{16,22}$/.test(utr)&&utr.replace(/\D/g,"").length>=6))||utrJunk(utr))bad(UTRBANK_MSG)}if(method==="upi"&&(!/^\d{12}$/.test(utr)||utrJunk(utr)))bad("Sahi 12-digit UTR daalein — UPI app ke payment details mein milega");if(method!=="upi"&&utr.length<6)bad("Enter the transaction ID / reference");
  /* v16.41: a UPI wallet top-up from the QR page is NEVER credited here — it waits as Pending until the owner approves it. Its UTR must never have been
     used by anyone (any status, as v16.40); other payments keep the older rule (a rejected reference may be sent again). */
  const depQR=(method==="upi"&&!!qs)||fb;/* v16.44: a Fastest bank transfer's UTR / reference is accepted once, ever, across every payment (same rule as the QR page) *//* v16.41: wallet top-ups AND direct deal payments from the QR page share one UTR check (a UTR is accepted once, ever) */
  const dup=await env.DB.prepare(depQR?"SELECT id FROM payments WHERE utr=?":"SELECT id FROM payments WHERE utr=? AND status!='rejected'").bind(utr).first();if(dup)bad(fb?"Ye UTR / Reference No. pehle hi use ho chuka hai — sahi number daalein.":depQR?"Ye UTR pehle hi use ho chuka hai — sahi 12-digit UTR daalein.":"This UTR / reference was already submitted");
  const r=await env.DB.prepare("INSERT INTO payments(user_id,purpose,ref_id,method,coin,amount,utr,proof,status,created_at) VALUES(?,?,?,?,?,?,?,?,'pending',?)").bind(u.id,purpose,ref,method,str(x.coin,20)||null,amount,utr,x.proof&&String(x.proof).startsWith("pay/"+u.id+"/")?x.proof:null,now()).run();
  if(qs)await env.DB.prepare("UPDATE qr_sessions SET payment_id=? WHERE id=?").bind(r.meta.last_row_id,qs.id).run();
  await notifyStaff(env,"Payment to check","₹"+fmtN(amount)+" · "+purpose+" · "+method.toUpperCase()+" · ref "+utr,"#/admin/payments");oaPay(env,u,amount,purpose,method,utr,ref?"Deal ID: "+dealNo(ref)+(purpose==="deal"?(fb?"\nFastest Deal · Bank Transfer (DigiFlix Escrow account) — bank statement mein UTR / Ref check karo. Approve karoge to deal apne aap chalu ho jayegi.":"\nDirect UPI payment — Approve karoge to deal apne aap chalu ho jayegi."):""):purpose==="deposit"?"Wallet mein abhi add NAHI hua — Approve karoge tabhi add hoga.":"");/* deal: "Deal ID: DL…" — Approve = deal starts by itself *//* v16.34; v16.41 */
  /* v16.44: the deal chat shows that the buyer paid by bank (no UTR shown to the seller) — moves the chat to the top for both sides */
  if(fb){const cv=await env.DB.prepare("SELECT id FROM convs WHERE deal_id=?").bind(ref).first();if(cv)await sysMsg(env,cv.id,"💳 Buyer ne Bank Transfer ka UTR submit kiya (₹"+fmtN(amount)+"). DigiFlix Escrow apne bank mein check karke Approve karega — tabhi deal shuru hogi.")}
  return J({ok:true,id:r.meta.last_row_id,instant:false,pending:true})}
 /* v16.10: QR payment page — start a QR (with its countdown) and read its state while the page is open */
 if(a==="qr"&&!b&&M==="POST"){needActive();await rate(env,"qr:"+u.id,30,3600000);const x=await body();const purpose=x.purpose==="deal"?"deal":x.purpose==="deposit"?"deposit":bad("Unknown payment");
  if((!s.payment.upi||!s.payment.upi.qr)&&!(GWCFG(s).on&&String((s.gateway||{}).provider||"razorpay")==="razorpay"))bad("QR payments are not set up yet");let amount=int(x.amount),ref=null;
  if(purpose==="deal"){const d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(int(x.ref_id)).first();if(!d||d.buyer_id!==u.id)nf("Deal not found");if(d.phase!=="awaiting_payment")bad("This deal is already paid");
   if(FASTBANK(d))bad("Fastest Deal mein UPI QR nahi hai — deal chat mein Bank Transfer ya DigiFlix Wallet se pay karein.",{code:"fast_bank_only"});/* v16.44 */amount=await dealDue(d);ref=d.id}
  else{if(amount<int(s.min_deposit,100))bad("Minimum deposit is ₹"+fmtN(s.min_deposit));if(amount>500000)bad("Maximum ₹5,00,000 per QR")}
  const Q=QRCFG(s);const id="q"+rid(14);const t=now();await env.DB.prepare("INSERT INTO qr_sessions(id,user_id,purpose,ref_id,amount,created_at,expires_at) VALUES(?,?,?,?,?,?,?)").bind(id,u.id,purpose,ref,amount,t,t+Q.timer_sec*1000).run();
  /* v16.40: gateway on (Razorpay) → a dynamic single-use UPI QR for exactly this amount; it credits by itself (no UTR) */
  const gq=await gwQR(env,s,id,amount,t+Q.timer_sec*1000,purpose==="deal"?"Deal "+dealNo(ref):"DigiFlix wallet top-up");if(gq)await env.DB.prepare("UPDATE qr_sessions SET gw_id=?,gw_img=? WHERE id=?").bind(gq.id,gq.img,id).run();
  const TP=TOPUP(s);const dq=purpose==="deal"?await env.DB.prepare("SELECT type FROM deals WHERE id=?").bind(ref).first():null;
  return J({qid:id,purpose,ref_id:ref,deal_no:ref?dealNo(ref):null,amount,qr:gq?gq.img:s.payment.upi.qr,upi:gq?null:UPISTR(s,amount,UPINOTE(purpose,ref,dq)),deal_fast:!!(dq&&dq.type==="fastest"),gw:!!gq,created_at:t,expires_at:t+Q.timer_sec*1000,now:t,timer_sec:Q.timer_sec,gateway:GWCFG(s).on,instant_max:purpose==="deposit"&&TP.on?TP.max:0})}
 if(a==="qr"&&b&&M==="GET"){need();const qs=await env.DB.prepare("SELECT * FROM qr_sessions WHERE id=? AND user_id=?").bind(str(b,40),u.id).first();if(!qs)nf("QR not found");
  const p=qs.payment_id?await env.DB.prepare("SELECT id,status,reason,amount,utr,unverified FROM payments WHERE id=?").bind(qs.payment_id).first():null;
  const d=qs.purpose==="deal"&&qs.ref_id?await env.DB.prepare("SELECT id,phase,type FROM deals WHERE id=?").bind(qs.ref_id).first():null;
  const paid=(p&&p.status==="approved")||(d&&!p&&d.phase!=="awaiting_payment"&&d.phase!=="cancelled");
  const st=paid?"paid":p&&p.status==="rejected"?"rejected":p?"submitted":now()>qs.expires_at?"expired":"waiting";
  return J({qid:qs.id,status:st,purpose:qs.purpose,ref_id:qs.ref_id,deal_no:qs.ref_id?dealNo(qs.ref_id):null,amount:qs.amount,qr:qs.gw_img||s.payment.upi.qr,upi:qs.gw_id?null:UPISTR(s,qs.amount,UPINOTE(qs.purpose,qs.ref_id,d)),deal_fast:!!(d&&d.type==="fastest"),gw:!!qs.gw_id,instant:!!(p&&p.unverified),expires_at:qs.expires_at,now:now(),reason:p&&p.status==="rejected"?p.reason:null,utr:p?p.utr:null,deal_phase:d?d.phase:null})}
 /* v16.10: payment-gateway webhook (Razorpay / Cashfree style). Off until Admin → Settings → Payment gateway is filled and switched on;
    then a signed "paid" event for a QR marks that payment approved with no admin step, and the QR page moves on by itself. */
 if(a==="pay"&&b==="webhook"&&M==="POST"){const G=s.gateway||{};if(!GWCFG(s).on)return J({error:"Payment gateway not connected"},503);
  const raw=await req.text();const sig=req.headers.get("x-razorpay-signature")||req.headers.get("x-webhook-signature")||"";
  const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(G.webhook_secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const mac=[...new Uint8Array(await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(raw)))].map(b=>b.toString(16).padStart(2,"0")).join("");
  if(!sig||sig!==mac)return J({error:"bad signature"},401);let ev={};try{ev=JSON.parse(raw)}catch(e){return J({error:"bad body"},400)}
  /* v16.40: only a successful payment event counts (Razorpay qr_code.credited / payment.captured); the QR's own notes carry our qid */
  if(ev.event&&!["qr_code.credited","payment.captured","order.paid"].includes(String(ev.event)))return J({ok:true,ignored:"event "+ev.event});
  const ent=(ev.payload&&ev.payload.payment&&ev.payload.payment.entity)||ev.data||ev;if(ent.status&&!["captured","authorized","paid","SUCCESS","success"].includes(String(ent.status)))return J({ok:true,ignored:"status"});
  const qre=ev.payload&&ev.payload.qr_code&&ev.payload.qr_code.entity||null;
  let qid=String((ent.notes&&!Array.isArray(ent.notes)&&ent.notes.qid)||(qre&&qre.notes&&qre.notes.qid)||ent.qid||"");
  if(!qid&&qre&&qre.id){const g=await env.DB.prepare("SELECT id FROM qr_sessions WHERE gw_id=?").bind(String(qre.id)).first();if(g)qid=g.id}const amt=Math.round(Number(ent.amount_inr!=null?ent.amount_inr:(ent.amount||0)/100));const pref=String(ent.id||ent.utr||ent.reference||"").slice(0,60);
  const qs=qid?await env.DB.prepare("SELECT * FROM qr_sessions WHERE id=?").bind(qid).first():null;if(!qs)return J({ok:true,ignored:"no qr"});if(qs.payment_id)return J({ok:true,ignored:"already"});
  if(amt<qs.amount)return J({ok:true,ignored:"amount"});
  const r=await env.DB.prepare("INSERT INTO payments(user_id,purpose,ref_id,method,amount,utr,status,created_at,reviewed_at,reviewed_by) VALUES(?,?,?,?,?,?,'approved',?,?,?)").bind(qs.user_id,qs.purpose,qs.ref_id,"upi",amt,pref||("gw-"+qs.id),now(),now(),"gateway").run();
  await env.DB.prepare("UPDATE qr_sessions SET payment_id=? WHERE id=?").bind(r.meta.last_row_id,qs.id).run();
  await payApply(env,{id:r.meta.last_row_id,user_id:qs.user_id,purpose:qs.purpose,ref_id:qs.ref_id,method:"upi",utr:pref},amt,s);await audit(env,"gateway","payment.auto",r.meta.last_row_id,{qid});return J({ok:true})}
 if(a==="badge"&&b==="buy-wallet"&&M==="POST"){needActive();await spend(env,u.id,int(s.badge.price),"badge","badge","Reseller Badge "+s.badge.days+" days");const until=await activateBadge(env,u.id,s);return J({ok:true,reseller_until:until})}
 /* --- wallet --- */
 if(a==="wallet"&&!b){need();/* v16.2: five reads in one D1 round trip (was five) */
  const [rb,tx,pend,pm,wd]=await env.DB.batch([env.DB.prepare("SELECT bucket,COALESCE(sum(amount),0) s FROM ledger WHERE user_id=? GROUP BY bucket").bind(u.id),env.DB.prepare("SELECT * FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 100").bind(u.id),env.DB.prepare("SELECT id,purpose,method,amount,utr,status,reason,created_at FROM payments WHERE user_id=? ORDER BY id DESC LIMIT 30").bind(u.id),
   env.DB.prepare("SELECT * FROM payout_methods WHERE user_id=? ORDER BY id").bind(u.id),env.DB.prepare("SELECT * FROM withdrawals WHERE user_id=? ORDER BY id DESC LIMIT 30").bind(u.id)]);
  const bal={deposit:0,earnings:0};for(const x of rb.results)bal[x.bucket]=x.s;
  return J({balance:bal,tx:tx.results,payments:pend.results,payout_methods:pm.results.map(x=>({id:x.id,type:x.type,details:JSON.parse(x.details||"{}")})),withdrawals:wd.results})}
 if(a==="payout-methods"&&M==="POST"){needActive();const x=await body();const t=["upi","bank","crypto","binance","qr"].includes(x.type)?x.type:bad("Choose a method");const D=x.details||{};const d={};
  if(t==="upi"){d.upi=str(D.upi,60);if(!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(d.upi))bad("Enter a valid UPI ID (name@bank)")}
  if(t==="bank"){d.holder=str(D.holder,80);d.account=str(D.account,30).replace(/\s/g,"");d.ifsc=str(D.ifsc,15).toUpperCase();d.bank=str(D.bank,60);if(!d.holder)bad("Enter the account holder name");if(!/^\d{9,18}$/.test(d.account))bad("Enter a valid account number");if(!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(d.ifsc))bad("Enter a valid IFSC code")}
  if(t==="crypto"){d.coin=["USDT","BTC"].includes(D.coin)?D.coin:"USDT";d.network=str(D.network,20);d.address=str(D.address,120);if(d.address.length<20)bad("Enter a valid wallet address")}
  if(t==="binance"){d.pay_id=str(D.pay_id,40);if(d.pay_id.replace(/\D/g,"").length<6)bad("Enter your Binance Pay ID")}
  if(t==="qr"){d.qr=str(D.qr,200);if(!d.qr.startsWith("qr/"+u.id+"/"))bad("Upload your QR image");d.label=str(D.label,40)}
  const n=await env.DB.prepare("SELECT count(*) n FROM payout_methods WHERE user_id=?").bind(u.id).first();if(n.n>=10)bad("Up to 10 methods");
  if(x.id){await env.DB.prepare("UPDATE payout_methods SET type=?,details=? WHERE id=? AND user_id=?").bind(t,JSON.stringify(d),int(x.id),u.id).run()}else await env.DB.prepare("INSERT INTO payout_methods(user_id,type,details,created_at) VALUES(?,?,?,?)").bind(u.id,t,JSON.stringify(d),now()).run();return J({ok:true})}
 if(a==="payout-methods"&&b&&M==="DELETE"){need();await env.DB.prepare("DELETE FROM payout_methods WHERE id=? AND user_id=?").bind(int(b),u.id).run();return J({ok:true})}
 if(a==="withdrawals"&&M==="POST"){needActive();/* v16.14: KYC is needed to withdraw earnings to the bank (money stays safe in the wallet until then) */if(s.kyc_withdraw!==false&&!kycExempt(u)&&u.kyc_status!=="approved")bad(u.kyc_status==="pending"?"Your KYC is under review — you can withdraw as soon as it is approved. Your money is safe in your DigiFlix wallet.":"To withdraw your money to your bank, please complete your KYC",{code:"kyc_withdraw",kyc:u.kyc_status||"none"});await rate(env,"wd:"+u.id,6,3600000);{const nb=await balances(env,u.id);if(nb.deposit<0||nb.earnings<0)bad(NEG_MSG,{code:"wallet_negative"})}/* v16.40 */const x=await body();const amt=int(x.amount);if(amt<int(s.min_withdraw,500))bad("Minimum withdrawal is ₹"+fmtN(s.min_withdraw));
  const bal=await balances(env,u.id);if(amt>bal.earnings)bad("Only sale earnings can be withdrawn. Available: ₹"+fmtN(Math.max(0,bal.earnings)));
  const pm=await env.DB.prepare("SELECT * FROM payout_methods WHERE id=? AND user_id=?").bind(int(x.method_id),u.id).first();if(!pm)bad("Choose a saved withdrawal method");
  const r=await env.DB.prepare("INSERT INTO withdrawals(user_id,amount,method,status,created_at) VALUES(?,?,?,'pending',?)").bind(u.id,amt,JSON.stringify({type:pm.type,details:JSON.parse(pm.details)}),now()).run();
  await led(env,u.id,"earnings","withdrawal",-amt,"wd:"+r.meta.last_row_id,"Withdrawal request");await notifyStaff(env,"Withdrawal request","₹"+fmtN(amt)+" by "+u.name,"#/admin/withdrawals");ownerAlert(env,"wd","🏦 Withdraw request\nUser: "+oaWho(u)+"\nAmount: ₹"+fmtN(amt)+"\nMethod: "+String(pm.type||"").toUpperCase()+"\n\nAdmin → Withdrawals mein pay karke “Mark paid” karo\n"+OA_ADM+"/withdrawals");/* v16.34 */return J({ok:true})}
 /* --- notifications --- */
 /* v16.7: users delete their own notifications (one, or all) */
 if(a==="notifications"&&b&&!c&&M==="DELETE"){need();await env.DB.prepare("DELETE FROM notifications WHERE user_id=? AND id=?").bind(u.id,int(b)).run();return J({ok:true})}
 if(a==="notifications"&&!b&&M==="DELETE"){need();await env.DB.prepare("DELETE FROM notifications WHERE user_id=?").bind(u.id).run();return J({ok:true})}
 if(a==="notifications"&&M==="GET"){need();const r=await env.DB.prepare("SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 60").bind(u.id).all();return J({notifications:r.results})}
 if(a==="notifications"&&b==="read"&&M==="POST"){need();await env.DB.prepare("UPDATE notifications SET read=1 WHERE user_id=?").bind(u.id).run();return J({ok:true})}

 /* --- ADMIN (owner = everything; agent = listings queue + own deals + support chats) --- */
 if(a==="admin"){staff();const sec=b;
  if(sec==="overview"){/* v16.2: all ten counts in one D1 round trip (was ten) */
   const QS=[["pending_listings","SELECT count(*) n FROM listings WHERE status='pending'"],["unverified","SELECT count(*) n FROM listings WHERE status='unverified'"],["active_listings","SELECT count(*) n FROM listings WHERE status='active'"],["kyc","SELECT count(*) n FROM kyc WHERE status='pending'"],["payments","SELECT count(*) n FROM payments WHERE status='pending'"],["violations","SELECT count(*) n FROM mod_flags WHERE COALESCE(reviewed,0)=0 AND status IN ('open','logged','suspended')"],["withdrawals","SELECT count(*) n FROM withdrawals WHERE status='pending'"],["users","SELECT count(*) n FROM users"],["deals_active",`SELECT count(*) n FROM deals WHERE ${ACTIVE_DEAL}`],["disputes",`SELECT count(*) n FROM deals WHERE dispute IS NOT NULL AND ${ACTIVE_DEAL}`],["flagged","SELECT count(*) n FROM messages WHERE flagged=1 AND created_at>?",now()-7*DAY]];
   const rr=await env.DB.batch(QS.map(([k,sql,...v])=>env.DB.prepare(sql).bind(...v)));const out={};QS.forEach(([k],i)=>out[k]=rr[i].results[0].n);out.role=u.role;return J(out)}
  if(sec==="listings"&&!c&&M==="GET"){const st=url.searchParams.get("status")||"pending";const r=await env.DB.prepare(`SELECT l.*,u.name sname,u.email semail,u.kyc_status skyc,u.reseller_until sres,u.suspended ssus FROM listings l JOIN users u ON u.id=l.seller_id WHERE ${st==="all"?"l.status!='deleted'":"l.status=?"} ORDER BY l.id DESC LIMIT 200`).bind(...(st==="all"?[]:[st])).all();
   return J({listings:r.results.map(l=>({...listingOut(l,{id:l.seller_id,name:l.sname,email:isOwner(u)?l.semail:undefined,kyc:l.skyc==="approved",reseller:Number(l.sres||0)>now(),suspended:!!l.ssus},u),sus_hidden:!!l.ssus}))})}
  if(sec==="listings"&&c&&M==="POST"){const l=await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(unlid(c)).first();if(!l)nf();const x=await body();const act=x.action;
   const set=(st,extra="")=>env.DB.prepare(`UPDATE listings SET status=?,updated_at=?${extra} WHERE id=?`).bind(st,now(),l.id).run();
   /* v16.47: owner — the channel went back to the seller outside a deal → forget "escrow holds it" (the next deal starts with the normal Manager → 7 days steps) */
   if(act==="esc_return"){owner();const ad=await env.DB.prepare(`SELECT id FROM deals WHERE listing_id=? AND ${ACTIVE_DEAL}`).bind(l.id).first();if(ad)bad("A deal is running on this listing — finish or cancel it first");
    await env.DB.prepare("UPDATE listings SET esc_since=NULL,esc_deal=NULL,updated_at=? WHERE id=?").bind(now(),l.id).run();await audit(env,u.id,"listing.esc_return",l.id);return J({ok:true})}
   if(act==="approve"||act==="activate"){await env.DB.prepare("UPDATE listings SET status='active',reject_reason=NULL,approved_by=?,updated_at=? WHERE id=?").bind(u.id,now(),l.id).run();await notify(env,l.seller_id,"Listing approved ✅",l.title+" is live on DigiFlix.","#/listing/"+lid(l.id))}
   else if(act==="reject"){const why=str(x.reason,300)||"Does not meet our listing rules";await env.DB.prepare("UPDATE listings SET status='rejected',reject_reason=?,updated_at=? WHERE id=?").bind(why,now(),l.id).run();await notify(env,l.seller_id,"Listing rejected",l.title+": "+why,"#/mylistings")}
   else if(act==="deactivate"){await set("inactive");await notify(env,l.seller_id,"Listing paused",l.title+" was deactivated by DigiFlix.","#/mylistings")}
   else if(act==="feature"){await env.DB.prepare("UPDATE listings SET featured=?,updated_at=? WHERE id=?").bind(x.on?1:0,now(),l.id).run()}
   else if(act==="verify_owner"){if(!isOwner(u))deny();/* v16.46: a hand-checked draft ('unverified') goes live too, and the seller hears it */const live=l.status==="pending"||l.status==="unverified";await env.DB.prepare("UPDATE listings SET ownership_verified=1,verified_at=?,status=CASE WHEN status IN ('pending','unverified') THEN 'active' ELSE status END,updated_at=? WHERE id=?").bind(now(),now(),l.id).run();await notify(env,l.seller_id,live?"Listing Live! 🎉":"Ownership verified ✓",l.title+(live?" is verified and now live on the marketplace.":" now has the ✓ Verified tick."),live?"#/listing/"+lid(l.id):"#/mylistings")}
   else if(act==="delete"){if(!isOwner(u))deny();await set("deleted")}
   else bad("Unknown action");await audit(env,u.id,"admin.listing."+act,l.id,x);return J({ok:true})}
  if(sec==="deals"&&M==="GET"){const r=await env.DB.prepare(isOwner(u)?"SELECT * FROM deals ORDER BY (phase IN ('completed','cancelled')), id DESC LIMIT 200":"SELECT * FROM deals WHERE agent_id=? ORDER BY id DESC LIMIT 200").bind(...(isOwner(u)?[]:[u.id])).all();const out=[];for(const d of r.results)out.push(await dealOut(env,d,u));
   const ag=await env.DB.prepare("SELECT id,name FROM users WHERE role IN ('agent','owner') AND banned=0").all();return J({deals:out,agents:ag.results})}
  if(sec==="chats"&&M==="GET"){const r=await env.DB.prepare(`SELECT c.*,l.title ltitle,l.logo llogo,l.platform lpf,ub.name bname,ub.avatar bav,us.name sname,us.avatar sav,(SELECT count(*) FROM messages m WHERE m.conv_id=c.id AND m.flagged=1) flags,(SELECT phase FROM deals WHERE id=c.deal_id) dphase,(SELECT type FROM deals WHERE id=c.deal_id) dtype,(SELECT m2.system FROM messages m2 WHERE m2.conv_id=c.id ORDER BY m2.id DESC LIMIT 1) lsys FROM convs c LEFT JOIN listings l ON l.id=c.listing_id LEFT JOIN users ub ON ub.id=c.buyer_id LEFT JOIN users us ON us.id=c.seller_id
    ${isOwner(u)?"":"WHERE c.kind='support' OR c.deal_id IN (SELECT id FROM deals WHERE agent_id=?)"} ORDER BY c.last_at DESC LIMIT 300`).bind(...(isOwner(u)?[]:[u.id])).all();return J({convs:r.results.map(c=>({...convOut(c,u),flags:c.flags}))})}
  /* owner-only below */
  owner();
  /* v16.51: Admin → Transfer — support recovery, OmniFlux style. The owner types the seller's OLD email and a NEW email; the whole account (profile, listings, channels, chats, wallet, KYC, reviews) moves to the new email. Google login stays the only login — the email is the account key (users.email, v16.49 line 55), so the next Google sign-in with the new email opens this same users row (upsertGoogleUser matches on email only, v16.49 lines 332–341). Nothing is deleted and no other table is rewritten. */
  const XF_EMAIL=/^[a-z0-9](?:[a-z0-9.+_-]{0,62})@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
  /* every table that carries the account's own data — counted in ONE read-only round trip */
  const XF_TABS=[["listings","seller_id"],["deals","buyer_id"],["deals","seller_id"],["convs","buyer_id"],["convs","seller_id"],["messages","sender_id"],["payments","user_id"],["ledger","user_id"],["withdrawals","user_id"],["payout_methods","user_id"],["kyc","user_id"],["notifications","user_id"],["saved","user_id"],["reviews","buyer_id"],["reviews","seller_id"],["buyer_reviews","buyer_id"],["buyer_reviews","seller_id"],["escrow_reviews","buyer_id"],["escrow_reviews","seller_id"],["referrals","referrer_id"],["referrals","referee_id"],["mod_flags","user_id"],["user_warns","user_id"],["cv_warn","user_id"],["seller_marks","seller_id"],["buyer_marks","buyer_id"],["push_subs","user_id"],["qr_sessions","user_id"],["conv_reads","user_id"]];
  const xfData=async id=>{const r=await env.DB.prepare("SELECT "+XF_TABS.map(p=>`(SELECT count(*) FROM ${p[0]} WHERE ${p[1]}=?)`).join("+")+" n").bind(...XF_TABS.map(()=>id)).first();return Number(r&&r.n||0)};
  if(sec==="transfer"&&!c&&M==="GET"){const oe=str(url.searchParams.get("old_email"),120).trim().toLowerCase(),ne=str(url.searchParams.get("new_email"),120).trim().toLowerCase();
   const S0=await settings(env);const OWN=(S0.owner_emails||[]).map(x=>String(x).toLowerCase());
   const o=oe&&XF_EMAIL.test(oe)?await env.DB.prepare("SELECT * FROM users WHERE lower(email)=?").bind(oe).first():null;
   const n=ne&&XF_EMAIL.test(ne)?await env.DB.prepare("SELECT * FROM users WHERE lower(email)=?").bind(ne).first():null;
   let od=null;
   if(o){const cc=await env.DB.batch([env.DB.prepare("SELECT count(*) n FROM listings WHERE seller_id=? AND status!='deleted'").bind(o.id),env.DB.prepare("SELECT count(*) n FROM listings WHERE seller_id=? AND status='active'").bind(o.id),env.DB.prepare(`SELECT count(*) n FROM deals WHERE (seller_id=? OR buyer_id=?) AND ${ACTIVE_DEAL}`).bind(o.id,o.id),env.DB.prepare("SELECT count(*) n FROM withdrawals WHERE user_id=? AND status='pending'").bind(o.id),env.DB.prepare("SELECT count(*) n FROM convs WHERE seller_id=? OR buyer_id=?").bind(o.id,o.id),env.DB.prepare("SELECT count(*) n FROM notifications WHERE user_id=?").bind(o.id)]);
    const bal=await balances(env,o.id);
    od={id:o.id,name:o.name||"",email:o.email||"",role:o.role,kyc:o.kyc_status||"none",staff:isStaff(o),suspended:!!o.suspended,banned:!!o.banned,deleted_at:o.deleted_at||null,created_at:o.created_at||null,listings:cc[0].results[0].n,channels:cc[1].results[0].n,deals:cc[2].results[0].n,withdrawals:cc[3].results[0].n,convs:cc[4].results[0].n,notifs:cc[5].results[0].n,wallet:{deposit:Number(bal.deposit||0),earnings:Number(bal.earnings||0)}}}
   let nd=null;
   if(ne&&XF_EMAIL.test(ne)){if(!n)nd={state:"free"};else if(o&&n.id===o.id)nd={state:"same",id:n.id};
    else nd={state:"taken",id:n.id,name:n.name||"",role:n.role,kyc:n.kyc_status||"none",staff:isStaff(n),suspended:!!n.suspended,banned:!!n.banned,deleted_at:n.deleted_at||null,data:await xfData(n.id)}}
   const lg=await env.DB.prepare("SELECT x.*,ub.name byname FROM email_transfers x LEFT JOIN users ub ON ub.id=x.by_id ORDER BY x.id DESC LIMIT 10").all();
   return J({old:od,new:nd,owner:!!ne&&OWN.includes(ne),log:lg.results.map(x=>({id:x.id,lid:"XF"+(1000+Number(x.id)),user_id:x.user_id,old_email:x.old_email,new_email:x.new_email,listings:x.listings,channels:x.channels,absorbed:x.absorbed||null,note:x.note||"",by_name:x.byname||"",created_at:x.created_at}))})}
  if(sec==="transfer"&&c==="do"&&M==="POST"){owner();await rate(env,"xfer:"+u.id,10,3600000);
   const x=await body();
   const oe=str(x.old_email,120).trim().toLowerCase(),ne=str(x.new_email,120).trim().toLowerCase();
   if(!XF_EMAIL.test(oe))bad("Purana email sahi nahi lag raha — poora email likhein, jaise old@gmail.com");
   if(!XF_EMAIL.test(ne))bad("Naya email sahi nahi lag raha — poora email likhein, jaise new@gmail.com");
   if(oe===ne)bad("Purana aur naya email ek hi hai — move karne ke liye kuch nahi");
   if(str(x.confirm,120).trim().toLowerCase()!==ne)bad("Naya email dobara likh kar confirm karein");
   const o=await env.DB.prepare("SELECT * FROM users WHERE lower(email)=?").bind(oe).first();
   if(!o)nf("Is purane email ka koi account nahi mila");
   if(o.deleted_at)bad("Ye account delete ho chuka hai — pehle account restore karein");
   if(isStaff(o))bad("Owner / staff account ka email yahan se nahi badalta");
   const S0=await settings(env);const OWN=(S0.owner_emails||[]).map(v=>String(v).toLowerCase());
   if(OWN.includes(ne))bad("Ye email owner list me hai — owner email sirf Admin → Settings se badalta hai");
   const n=await env.DB.prepare("SELECT * FROM users WHERE lower(email)=?").bind(ne).first();
   let ab=null;
   if(n){if(n.id===o.id)bad("Ye account pehle se isi email par hai");
    if(n.role!=="user"||isStaff(n))bad("Naya email ek staff account ka hai — dusra email chunein");
    if(n.deleted_at)bad("Naya email ek deleted account ka hai — dusra email chunein");
    if(n.banned||n.suspended)bad("Naya email ek banned / suspended account ka hai — pehle use theek karein");
    const d0=await xfData(n.id);if(d0>0)bad("Naya email pehle se use ho raha hai ("+d0+" records) — dusra email chunein");
    ab=n}
   const cc=await env.DB.batch([env.DB.prepare("SELECT count(*) n FROM listings WHERE seller_id=? AND status!='deleted'").bind(o.id),env.DB.prepare("SELECT count(*) n FROM listings WHERE seller_id=? AND status='active'").bind(o.id)]);
   const ln=Number(cc[0].results[0].n),ch=Number(cc[1].results[0].n),t=now(),note=str(x.note,300)||"";
   const st=[];
   /* 1) the empty Google account on the new email becomes a tombstone — never a DELETE of a users row */
   if(ab){st.push(env.DB.prepare("UPDATE users SET email=NULL,del_email=NULL WHERE id=?").bind(ab.id));st.push(env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(ab.id))}
   /* 2) the account keeps its id and every row that points at it — only its email changes */
   st.push(env.DB.prepare("UPDATE users SET email=?,google_sub=?,last_seen=? WHERE id=?").bind(ne,ab&&ab.google_sub?ab.google_sub:null,t,o.id));
   /* 3) the record of the move */
   st.push(env.DB.prepare("INSERT INTO email_transfers(user_id,old_email,new_email,listings,channels,absorbed,note,by_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)").bind(o.id,oe,ne,ln,ch,ab?ab.id:null,note,u.id,t));
   /* one D1 batch = one transaction: either the whole move happens or nothing does (users.email is UNIQUE, so step 2 could not run while the stub still held the new email) */
   await env.DB.batch(st);
   await notify(env,o.id,"Email updated ✅","Your DigiFlix account now signs in with "+ne+". Your profile, listings, channels, chats and wallet are all here — sign in with Google using the new email.","#/settings");
   await audit(env,u.id,"admin.email_transfer",o.id,{from:oe,to:ne,listings:ln,channels:ch,absorbed:ab?ab.id:null,note});
   return J({ok:true,user:{id:o.id,name:o.name||"",email:ne},moved:{listings:ln,channels:ch},absorbed:ab?{id:ab.id,name:ab.name||""}:null})}

                 
  /* v16.13: Admin → Settings → Notifications (email provider, Telegram bot, batching). Secrets are write-only. */
  if(sec==="notifset"&&!c&&M==="GET"){await vapid(env);return J(NPUB(await ncfg(env)))}
  if(sec==="notifset"&&!c&&M==="POST"){const x=await body();const n=await ncfg(env);
   if(x.email_provider!=null)n.email_provider=["resend","brevo",""].includes(x.email_provider)?x.email_provider:"resend";if(x.email_key)n.email_key=str(x.email_key,300);if(x.email_from!=null)n.email_from=str(x.email_from,160);
   if(x.clear_email){n.email_key="";n.email_provider=""}
   for(const k of ["email_after","email_delay_min","email_gap_min"])if(x[k]!=null)n[k]=Math.max(k==="email_after"?1:1,Math.min(1440,int(x[k],NDEF[k])));
   if(x.tg_token!=null||x.clear_tg){const tk=x.clear_tg?"":str(x.tg_token,200);n.tg_token=tk;n.tg_bot="";n.tg_err="";
    if(tk){try{const me=await (await fetch("https://api.telegram.org/bot"+tk+"/getMe")).json();if(me&&me.ok){n.tg_bot=me.result.username;n.tg_secret=n.tg_secret||[...crypto.getRandomValues(new Uint8Array(12))].map(b=>b.toString(16).padStart(2,"0")).join("");
       const wh=await (await fetch("https://api.telegram.org/bot"+tk+"/setWebhook",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({url:ORIGIN+"/api/tg/hook/"+n.tg_secret,allowed_updates:["message"]})})).json();if(!wh.ok)n.tg_err="Webhook: "+String(wh.description||"failed").slice(0,120)}else n.tg_err="Telegram said: "+String(me&&me.description||"invalid token").slice(0,120)}catch(e){n.tg_err="Could not reach Telegram"}}}
   await setNcfg(env,n);await audit(env,u.id,"admin.notifset","",{provider:n.email_provider,tg:!!n.tg_bot});return J({ok:true,...NPUB(n)})}
  if(sec==="notifset"&&c==="test-email"&&M==="POST"){const r=await sendEmail(env,u.email,"Message from DigiFlix Support | DigiFlix",emailHTML({subject:"Test email",pill:"MESSAGES",official:true,heading:"Your DigiFlix emails work ✅",text:"This is a test email from Admin → Settings → Notifications.",url:ORIGIN+"/#/notif-settings",btn:"View Details"}));return J(r)}
  if(sec==="notifset"&&c==="tick"&&M==="POST"){return J(await notifTick(env,true)||{})}
  /* v16.34: Admin → Settings → Telegram alerts (owner). Read-merge-write: only the fields sent change. The bot token is write-only (never returned). */
  if(sec==="tgalerts"&&!c&&M==="GET"){return J(OAPUB(await oacfg(env),await ncfg(env)))}
  if(sec==="tgalerts"&&!c&&M==="POST"){const x=await body();const o=await oacfg(env,true);
   if(x.on!=null)o.on=!!x.on;
   if(x.chat!=null){const ch=str(x.chat,40).replace(/\s/g,"");if(ch&&!/^-?\d{4,20}$|^@[A-Za-z][\w]{3,40}$/.test(ch))bad("Chat ID should be a number like 6907071318");o.chat=ch}
   if(x.types&&typeof x.types==="object"){const ty=Object.assign({},o.types||{});for(const [k] of OA_TYPES)if(x.types[k]!=null)ty[k]=!!x.types[k];o.types=ty}
   if(x.token){const tk=str(x.token,200).replace(/\s/g,"");if(!/^\d{5,15}:[\w-]{20,}$/.test(tk))bad("That doesn't look like a Telegram bot token");
    let me=null;try{const ac=new AbortController();const tm=setTimeout(()=>ac.abort(),6000);me=await (await fetch("https://api.telegram.org/bot"+tk+"/getMe",{signal:ac.signal})).json();clearTimeout(tm)}catch(e){bad("Could not reach Telegram to check the token — try again")}
    if(!me||!me.ok)bad("Telegram said: "+String(me&&me.description||"invalid token").slice(0,120));o.token=tk;o.bot=me.result.username||""}
   await setOacfg(env,o);const C=OACFG(o);await audit(env,u.id,"admin.tgalerts","",{on:C.on,chat:C.chat,types:C.types,token:!!x.token});return J({ok:true,...OAPUB(o,await ncfg(env))})}
  if(sec==="tgalerts"&&c==="test"&&M==="POST"){const x=await body();const ch=str(x.chat,40).replace(/\s/g,"");
   const r=await oaSendNow(env,null,"🔔 DigiFlix Telegram alert — test\nAlerts yahan aayenge: naya payment/UTR, withdraw, deal, support, contact rule suspend, KYC, nayi listing.\n"+OA_ADM,{force:true,chat:ch||undefined,ms:6000});
   const o=await oacfg(env,true);o.last={at:now(),ok:!!r.ok,error:r.ok?null:r.error||"failed",test:true};await setOacfg(env,o);return J(r)}
  /* v16.10: Admin → Settings → QR payment timer + payment gateway (auto-confirm). Secrets are write-only. */
  if(sec==="payset"&&M==="GET"){return J({qrpay:QRCFG(s),gateway:GWCFG(s),topup:TOPUP(s)})}
  if(sec==="payset"&&M==="POST"){const x=await body();const s2=JSON.parse(await cfg(env,"settings")||"{}");
   if(x.timer_sec!=null)s2.qrpay={timer_sec:Math.min(3600,Math.max(30,int(x.timer_sec,600)))};
   /* v16.41: topup_max (v16.40 "Max instant top-up ₹") is ignored — instant top-up is off */
   if(x.gateway){const g=Object.assign({},s2.gateway||{});const G=x.gateway;if(G.provider)g.provider=["razorpay","cashfree","phonepe","other"].includes(G.provider)?G.provider:"razorpay";
    if(G.key_id!=null)g.key_id=str(G.key_id,120).trim();if(G.key_secret)g.key_secret=str(G.key_secret,200).trim();if(G.webhook_secret)g.webhook_secret=str(G.webhook_secret,200).trim();
    if(G.clear){g.key_id="";g.key_secret="";g.webhook_secret="";g.on=false}g.on=!!G.on&&!!(g.key_id&&g.key_secret&&g.webhook_secret);s2.gateway=g}
   await setCfg(env,"settings",JSON.stringify(s2));await audit(env,u.id,"admin.payset","",{timer:s2.qrpay,gw_on:!!(s2.gateway&&s2.gateway.on)});const s3=Object.assign({},s,s2);return J({ok:true,qrpay:QRCFG(s3),gateway:GWCFG(s3),topup:TOPUP(s3)})}
  /* v16.10 (Arbaaz): Admin → Violations — every guideline break (chat contact sharing + profile / listing checks), who, which rule, when; open the chat with the message in red; Suspend / Warn / Mark reviewed */
  if(sec==="violations"&&!c&&M==="GET"){const f=url.searchParams.get("f")||"all";
   const WH={all:"1=1",unreviewed:"COALESCE(f.reviewed,0)=0 AND f.status IN ('open','logged','suspended')",suspended:"(x.suspended=1 OR f.status='suspended')"}[f]||"1=1";
   const [r,cn]=await env.DB.batch([env.DB.prepare(`SELECT f.*,x.name uname,x.email uemail,x.suspended usus,x.role urole,COALESCE(f.conv_id,mm.conv_id) cid,cc.buyer_id cb,cc.seller_id cs,cc.deal_id cd,cc.listing_id cl,cc.kind ck,(SELECT count(*) FROM mod_flags g WHERE g.user_id=f.user_id) ucount FROM mod_flags f LEFT JOIN users x ON x.id=f.user_id LEFT JOIN messages mm ON f.target='chat' AND mm.id=CAST(f.target_id AS INTEGER) LEFT JOIN convs cc ON cc.id=COALESCE(f.conv_id,mm.conv_id) WHERE ${WH} ORDER BY f.id DESC LIMIT 300`),
    env.DB.prepare("SELECT count(*) n, COALESCE(sum(COALESCE(f.reviewed,0)=0 AND f.status IN ('open','logged','suspended')),0) unrev, COALESCE(sum(x.suspended=1 OR f.status='suspended'),0) sus FROM mod_flags f LEFT JOIN users x ON x.id=f.user_id")]);
   return J({counts:cn.results[0],items:r.results.map(v=>violOut(v))})}
  if(sec==="violations"&&c&&M==="GET"){const v=await env.DB.prepare(`SELECT f.*,x.name uname,x.email uemail,x.suspended usus,x.role urole,COALESCE(f.conv_id,mm.conv_id) cid,cc.buyer_id cb,cc.seller_id cs,cc.deal_id cd,cc.listing_id cl,cc.kind ck,(SELECT count(*) FROM mod_flags g WHERE g.user_id=f.user_id) ucount FROM mod_flags f LEFT JOIN users x ON x.id=f.user_id LEFT JOIN messages mm ON f.target='chat' AND mm.id=CAST(f.target_id AS INTEGER) LEFT JOIN convs cc ON cc.id=COALESCE(f.conv_id,mm.conv_id) WHERE f.id=?`).bind(int(c)).first();if(!v)nf("Not found");
   const out={item:violOut(v),messages:[],others:[]};
   if(v.cid){const cv=await env.DB.prepare("SELECT * FROM convs WHERE id=?").bind(v.cid).first();const nm=async id=>id?await env.DB.prepare("SELECT id,name FROM users WHERE id=?").bind(id).first():null;
    out.chat={id:cv.id,kind:cv.kind,deal_no:cv.deal_id?dealNo(cv.deal_id):null,deal_id:cv.deal_id||null,lid:cv.listing_id?lid(cv.listing_id):null,buyer:await nm(cv.buyer_id),seller:await nm(cv.seller_id)};
    const ms=(await env.DB.prepare("SELECT m.*,us.name sname,us.role srole FROM messages m LEFT JOIN users us ON us.id=m.sender_id WHERE conv_id=? ORDER BY m.id DESC LIMIT 200").bind(cv.id).all()).results.reverse();
    out.messages=ms.map(m=>{const snd=m.system?"system":m.sender_id===cv.buyer_id?"buyer":m.sender_id===cv.seller_id?"seller":(m.srole==="owner"||m.srole==="agent")?"staff":"other";const hid=(snd==="buyer"||snd==="seller")&&chatHidden(m)&&!tkShown(cv,m);
     return {id:m.id,sender:snd,name:m.system?"DigiFlix":m.sname,uid:m.sender_id,body:hid?(m.raw||m.body):m.body,hidden:hid,rule:hid?(m.viol||chatRule(chatFind(m.raw||m.body))):null,mark:hid&&m.sender_id===v.user_id,img:m.img?"/api/convs/"+cv.id+"/img/"+String(m.img).split("/").pop():null,system:!!m.system,at:m.created_at}})}
   out.others=(await env.DB.prepare("SELECT id,found,label,status,created_at FROM mod_flags WHERE user_id=? AND id!=? ORDER BY id DESC LIMIT 20").bind(v.user_id,v.id).all()).results;
   return J(out)}
  if(sec==="violations"&&c&&M==="POST"){const f=await env.DB.prepare("SELECT * FROM mod_flags WHERE id=?").bind(int(c)).first();if(!f)nf("Not found");const x=await body();const act=x.action;const t=now();
   const tu=await env.DB.prepare("SELECT id,name,suspended,role FROM users WHERE id=?").bind(f.user_id).first();if(!tu)nf("User not found");
   const cid=f.conv_id||(f.target==="chat"?((await env.DB.prepare("SELECT conv_id FROM messages WHERE id=?").bind(int(f.target_id)).first())||{}).conv_id:null);
   if(act==="suspend"){const why=str(x.reason,300).trim()||"breaking DigiFlix chat rules ("+String(f.found||"contact details").toLowerCase()+")";if(isStaff(tu))bad("Staff accounts can't be suspended here");
    await env.DB.prepare("UPDATE users SET suspended=1,suspend_reason=?,suspended_at=CASE WHEN suspended=1 AND suspended_at IS NOT NULL THEN suspended_at ELSE ? END WHERE id=?").bind(why,now(),tu.id).run();
    await env.DB.prepare("UPDATE mod_flags SET status='suspended',reviewed=1,resolved_by=?,updated_at=?,note=? WHERE id=?").bind(u.id,t,"Suspended by admin: "+why,f.id).run();
    await notifyNow(env,tu.id,"Account suspended","Your account was suspended by DigiFlix. Reason: "+why+". Contact DigiFlix support from the Support page.","#/support");await audit(env,u.id,"user.suspend",tu.id,{flag:f.id,why})}
   else if(act==="warn"){const cv=cid?await env.DB.prepare("SELECT * FROM convs WHERE id=?").bind(cid).first():null;const who=cv?(cv.buyer_id===tu.id?"Buyer":cv.seller_id===tu.id?"Seller":"User"):"User";
    if(cv)await sysMsg(env,cv.id,"⚠️ Warning from DigiFlix — "+who+" ("+String(tu.name||"").split(" ")[0]+"): sharing phone numbers, emails, UPI IDs or social IDs in chat is against DigiFlix rules. If it happens again the account will be suspended. Keep every deal inside DigiFlix Escrow.");
    await notifyNow(env,tu.id,"⚠️ Warning from DigiFlix","Sharing contact details (phone, email, UPI, Instagram / Telegram / WhatsApp IDs) in chat is not allowed. If it happens again your account will be suspended.",cv?(cv.deal_id?"#/deal/"+cv.deal_id:"#/chat/"+cv.id):"#/dashboard");
    await env.DB.prepare("UPDATE mod_flags SET reviewed=1,resolved_by=?,updated_at=?,note='Warned by admin' WHERE id=?").bind(u.id,t,f.id).run();await audit(env,u.id,"user.warn",tu.id,{flag:f.id})}
   else if(act==="dismiss"){await env.DB.prepare("UPDATE mod_flags SET reviewed=1,resolved_by=?,updated_at=?,note=COALESCE(note,'Reviewed by admin') WHERE id=?").bind(u.id,t,f.id).run()}
   else if(act==="unsuspend"){await susPinRestore(env,tu.id);await env.DB.prepare("UPDATE users SET suspended=0,suspend_reason=NULL,suspended_at=NULL,cv_sus_at=NULL WHERE id=?").bind(tu.id).run();await cvClear(env,tu.id,"unsuspended");await env.DB.prepare("UPDATE mod_flags SET status='unsuspended',reviewed=1,resolved_by=?,updated_at=?,note='Unsuspended by admin' WHERE user_id=? AND status='suspended'").bind(u.id,t,tu.id).run();
    await notifyNow(env,tu.id,"Account restored ✓","DigiFlix lifted the suspension. Please keep every contact and payment inside DigiFlix.","#/dashboard");await audit(env,u.id,"user.unsuspend",tu.id,{flag:f.id})}
   else bad("Unknown action");return J({ok:true})}
  if(sec==="kyc"&&!c){const r=await env.DB.prepare("SELECT k.*,u.name,u.email,u.avatar FROM kyc k JOIN users u ON u.id=k.user_id WHERE k.status IN ('pending','approved','rejected') ORDER BY (k.status='pending') DESC, k.submitted_at DESC LIMIT 200").all();
   return J({kyc:r.results.map(k=>({user_id:k.user_id,name:k.name,email:k.email,avatar:k.avatar,country:k.country,doc_type:k.doc_type,legal_name:k.legal_name||"",doc_number:k.doc_number||"",address:k.address||"",father_name:k.father_name||"",dob:k.dob||"",email_verified:!!k.email_verified,status:k.status,reason:k.reason,submitted_at:k.submitted_at,id_front:k.id_front?"/f/"+k.id_front:null,id_back:k.id_back?"/f/"+k.id_back:null,video:k.video?"/f/"+k.video:null,video_code:k.video_code||"",reviewed_at:k.reviewed_at||null}))})}
  if(sec==="kyc"&&c&&M==="POST"){const x=await body();const ok=x.action==="approve";await env.DB.prepare("UPDATE kyc SET status=?,reason=?,reviewed_at=?,reviewed_by=? WHERE user_id=?").bind(ok?"approved":"rejected",ok?null:str(x.reason,300)||"Documents not clear",now(),u.id,c).run();
   await env.DB.prepare("UPDATE users SET kyc_status=? WHERE id=?").bind(ok?"approved":"rejected",c).run();
   /* v16.11: approved → the seller's paused listings go live again; rejected → a new video code for the next try */
   let rel=0;if(ok)rel=await kycRelease(env,c);else await env.DB.prepare("UPDATE kyc SET video_code=? WHERE user_id=?").bind(String(1000+Math.floor(Math.random()*9000)),c).run();
   await notify(env,c,ok?"KYC approved ✅ — you can withdraw now":"KYC rejected — please submit again",ok?"You are now KYC verified (blue tick). You can withdraw your earnings to your bank"+(rel?" — your paused listing"+(rel>1?"s are":" is")+" live again.":"."):"Reason: "+(str(x.reason,300)||"Documents not clear")+". Fix it and submit your KYC again.","#/kyc");await audit(env,u.id,"admin.kyc."+x.action,c);return J({ok:true})}
  if(sec==="users"&&!c){const q=str(url.searchParams.get("q"),60).toLowerCase();const r=await env.DB.prepare(`SELECT u.*,(SELECT count(*) FROM listings l WHERE l.seller_id=u.id AND l.status!='deleted') lst,(SELECT count(*) FROM deals d WHERE (d.seller_id=u.id OR d.buyer_id=u.id)) dls FROM users u ${q?"WHERE lower(u.name) LIKE ? OR lower(u.email) LIKE ? OR lower(coalesce(u.del_email,'')) LIKE ?":""} ORDER BY u.created_at DESC LIMIT 300`).bind(...(q?["%"+q+"%","%"+q+"%","%"+q+"%"]:[])).all();
   return J({users:r.results.map(x=>({...meOut(x),last_seen:x.last_seen,listings:x.lst,deals:x.dls,deleted_at:x.deleted_at||null,del_email:x.deleted_at?x.del_email:null,del_name:x.deleted_at?x.del_name:null}))})}
  if(sec==="users"&&c&&M==="POST"){const x=await body();const t=await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(c).first();if(!t)nf();
   if(t.id===u.id&&(x.role&&x.role!=="owner"||x.banned))bad("You can't remove your own owner access");
   if(x.role&&["user","agent","owner"].includes(x.role))await env.DB.prepare("UPDATE users SET role=? WHERE id=?").bind(x.role,t.id).run();
   if(x.banned!=null){await env.DB.prepare("UPDATE users SET banned=? WHERE id=?").bind(x.banned?1:0,t.id).run();if(x.banned){await env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(t.id).run();await env.DB.prepare("UPDATE listings SET status='inactive' WHERE seller_id=? AND status='active'").bind(t.id).run()}}
   /* v16.19: Suspend / Unsuspend (owner / admin only, optional reason). Their listings stay visible but marked; nothing is deleted. */
   if(x.suspended!=null){if(!isOwner(u))deny("Only the owner / admin can suspend accounts");
    if(x.suspended){if(t.id===u.id)bad("You can't suspend your own account");if(isStaff(t))bad("Staff accounts can't be suspended — change the role to User first");if(t.deleted_at)bad("This account is deleted");
     const why=str(x.reason,300).trim();await env.DB.prepare("UPDATE users SET suspended=1,suspend_reason=?,suspended_at=CASE WHEN suspended=1 AND suspended_at IS NOT NULL THEN suspended_at ELSE ? END WHERE id=?").bind(why||null,now(),t.id).run();
     if(!t.suspended)await notifyNow(env,t.id,"Account suspended","Your DigiFlix account was suspended"+(why?". Reason: "+why:"")+". You can still view your listings and contact Support.","#/suspended").catch(()=>{})}
    else{await susPinRestore(env,t.id);await env.DB.prepare("UPDATE users SET suspended=0,suspend_reason=NULL,suspended_at=NULL,cv_sus_at=NULL WHERE id=?").bind(t.id).run();await cvClear(env,t.id,"unsuspended");
     await env.DB.prepare("UPDATE mod_flags SET status='unsuspended',reviewed=1,resolved_by=?,updated_at=?,note='Unsuspended by admin' WHERE user_id=? AND status='suspended'").bind(u.id,now(),t.id).run().catch(()=>{});
     if(t.suspended)await notifyNow(env,t.id,"Account restored","Your DigiFlix account is active again. Everything works as before.","#/").catch(()=>{})}}
   if(x.reseller_days!=null){const dd=int(x.reseller_days);await env.DB.prepare("UPDATE users SET reseller_until=? WHERE id=?").bind(dd>0?Math.max(now(),Number(t.reseller_until||0))+dd*DAY:0,t.id).run()}
   await audit(env,u.id,"admin.user",t.id,x);return J({ok:true})}
  if(sec==="payments"&&!c){const st=url.searchParams.get("status")||"pending";const UV=st==="unverified";/* v16.40: instant top-ups waiting for the owner's UTR check */
   const r=await env.DB.prepare(`SELECT p.*,u.name,u.email,u.suspended usus FROM payments p JOIN users u ON u.id=p.user_id ${st==="all"?"":UV?"WHERE COALESCE(p.unverified,0)=1 AND p.verified_at IS NULL AND p.reversed_at IS NULL":"WHERE p.status=?"} ORDER BY p.id DESC LIMIT 200`).bind(...(st==="all"||UV?[]:[st])).all();return J({payments:r.results.map(p=>{let mt=null;try{mt=p.meta?JSON.parse(p.meta):null}catch(e){}return {...p,meta:mt,proof:p.proof?"/f/"+p.proof:null,deal_no:p.ref_id&&p.purpose==="deal"?dealNo(p.ref_id):null,listing_no:p.purpose==="pin"&&p.ref_id?lid(p.ref_id):null}})})}
  if(sec==="payments"&&c&&M==="POST"){const p=await env.DB.prepare("SELECT * FROM payments WHERE id=?").bind(int(c)).first();if(!p)nf();const x=await body();
   /* v16.40: instant top-up — the owner checked the UTR in his bank / UPI app */
   if(x.action==="verify"||x.action==="fake"||x.action==="reverse"){if(!p.unverified||p.status!=="approved")bad("This is not an instant top-up");if(p.verified_at)bad("Already verified");if(p.reversed_at)bad("Already reversed");
    if(x.action==="verify"){await env.DB.prepare("UPDATE payments SET verified_at=?,reviewed_by=? WHERE id=? AND verified_at IS NULL AND reversed_at IS NULL").bind(now(),u.id,p.id).run();await audit(env,u.id,"admin.payment.verify",p.id,{});return J({ok:true,verified:true})}
    const cl=await env.DB.prepare("UPDATE payments SET status='reversed',reversed_at=?,reason=?,reviewed_by=? WHERE id=? AND reversed_at IS NULL AND verified_at IS NULL").bind(now(),x.action==="reverse"?"Reversed by owner (fake / wrong UTR)":"Fake UTR — reversed",u.id,p.id).run();if(!cl.meta.changes)bad("Already handled");
    await led(env,p.user_id,"deposit","reversal",-int(p.amount),"pay:"+p.id+":rev","Fake UTR "+p.utr+" — top-up reversed");/* the wallet may go negative; spending and withdraw are blocked until it is cleared */
    /* v16.42: "Paisa wapas lo (reverse)" only takes the money back; suspending is its own "Suspend user" button (the admin user suspend) */
    if(x.action==="reverse"){await audit(env,u.id,"admin.payment.reverse",p.id,{amount:p.amount,utr:p.utr});return J({ok:true,reversed:true,suspended:false})}
    const tu=await env.DB.prepare("SELECT id,suspended,role FROM users WHERE id=?").bind(p.user_id).first();let sus=false;
    if(tu&&!isStaff(tu)){const why="Fake UTR "+p.utr+" for a ₹"+fmtN(p.amount)+" wallet top-up";await env.DB.prepare("UPDATE users SET suspended=1,suspend_reason=?,suspended_at=CASE WHEN suspended=1 AND suspended_at IS NOT NULL THEN suspended_at ELSE ? END WHERE id=?").bind(why,now(),tu.id).run();sus=true;
     if(!tu.suspended)await notifyNow(env,tu.id,"Account suspended","Your DigiFlix account was suspended. Reason: "+why+". You can still view your listings and raise a Support ticket.","#/suspended").catch(()=>{});
     try{await modApplyHide(env,tu.id)}catch(e){}}
    await audit(env,u.id,"admin.payment.fake_utr",p.id,{amount:p.amount,utr:p.utr,suspended:sus});return J({ok:true,reversed:true,suspended:sus})}
   if(p.status!=="pending")bad("Already "+p.status);
   if(x.action==="approve"){const amt=x.amount!=null?int(x.amount):p.amount;const ap=await env.DB.prepare("UPDATE payments SET status='approved',amount=?,reviewed_at=?,reviewed_by=? WHERE id=? AND status='pending'").bind(amt,now(),u.id,p.id).run();if(!ap.meta.changes)bad("Already handled");/* v16.41: a double tap credits once */
    await payApply(env,p,amt,s);
   }else{const why=str(x.reason,200)||"Payment not found";await env.DB.prepare("UPDATE payments SET status='rejected',reason=?,reviewed_at=?,reviewed_by=? WHERE id=?").bind(why,now(),u.id,p.id).run();await notify(env,p.user_id,"❌ Payment verify nahi hua","₹"+fmtN(p.amount)+" (UTR "+p.utr+"): "+why,p.purpose==="deal"?"#/deal/"+p.ref_id:"#/wallet")}
   await audit(env,u.id,"admin.payment."+x.action,p.id,x);return J({ok:true})}
  if(sec==="withdrawals"&&!c){const r=await env.DB.prepare("SELECT w.*,u.name,u.email FROM withdrawals w JOIN users u ON u.id=w.user_id ORDER BY (w.status='pending') DESC, w.id DESC LIMIT 200").all();return J({withdrawals:r.results.map(w=>({...w,method:JSON.parse(w.method||"{}")}))})}
  if(sec==="withdrawals"&&c&&M==="POST"){const w=await env.DB.prepare("SELECT * FROM withdrawals WHERE id=?").bind(int(c)).first();if(!w||w.status!=="pending")bad("Not pending");const x=await body();
   if(x.action==="paid"){await env.DB.prepare("UPDATE withdrawals SET status='paid',note=?,done_at=?,done_by=? WHERE id=?").bind(str(x.note,120),now(),u.id,w.id).run();await notify(env,w.user_id,"Withdrawal sent 💸","₹"+fmtN(w.amount)+" was sent"+(x.note?" (ref "+str(x.note,60)+")":"")+".","#/wallet")}
   else{await env.DB.prepare("UPDATE withdrawals SET status='rejected',note=?,done_at=?,done_by=? WHERE id=?").bind(str(x.note,120)||"Rejected",now(),u.id,w.id).run();await led(env,w.user_id,"earnings","withdrawal_refund",w.amount,"wd:"+w.id,"Withdrawal returned");await notify(env,w.user_id,"Withdrawal returned","₹"+fmtN(w.amount)+" is back in your earnings: "+(str(x.note,120)||"rejected"),"#/wallet")}
   await audit(env,u.id,"admin.withdrawal."+x.action,w.id);return J({ok:true})}
  /* v16.44 (Arbaaz 3:11 AM PT Nov 3): Admin → "Bank Details (Escrow)" — DigiFlix Escrow's own bank account for FASTEST deals. Empty fields = not set (buyers then see
     "Bank details abhi set nahi hain — Support se contact karein" and can pay only from the wallet). Read-merge-write: nothing else in settings changes. */
  if(sec==="escrow_bank"&&M==="GET"){owner();return J({bank:EBANK(s)})}
  if(sec==="escrow_bank"&&M==="POST"){owner();const x=await body();const o={holder:str(x.holder,80).trim().replace(/\s+/g," "),account:str(x.account,30).replace(/\s/g,""),ifsc:str(x.ifsc,15).trim().toUpperCase(),bank:str(x.bank,60).trim(),branch:str(x.branch,60).trim()};
   const empty=!o.holder&&!o.account&&!o.ifsc&&!o.bank&&!o.branch;
   if(!empty){if(o.holder.length<2)bad("Account holder ka naam likhein");if(!/^\d{6,20}$/.test(o.account))bad("Account number sirf digits mein (6–20)");if(x.account_confirm!==undefined&&str(x.account_confirm,30).replace(/\s/g,"")!==o.account)bad("Account number match nahi ho raha — dobara likhein");
    if(!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(o.ifsc))bad("Sahi 11-character IFSC likhein (jaise SBIN0001234)");if(o.bank.length<2)bad("Bank ka naam likhein")}
   const cur=JSON.parse(await cfg(env,"settings")||"{}");cur.escrow_bank=o;await setCfg(env,"settings",JSON.stringify(cur));
   await audit(env,u.id,"admin.escrow_bank",null,{set:!empty,acct_last4:o.account.slice(-4)});return J({ok:true,bank:EBANK(cur)})}
  /* v16.47: Admin → Settings → "Show demo listings" (sample listings on Home; default ON). Read-merge-write: nothing else in settings changes. */
  if(sec==="demo_listings"&&M==="GET"){owner();return J({on:DEMO_ON(s),count:DEMO_L.length})}
  if(sec==="demo_listings"&&M==="POST"){owner();const x=await body();const cur=JSON.parse(await cfg(env,"settings")||"{}");cur.demo_listings=!!x.on;await setCfg(env,"settings",JSON.stringify(cur));if(typeof CFGC!=="undefined")CFGC.delete("settings");
   await audit(env,u.id,"admin.demo_listings",null,{on:!!x.on});return J({ok:true,on:!!x.on,count:DEMO_L.length})}
  if(sec==="settings"&&M==="GET")return J({settings:{...s,gateway:GWCFG(s)},ytkey_set:!!(await cfg(env,"youtube_api_key"))});
  /* v16.27: owner sets the YouTube Data API key from Settings (write-only; never sent back) */
  if(sec==="ytkey"&&M==="POST"){owner();const x=await body();const k=str(x.key,80).trim();if(!/^[\w-]{20,60}$/.test(k))bad("Paste a YouTube Data API key (it looks like AIza…)");await setCfg(env,"youtube_api_key",k);CFGC.delete("youtube_api_key");await audit(env,u.id,"admin.ytkey","",{set:!!k});return J({ok:true,set:!!k})}
  if(sec==="settings"&&M==="PUT"){const x=await body();const cur=JSON.parse(await cfg(env,"settings")||"{}");const out={...cur};
   for(const k of Object.keys(DEFAULT_SETTINGS))if(x[k]!==undefined)out[k]=x[k];
    /* v16.43 */if(x.min_listing_price!==undefined){const v=Number(x.min_listing_price);if(!(v>=0&&v<=1e7))bad("Minimum listing price must be ₹0 or more (0 = no minimum)");out.min_listing_price=Math.round(v)}
    /* v16.27: read-merge-write inside the nested blocks too — a save never drops a key the form didn't send (uploaded QR images, new coins) */
    if(x.payment&&typeof x.payment==="object"){const cp=cur.payment||{};const np={...cp};for(const k of new Set([...Object.keys(cp),...Object.keys(x.payment)]))np[k]=(x.payment[k]&&typeof x.payment[k]==="object")?{...(cp[k]||{}),...x.payment[k]}:(cp[k]!==undefined?cp[k]:x.payment[k]);
     if(np.card&&np.card.link&&!/^https:\/\/[^\s]+$/.test(String(np.card.link)))bad("Card payment link must start with https://");out.payment=np}
    for(const k of ["theme","logo","currency"])if(x[k]&&typeof x[k]==="object")out[k]={...(cur[k]||{}),...x[k]};
    if(out.theme){for(const k of Object.keys(out.theme))if(out.theme[k]&&!/^#[0-9a-fA-F]{6}$/.test(String(out.theme[k])))bad("Colours must look like #1a73e8")}
    if(out.currency){out.currency={default:out.currency.default==="usd"?"usd":"inr",usd_on:out.currency.usd_on!==false}}
    if(x.fx!==undefined){const r=Math.round(Number(x.fx&&x.fx.usd_rate)*100)/100;if(!(r>=20&&r<=300))bad("Dollar rate must be between ₹20 and ₹300");out.fx={live:!!(x.fx&&x.fx.live),usd_rate:r};CFGC.delete("fx_live")}
   if(out.owner_emails){out.owner_emails=[...new Set(out.owner_emails.map(e=>String(e).trim().toLowerCase()).filter(e=>/@/.test(e)))];if(!out.owner_emails.includes(u.email.toLowerCase()))bad("Keep your own email in the owner list")}
   await setCfg(env,"settings",JSON.stringify(out));await audit(env,u.id,"admin.settings",null,Object.keys(x));const s4=await settings(env);
   /* v16.11: "Require KYC to sell" switched → pause / release listings of sellers without approved KYC */
   let kyc_sweep=null;if(x.kyc_required!==undefined&&(s.kyc_required!==false)!==(s4.kyc_required!==false))kyc_sweep=await kycSweep(env,s4);
   return J({ok:true,kyc_sweep,settings:{...s4,gateway:GWCFG(s4)}})}
  if(sec==="audit"){const r=await env.DB.prepare("SELECT a.*,u.name FROM audit a LEFT JOIN users u ON u.id=a.actor ORDER BY a.id DESC LIMIT 200").all();return J({audit:r.results})}
  if(sec==="export"){const out={exported_at:new Date().toISOString(),version:VERSION};for(const t of ["users","listings","kyc","convs","messages","deals","payments","ledger","payout_methods","withdrawals","notifications","audit"])out[t]=(await env.DB.prepare("SELECT * FROM "+t).all()).results;out.settings=s;
   return new Response(JSON.stringify(out,null,1),{headers:{"content-type":"application/json","content-disposition":"attachment; filename=digiflix-export-"+Date.now()+".json","cache-control":"no-store"}})}
  if(sec==="files"){const r=await env.FILES.list({prefix:str(url.searchParams.get("prefix"),80)||undefined,limit:1000,cursor:url.searchParams.get("cursor")||undefined});return J({keys:r.objects.map(o=>({key:o.key,size:o.size})),cursor:r.truncated?r.cursor:null})}
  if(sec==="announce"&&M==="POST"){const x=await body();const cur=JSON.parse(await cfg(env,"settings")||"{}");cur.announcement=str(x.text,300);await setCfg(env,"settings",JSON.stringify(cur));return J({ok:true})}
  nf()}
 nf("Unknown API")}
function convOut(c,u){const role=c.buyer_id===u.id?"buyer":c.seller_id===u.id?"seller":"staff";
 /* v16.14: kyc (blue tick) + reseller (crown) of the other person for the chat list */const bx={kyc:c.bkyc==="approved",reseller:Number(c.bres||0)>now(),suspended:!!c.bsus},sx={kyc:c.skyc==="approved",reseller:Number(c.sres||0)>now(),suspended:!!c.ssus};
 /* v16.43: the other person's id, so tapping their photo opens their profile */const other=c.kind==="support"?(role==="buyer"?{name:"DigiFlix Support",official:true}:{id:c.buyer_id,name:c.bname,avatar:c.bav,...bx}):role==="buyer"?{id:c.seller_id,name:c.sname,avatar:c.sav,...sx}:role==="seller"?{id:c.buyer_id,name:c.bname,avatar:c.bav,...bx}:{name:(c.bname||"?")+" ↔ "+(c.sname||"?")};
 return {id:c.id,kind:c.kind,listing_id:c.listing_id,lid:c.listing_id?lid(c.listing_id):null,listing_title:c.ltitle,listing_logo:c.llogo,platform:c.lpf,deal_id:c.deal_id,deal_no:c.deal_id?dealNo(c.deal_id):null,deal_phase:c.dphase,deal_type:c.dtype,other,role,last_at:c.last_at,last_text:c.last_text&&c.last_text!==ALERT_LAST&&!c.lsys&&!(c.kind==="support"&&TK_RX.test(c.last_text))&&chatFind(c.last_text).length?ALERT_LAST:c.last_text,unread:c.unread||0}}/* v16.31: DigiFlix's own system messages (e.g. "DigiFlix invited the buyer's Gmail…") are never re-screened into "Security Alert" in the chat list */
async function convHead(env,c,u){const o={kind:c.kind,id:c.id};if(c.listing_id){const l=await env.DB.prepare(`SELECT l.*,(SELECT count(*) FROM deals WHERE listing_id=l.id AND ${ACTIVE_DEAL}) in_deal FROM listings l WHERE l.id=?`).bind(c.listing_id).first().catch(()=>null)||await env.DB.prepare("SELECT * FROM listings WHERE id=?").bind(c.listing_id).first();if(l)o.listing=listingOut(l,null,null)}/* v16.8: in_deal so the pre-deal card hides Buy Now while another deal runs */
 const nm=async id=>{if(!id)return null;const x=await env.DB.prepare("SELECT id,name,avatar,kyc_status,reseller_until,role,last_seen,suspended FROM users WHERE id=?").bind(id).first();return x?{id:x.id,name:x.name,avatar:x.avatar,kyc:x.kyc_status==="approved",reseller:Number(x.reseller_until||0)>now(),suspended:!!x.suspended,last_seen:(x.role==="owner"||x.role==="agent")?null:(x.last_seen||null)/* v16.25: the owner/staff never show a last seen */}:null};
 o.buyer=await nm(c.buyer_id);o.seller=await nm(c.seller_id);o.role=c.buyer_id===u.id?"buyer":c.seller_id===u.id?"seller":"staff";o.read_only=!(c.buyer_id===u.id||c.seller_id===u.id||isStaff(u)&&(c.kind==="support"||c.deal_id));
 if(c.deal_id){const d=await env.DB.prepare("SELECT * FROM deals WHERE id=?").bind(c.deal_id).first();if(d){await tickDeal(env,d);o.deal={id:d.id,no:dealNo(d.id),type:d.type,phase:d.phase,phase_text:PHASE_TXT[d.phase],hold_until:d.hold_until}}}
 return o}
async function unreadCount(env,u){const r=await env.DB.prepare(`SELECT count(*) n FROM messages m JOIN convs c ON c.id=m.conv_id WHERE (c.buyer_id=? OR c.seller_id=? OR c.deal_id IN (SELECT id FROM deals WHERE agent_id=?)) AND m.sender_id!=? AND m.id>COALESCE((SELECT last_id FROM conv_reads r WHERE r.conv_id=c.id AND r.user_id=?),0)`).bind(u.id,u.id,u.id,u.id,u.id).first();return r.n}
/* ---------- entry ---------- */
const SEC_HEADERS={"x-content-type-options":"nosniff","referrer-policy":"strict-origin-when-cross-origin","x-frame-options":"DENY","permissions-policy":"camera=(self), microphone=(self), geolocation=()"};
function withSec(res){const h=new Headers(res.headers);for(const [k,v] of Object.entries(SEC_HEADERS))if(!h.has(k))h.set(k,v);return new Response(res.body,{status:res.status,statusText:res.statusText,headers:h})}
export default{async fetch(req,env0,ctx){const url=new URL(req.url);const env=Object.create(env0);env.ctx=ctx;
 try{
  if(url.pathname.startsWith("/api/")||url.pathname.startsWith("/f/")){await ensure(env);
   if(/digiflix|127\.0\.0\.1|localhost/.test(url.host))ORIGIN=pubOrigin(req,url);if(url.pathname.startsWith("/api/")&&!/^\/api\/(push\/latest|tg\/hook)/.test(url.pathname))bg(env,notifTick(env).catch(()=>{}));
   if(url.pathname==="/api/auth/google/start")return googleStart(req,env,url);
   if(url.pathname==="/api/auth/google/callback")return googleCallback(req,env,url);
   if(url.pathname==="/api/setup"&&req.method==="POST"){const t=req.headers.get("x-setup-token")||"";if(!t||await sha(t)!==SETUP_HASH)return J({error:"no"},403);const x=await req.json();
    for(const k of ["google_client_id","google_client_secret","youtube_api_key","test_login"])if(x[k]!=null)await setCfg(env,k,String(x[k]));
    if(x.settings)await setCfg(env,"settings",JSON.stringify(x.settings));return J({ok:true,set:Object.keys(x)})}
   /* v16.34: store the owner-alert Telegram bot token server-side (setup token; touches nothing else) + optional test alert */
   /* v16.41: READ-ONLY check of v16.40 instant top-ups (setup token) — lists them, changes nothing */
   if(url.pathname==="/api/diag/instant-topups"&&req.method==="GET"){const t=req.headers.get("x-setup-token")||"";if(!t||await sha(t)!==SETUP_HASH)return J({error:"no"},403);
    const r=await env.DB.prepare("SELECT p.id,p.user_id,u.email,p.amount,p.status,p.created_at,p.verified_at,p.reversed_at FROM payments p LEFT JOIN users u ON u.id=p.user_id WHERE COALESCE(p.unverified,0)=1 OR p.reviewed_by='auto' ORDER BY p.id").all().catch(e=>({results:null,error:String(e&&e.message)}));
    const rows=r.results||[];return J({count:rows.length,total:rows.reduce((a,b)=>a+Number(b.amount||0),0),rows:rows.map(x=>({...x,email:x.email?String(x.email).replace(/^(.).*(@.*)$/,"$1***$2"):null})),error:r.error||null})}
   if(url.pathname==="/api/setup/tg-alerts"&&req.method==="POST"){const t=req.headers.get("x-setup-token")||"";if(!t||await sha(t)!==SETUP_HASH)return J({error:"no"},403);const x=await req.json().catch(()=>({}));const out={};
    if(x.token){const tk=String(x.token).replace(/\s/g,"").slice(0,200);let me=null;try{me=await (await fetch("https://api.telegram.org/bot"+tk+"/getMe")).json()}catch(e){}if(!me||!me.ok)return J({error:"Telegram rejected the token"},400);const o=await oacfg(env,true);o.token=tk;o.bot=me.result.username||"";await setOacfg(env,o);out.bot=o.bot}
    if(x.test){const r=await oaSendNow(env,null,String(x.test).slice(0,500),{force:true,ms:6000});out.test=r;const o=await oacfg(env,true);o.last={at:now(),ok:!!r.ok,error:r.ok?null:r.error||"failed",test:true};await setOacfg(env,o)}
    const o=await oacfg(env,true);return J({ok:true,...out,cfg:OACFG(o),has_token:!!o.token})}
   if(url.pathname==="/api/setup/purge-extra"&&req.method==="POST"){const t=req.headers.get("x-setup-token")||"";if(!t||await sha(t)!==SETUP_HASH)return J({error:"no"},403);
    const x=await req.json().catch(()=>({}));const us=(await env.DB.prepare("SELECT id FROM users WHERE email LIKE '%@example.com' OR coalesce(del_email,'') LIKE '%@example.com'").all()).results.map(r=>r.id);const out={};
    /* v16.3: test users' uploaded photos / banners / screenshots read by the moderation agent */
    let nf_=0;for(const id of us){const ks=(await env.DB.prepare("SELECT key FROM mod_ocr WHERE user_id=?").bind(id).all().catch(()=>({results:[]}))).results.map(r=>r.key);const uu=await env.DB.prepare("SELECT avatar,banner FROM users WHERE id=?").bind(id).first().catch(()=>null);
     if(uu)for(const v of [uu.avatar,uu.banner])if(v&&/^\/f\/pub\//.test(v))ks.push(v.slice(3));for(const k of new Set(ks)){await env.FILES.delete(k).catch(()=>{});nf_++}}out.files=nf_;
    /* v16.4: test chats' photos + messages */
    {let ni=0,nm=0;for(const id of us){const cs=(await env.DB.prepare("SELECT id FROM convs WHERE buyer_id=? OR seller_id=?").bind(id,id).all()).results;for(const cv of cs){const ims=(await env.DB.prepare("SELECT img FROM messages WHERE conv_id=? AND img IS NOT NULL").bind(cv.id).all().catch(()=>({results:[]}))).results;for(const m of ims){await env.FILES.delete(m.img).catch(()=>{});ni++}const r=await env.DB.prepare("DELETE FROM messages WHERE conv_id=?").bind(cv.id).run();nm+=r.meta.changes||0;await env.DB.prepare("DELETE FROM conv_reads WHERE conv_id=?").bind(cv.id).run()}}out.chat_images=ni;out.chat_messages=nm}
    const tbs=(await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'").all()).results.map(r=>r.name);
    for(const tb of tbs){const cols=(await env.DB.prepare("PRAGMA table_info("+tb+")").all()).results.map(c=>c.name);const uc=cols.filter(c=>["user_id","buyer_id","seller_id","owner_id","by_user","from_id","referrer_id","referee_id"].includes(c));if(!uc.length||tb==="users")continue;
     let n=0;for(const id of us){for(const c of uc){const r=await env.DB.prepare("DELETE FROM "+tb+" WHERE "+c+"=?").bind(id).run();n+=r.meta.changes||0}}if(n)out[tb]=n}
    const r1=await env.DB.prepare("DELETE FROM notifications WHERE body LIKE '%example.com%' OR title LIKE '%example.com%'").run();out.notes_mentioning=r1.meta.changes;
    if(x.since&&Array.isArray(x.staff_titles)&&x.staff_titles.length){const ph=x.staff_titles.map(()=>"?").join(",");const r2=await env.DB.prepare("DELETE FROM notifications WHERE created_at>=? AND title IN ("+ph+") AND user_id IN (SELECT id FROM users WHERE role IN ('owner','agent','admin'))").bind(int(x.since),...x.staff_titles).run();out.staff_notes=r2.meta.changes}
    /* v16.10: staff notifications about one test run's own items (listing / deal / chat ids), never by title */
    if(x.since&&Array.isArray(x.refs)&&x.refs.length){let nr=0;for(const ref of x.refs.slice(0,20)){const rf=String(ref).replace(/[^A-Za-z0-9-]/g,"");if(rf.length<4)continue;const r4=await env.DB.prepare("DELETE FROM notifications WHERE created_at>=? AND (body LIKE ? OR title LIKE ? OR link LIKE ?) AND user_id IN (SELECT id FROM users WHERE role IN ('owner','agent','admin'))").bind(int(x.since),"%"+rf+"%","%"+rf+"%","%/"+rf).run();nr+=r4.meta.changes||0}out.staff_ref_notes=nr}
    if(x.coupon_prefix){const r3=await env.DB.prepare("DELETE FROM coupons WHERE code LIKE ?").bind(String(x.coupon_prefix).toUpperCase()+"%").run().catch(()=>({meta:{changes:0}}));out.coupons=r3.meta.changes}
    return J({ok:true,out})}
   if(url.pathname==="/api/setup/purge-test"&&req.method==="POST"){const t=req.headers.get("x-setup-token")||"";if(!t||await sha(t)!==SETUP_HASH)return J({error:"no"},403);
    const us=(await env.DB.prepare("SELECT id FROM users WHERE email LIKE '%@example.com' OR coalesce(del_email,'') LIKE '%@example.com'").all()).results.map(x=>x.id);let n=0;
    for(const id of us){const ls=(await env.DB.prepare("SELECT id,screenshots FROM listings WHERE seller_id=?").bind(id).all()).results;for(const l of ls){for(const s of JSON.parse(l.screenshots||"[]"))await env.FILES.delete(s.replace(/^\/f\//,""))}
     const cv=(await env.DB.prepare("SELECT id FROM convs WHERE buyer_id=? OR seller_id=?").bind(id,id).all()).results;for(const c of cv){await env.DB.prepare("DELETE FROM messages WHERE conv_id=?").bind(c.id).run();await env.DB.prepare("DELETE FROM conv_reads WHERE conv_id=?").bind(c.id).run();await env.DB.prepare("DELETE FROM convs WHERE id=?").bind(c.id).run()}
     for(const q of ["DELETE FROM deals WHERE buyer_id=?1 OR seller_id=?1","DELETE FROM listings WHERE seller_id=?1","DELETE FROM payments WHERE user_id=?1","DELETE FROM ledger WHERE user_id=?1","DELETE FROM payout_methods WHERE user_id=?1","DELETE FROM withdrawals WHERE user_id=?1","DELETE FROM notifications WHERE user_id=?1","DELETE FROM kyc WHERE user_id=?1","DELETE FROM sessions WHERE user_id=?1","DELETE FROM users WHERE id=?1"])await env.DB.prepare(q).bind(id).run();n++}
    const kf=await env.FILES.list({prefix:"kyc/"});for(const o of kf.objects)if(us.includes(o.key.split("/")[1]))await env.FILES.delete(o.key);
    for(const pre of ["pay/","qr/"]){const f=await env.FILES.list({prefix:pre});for(const o of f.objects)if(us.includes(o.key.split("/")[1]))await env.FILES.delete(o.key)}
    if(new URL(req.url).searchParams.get("all_owner_data")==="1"){for(const q of ["DELETE FROM deals","DELETE FROM payments","DELETE FROM ledger","DELETE FROM notifications","DELETE FROM audit","DELETE FROM rl","DELETE FROM messages","DELETE FROM convs","DELETE FROM conv_reads"])await env.DB.prepare(q).run()}
    await env.DB.prepare("DROP TABLE IF EXISTS t").run();await env.FILES.delete("x.txt");
    return J({ok:true,users_removed:n})}
   if(url.pathname==="/api/setup/mod-test"&&req.method==="POST"){const t=req.headers.get("x-setup-token")||"";if(!t||await sha(t)!==SETUP_HASH)return J({error:"no"},403);const x=await req.json().catch(()=>({}));
    /* test only (setup token): pretend the warning window of one @example.com user has passed, then run the due checks now */
    const tu=await env.DB.prepare("SELECT id FROM users WHERE email=? AND email LIKE '%@example.com'").bind(String(x.email||"")).first();if(!tu)return J({error:"no user"},404);
    if(x.age)await env.DB.prepare("UPDATE mod_flags SET due_at=? WHERE user_id=? AND status='open'").bind(now()-1000,tu.id).run();
    if(x.scan)await modScanUser(env,tu.id);if(x.sweep)await modSweep(env,true);
    const f=(await env.DB.prepare("SELECT id,field,found,status,due_at FROM mod_flags WHERE user_id=? ORDER BY id").bind(tu.id).all()).results;const us=await env.DB.prepare("SELECT suspended,mod_hide FROM users WHERE id=?").bind(tu.id).first();return J({ok:true,flags:f,user:us})}
   if(url.pathname==="/api/auth/test"&&req.method==="POST"){const t=req.headers.get("x-setup-token")||"";if(!t||await sha(t)!==SETUP_HASH||(await cfg(env,"test_login"))!=="1")return J({error:"no"},403);const x=await req.json();
    const u=await upsertGoogleUser(env,{email:x.email,name:x.name,sub:null,picture:null},{ref:x.ref||cookie(req,"dfx_ref"),dev:x.device||cookie(req,"dfx_dev"),ip:x.ip||req.headers.get("cf-connecting-ip")});return J({ok:true,user:meOut(u)},200,{"set-cookie":await newSession(env,u.id)})}
   await cvSweep(env);/* v16.33: pending one-strike suspensions land on any request (no cron) */
   const u=await currentUser(req,env);
   if(url.pathname.startsWith("/f/")){const fk=decodeURIComponent(url.pathname.slice(3));
    /* v16.3: an image the moderation agent found contact details in is replaced for everyone except its owner and staff */
    if(/^pub\/(av|bn|shots)\//.test(fk)&&(await modHidden(env)).has(fk)){const row=await env.DB.prepare("SELECT user_id FROM mod_ocr WHERE key=?").bind(fk).first();if(!(u&&(isStaff(u)||(row&&row.user_id===u.id))))return new Response(MOD_PH,{headers:{"content-type":"image/svg+xml","cache-control":"no-store"}})}
    return withSec(await serveFile(req,env,u,fk))}
   if(req.method!=="GET"&&req.method!=="HEAD"){const o=req.headers.get("origin");if(o&&o!==url.origin&&o!==pubOrigin(req,url))return J({error:"Bad origin"},403);if(req.headers.get("x-dfx")!=="1"&&url.pathname!=="/api/pay/webhook")return J({error:"Bad request"},400)}
   if(u&&u.banned&&!url.pathname.startsWith("/api/boot")&&!url.pathname.startsWith("/api/auth/logout"))return J({error:"Your account is banned"},403);
   const resp=await api(req,env,url,u);
   /* v16.3: the moderation agent re-checks whatever was just changed, and runs its due checks, after the reply */
   const rc=u&&req.method==="POST"&&url.pathname==="/api/upload"&&resp.status<400?resp.clone():null;if(u&&req.method!=="GET")bg(env,modAfter(env,u,url,req,resp.status,rc));bg(env,modSweep(env).catch(e=>console.log("sweep",e&&e.stack||e)));bg(env,xferSweep(env).catch(e=>console.log("xsweep",e&&e.stack||e)));
   return withSec(resp)}
  /* v16.2: versioned JS/CSS are served under /a/ with a one-year immutable cache (index.html carries a content hash per file, so each release is fetched fresh) */
  if(url.pathname.startsWith("/a/")&&/\.(js|css)$/.test(url.pathname)){const ar=await env.ASSETS.fetch(new Request(new URL(url.pathname.slice(2),url.origin).toString(),{headers:req.headers}));
   if(ar.status!==200||!/javascript|css/.test(ar.headers.get("content-type")||""))return new Response("Not found",{status:404});const h=new Headers(ar.headers);h.set("cache-control",url.searchParams.get("v")?"public, max-age=31536000, immutable":"no-cache");h.set("x-content-type-options","nosniff");return new Response(ar.body,{status:200,headers:h})}
  /* v16.27 SEO: robots.txt, a live sitemap.xml, and real crawlable pages (/listing/DF1001, /escrow, …) whose <head> is written on the server (title, description, canonical, Open Graph, Twitter) before the app takes over */
  if(req.method==="GET"&&url.pathname==="/robots.txt")return new Response(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /#/admin\nDisallow: /f/\n\nSitemap: ${SEO_ORIGIN}/sitemap.xml\n`,{headers:{"content-type":"text/plain; charset=utf-8","cache-control":"public, max-age=3600"}});
  if(req.method==="GET"&&url.pathname==="/sitemap.xml"){let ls=[];try{ls=(await env.DB.prepare("SELECT id,updated_at,created_at FROM listings WHERE status='active' ORDER BY id DESC LIMIT 2000").all()).results}catch(e){}
   const day=t=>new Date(t||Date.now()).toISOString().slice(0,10);const u_=(p,lm,pr,cf)=>`<url><loc>${SEO_ORIGIN}${p}</loc><lastmod>${lm}</lastmod><changefreq>${cf}</changefreq><priority>${pr}</priority></url>`;
   const today=day();const xml=`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`+[u_("/",today,"1.0","daily"),u_("/escrow",today,"0.8","weekly"),u_("/top-sellers",today,"0.7","daily"),u_("/sell",today,"0.7","weekly"),u_("/terms",today,"0.3","monthly"),u_("/privacy",today,"0.3","monthly"),u_("/refund.html",today,"0.3","monthly"),u_("/contact.html",today,"0.4","monthly")].join("")+ls.map(l=>u_("/listing/"+lid(l.id),day(l.updated_at||l.created_at),"0.6","daily")).join("")+`</urlset>`;
   return new Response(xml,{headers:{"content-type":"application/xml; charset=utf-8","cache-control":"public, max-age=1800"}})}
  const seoR=req.method==="GET"&&/^\/(listing\/DF\d{3,7}|escrow|top-sellers|sell|terms|privacy)\/?$/.test(url.pathname);
  if(seoR||(req.method==="GET"&&(url.pathname==="/"||url.pathname==="/index.html"))){const ir=await env.ASSETS.fetch(new Request(new URL("/index.html",url.origin).toString(),{headers:req.headers}));if(ir.status===200){let html=await ir.text();const p=url.pathname.replace(/\/$/,"")||"/";
    let m=SEO_PAGES[p]||SEO_PAGES["/"];
    if(p.startsWith("/listing/")){try{const l=await env.DB.prepare("SELECT id,title,platform,subs,price,category,status FROM listings WHERE id=?").bind(unlid(p.split("/")[2])).first();
     if(l&&l.status==="active"){const un=l.platform==="YouTube"?"subscribers":l.platform==="Telegram"?"members":"followers";m={t:`${l.title} — ${l.platform} channel for sale (${Number(l.subs||0).toLocaleString("en-IN")} ${un}) | DigiFlix`,d:`Buy the ${l.platform} channel “${l.title}”${l.category?" ("+l.category+")":""} on DigiFlix — secure escrow channel trading in India, documents-verified sellers, ₹${Number(l.price||0).toLocaleString("en-IN")}.`}}else m={t:"Channel listing | DigiFlix",d:SEO_PAGES["/"].d,noindex:!l}}catch(e){}}
    const canon=SEO_ORIGIN+(p==="/index.html"?"/":p);const E_=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;");
    const head=`<title>${E_(m.t)}</title>\n<meta name="description" content="${E_(m.d)}">\n<meta name="keywords" content="Buy and sell YouTube channels India, DigiFlix trusted channel marketplace, Secure escrow channel trading, buy YouTube channel, sell YouTube channel, Telegram channel for sale, Facebook page for sale, escrow India">\n<link rel="canonical" href="${E_(canon)}">\n${m.noindex?'<meta name="robots" content="noindex">':'<meta name="robots" content="index, follow, max-image-preview:large">'}\n<meta property="og:type" content="website">\n<meta property="og:site_name" content="DigiFlix">\n<meta property="og:title" content="${E_(m.t)}">\n<meta property="og:description" content="${E_(m.d)}">\n<meta property="og:url" content="${E_(canon)}">\n<meta property="og:image" content="${SEO_ORIGIN}/og.jpg?v=1627">\n<meta property="og:image:secure_url" content="${SEO_ORIGIN}/og.jpg?v=1627">\n<meta property="og:image:type" content="image/jpeg">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="DigiFlix — trusted channel marketplace with escrow">\n<meta property="og:locale" content="en_IN">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="${E_(m.t)}">\n<meta name="twitter:description" content="${E_(m.d)}">\n<meta name="twitter:image" content="${SEO_ORIGIN}/og.jpg?v=1627">\n<script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@type":"WebSite",name:"DigiFlix",alternateName:"DigiFlix trusted channel marketplace",url:SEO_ORIGIN+"/",description:SEO_PAGES["/"].d,publisher:{"@type":"Organization",name:"DigiFlix",url:SEO_ORIGIN+"/",logo:SEO_ORIGIN+"/icon-512.png"}}).replace(/</g,"\\u003c")}</script>`;
    html=html.replace(/<title>[\s\S]*?<\/title>/,"").replace(/<meta name="description"[^>]*>/,"").replace(/<meta property="og:[^>]*>\n?/g,"").replace(/<meta name="twitter:[^>]*>\n?/g,"").replace(/<link rel="canonical"[^>]*>/,"").replace('<meta name="viewport"',head+'\n<meta name="viewport"');
    if(seoR)html=html.replace("<head>",`<head>\n<script>if(!location.hash)history.replaceState(null,"","/#"+location.pathname.replace(/\\/$/,""))</script>`);
    const h=new Headers({"content-type":"text/html; charset=utf-8","cache-control":"no-cache"});for(const [k,v] of Object.entries(SEC_HEADERS))h.set(k,v);return new Response(html,{status:200,headers:h})}}
  const r=await env.ASSETS.fetch(req);
  if(/\.(js|css)$/.test(url.pathname)||url.pathname==="/"||url.pathname.endsWith(".html")){const h=new Headers(r.headers);h.set("cache-control","no-cache");for(const [k,v] of Object.entries(SEC_HEADERS))h.set(k,v);return new Response(r.body,{status:r.status,headers:h})}
  return r}
 catch(e){if(e instanceof HttpErr)return J({error:e.message,...(e.x||{})},e.s);console.log("ERR",e&&e.stack||e);return J({error:"Something went wrong on our side — please try again"},500)}}};
