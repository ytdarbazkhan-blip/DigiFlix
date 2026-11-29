import fs from "node:fs";
const SRC="worker.mjs";
const TXT="import-patch.txt";
const B1=String.raw`
 /* v16.50: Import a profile from another marketplace - the seller's request, the code to paste into that profile's bio, and what the server read from the page. Additive only. */
 "CREATE TABLE IF NOT EXISTS import_reqs(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, site TEXT, url TEXT, code TEXT, status TEXT DEFAULT 'new', found INTEGER DEFAULT 0, note TEXT, data TEXT, listing_ids TEXT, created_at INTEGER, checked_at INTEGER, reviewed_at INTEGER, reviewed_by TEXT)",
 "CREATE INDEX IF NOT EXISTS ix_imp_u ON import_reqs(user_id,status)",
 "CREATE INDEX IF NOT EXISTS ix_imp_s ON import_reqs(status,id)",
`;
const B2=String.raw`
/* ---------- v16.50: import a profile from another marketplace (server side only) ----------
   The seller's code is made and stored here, the public profile page is read here, and the parsed
   profile is kept on the request row for the admin Pass button. A page that cannot be read is NEVER
   an approval - it leaves the request pending for the support team. */
const IMP_CH=[[/youtube\.com|youtu\.be/i,"YouTube"],[/t\.me\/|telegram\.(me|dog)\//i,"Telegram"],[/facebook\.com|fb\.com|fb\.me/i,"Facebook"],[/instagram\.com|instagr\.am/i,"Instagram"],[/^https?:\/\/(www\.)?(x|twitter)\.com\//i,"X"]];
const IMP_AB="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const IMP_NO=/^(https?:\/\/)?(www\.|m\.|mobile\.)?(youtube\.com|youtu\.be|instagram\.com|instagr\.am|t\.me|telegram\.me|telegram\.dog|x\.com|twitter\.com|facebook\.com|fb\.com|fb\.me|whatsapp\.com|wa\.me)(\/|$)/i;
const IMP_SINGLE=/\/(listing|listings|item|items|product|products|ads?|p|l)\//i;
const IMP_NOWEB="This box is only for your website seller-profile link. YouTube, Instagram, Telegram, X and Facebook links have their own place - add those with New listing.";
function impCode(){const a=new Uint8Array(6);crypto.getRandomValues(a);let o="DFX-";for(const b of a)o+=IMP_AB[b%32];return o}
function impUrl(raw){
 const v=str(raw,400);if(!v)bad("Paste your profile link from that website");
 if(IMP_NO.test(v))bad(IMP_NOWEB);
 let u;try{u=new URL(/^https?:\/\//i.test(v)?v:"https://"+v)}catch(e){bad(IMP_NOWEB)}
 if(!/^https?:$/.test(u.protocol)||!/\./.test(u.hostname))bad(IMP_NOWEB);
 const host=u.hostname.toLowerCase().replace(/^www\./,"");
 if(host==="digiflix.co.in")bad("This box is for your profile on another website - your DigiFlix listings are already here");
 if(IMP_SINGLE.test(u.pathname)||/\/\d{3,}\/?$/.test(u.pathname))bad("That is one listing link. Paste your seller profile link - the page that shows all your channels.");
 if(!u.pathname.replace(/\//g,""))bad("Paste your seller profile link - the page that shows all your channels, not the website home page.");
 return {url:u.origin+u.pathname+(u.search||""),site:host}}
const impAbs=(u,b)=>{try{return new URL(String(u),b).toString()}catch(e){return ""}};
function impNum(s){const m=String(s==null?"":s).replace(/,/g,"").match(/(\d+(?:\.\d+)?)\s*([KMB])?/i);if(!m)return 0;const n=parseFloat(m[1]);const u=(m[2]||"").toUpperCase();return Math.round(n*(u==="B"?1e9:u==="M"?1e6:u==="K"?1e3:1))}
function impTxt(h){return String(h==null?"":h).replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&quot;/gi,"\"").replace(/&#39;/gi,"'").replace(/\s+/g," ").trim()}
function impMeta(h){const o={};for(const t of (String(h==null?"":h).match(/<meta\b[^>]*>/gi)||[])){const k=(t.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i)||[])[1];const v=(t.match(/content\s*=\s*["']([^"']*)["']/i)||[])[1];if(k&&v&&o[k.toLowerCase()]==null)o[k.toLowerCase()]=v}return o}
function impChannels(html,base){const H=String(html==null?"":html);const out=[],seen={};const re=/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]{0,800}?)<\/a>/gi;let m;
 while((m=re.exec(H))&&out.length<120){
  const href=impAbs(m[1],base);if(!/^https?:\/\//i.test(href))continue;
  let pf="";for(const [r,n] of IMP_CH)if(r.test(href)){pf=n;break}if(!pf)continue;
  const inner=impTxt(m[2]);const title=(inner.split(/[|.\u2022]/)[0]||"").trim();if(title.length<2)continue;
  const key=pf+"|"+href.split(/[?#]/)[0].toLowerCase();if(seen[key])continue;seen[key]=1;
  const nums=inner.match(/(\d[\d.,]*\s*[KMB]?)\s*(subscribers?|members?|followers?|views?|videos?|posts?)/gi)||[];
  const g=k=>{for(const s of nums){if(new RegExp(k,"i").test(s))return impNum(s)}return 0};
  out.push({platform:pf,url:href,title:title.slice(0,100),subs:g("subscrib|member|follower"),views:g("view"),videos:g("video|post")})}
 return out}
async function impPage(url){
 const ac=new AbortController();const tm=setTimeout(()=>{try{ac.abort()}catch(e){}},8000);
 try{const r=await fetch(url,{signal:ac.signal,redirect:"follow",headers:{"user-agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36","accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","accept-language":"en-IN,en;q=0.9"}});
  const html=r.status<400?String(await r.text()).slice(0,800000):"";
  return {ok:r.status<400,status:r.status,html}
 }catch(e){return {ok:false,status:0,html:"",err:String(e&&e.message||e).slice(0,120)}}
 finally{clearTimeout(tm)}}
function impProfile(html,base){const m=impMeta(html);const ti=(String(html==null?"":html).match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1];
 const name=str(m["og:title"]||m["twitter:title"]||impTxt(ti),80);
 const bio=str(m["og:description"]||m["description"]||m["twitter:description"]||"",900);
 const av=str(m["og:image"]||m["twitter:image"]||"",400);
 return {name,bio,avatar:av?impAbs(av,base):"",channels:impChannels(html,base)}}
`;
const B3=String.raw`
 /* --- v16.50: IMPORT A PROFILE FROM ANOTHER MARKETPLACE (seller side) ---
    The code is made and kept on the server; the other website's page is read by the server.
    A page that cannot be read leaves the request pending for the support team - never approved. */
 if(a==="import"&&b==="start"&&M==="POST"){needActive();await rate(env,"impst:"+u.id,12,86400000);const x=await body();const {url:iu,site}=impUrl(x.url);
  const old=await env.DB.prepare("SELECT id,code FROM import_reqs WHERE user_id=? AND url=? AND status IN ('new','pending') ORDER BY id DESC LIMIT 1").bind(u.id,iu).first();
  const code=old?old.code:impCode();const t=now();
  if(old)await env.DB.prepare("UPDATE import_reqs SET site=?,checked_at=NULL,found=0 WHERE id=?").bind(site,old.id).run();
  else await env.DB.prepare("INSERT INTO import_reqs(user_id,site,url,code,status,created_at) VALUES(?,?,?,?,'new',?)").bind(u.id,site,iu,code,t).run();
  await audit(env,u.id,"import.start",null,{site,url:iu});
  return J({ok:true,code,url:iu,site})}
 if(a==="import"&&b==="check"&&M==="POST"){needActive();await rate(env,"impck:"+u.id,20,86400000);
  const r=await env.DB.prepare("SELECT * FROM import_reqs WHERE user_id=? AND status IN ('new','pending') ORDER BY id DESC LIMIT 1").bind(u.id).first();
  if(!r)bad("Press Continue with your profile link first");
  const p=await impPage(r.url);const t=now();
  if(!p.ok){await env.DB.prepare("UPDATE import_reqs SET status='pending',found=0,note=?,checked_at=? WHERE id=?").bind("Could not read the page"+(p.status?" (HTTP "+p.status+")":"")+" - support will check it by hand.",t,r.id).run();
   return J({ok:true,status:"pending",found:false,site:r.site,msg:"We could not open your profile page just now. Your request is with the DigiFlix support team - they will check it manually within 24 hours."})}
  const hit=new RegExp(r.code.replace(/-/g,"[-\\s]?"),"i").test(p.html);
  const prof=impProfile(p.html,r.url);
  await env.DB.prepare("UPDATE import_reqs SET status='pending',found=?,note=?,data=?,checked_at=? WHERE id=?").bind(hit?1:0,hit?"Code found in the profile page":"Code not found in the page yet - support will check by hand",JSON.stringify(prof).slice(0,20000),t,r.id).run();
  return J({ok:true,status:"pending",found:hit,site:r.site,msg:hit?"Your code is on that profile. Your request is now with the DigiFlix support team - they will check it manually within 24 hours.":"We could not see the code on that page yet. Your request is still with the DigiFlix support team - they will check it manually within 24 hours."})}
 if(a==="import"&&b==="mine"&&M==="GET"){need();const r=await env.DB.prepare("SELECT id,site,url,code,status,found,note,created_at,checked_at,reviewed_at FROM import_reqs WHERE user_id=? ORDER BY id DESC LIMIT 1").bind(u.id).first();
  return J({req:r?{...r,lid:"IMP"+(1000+Number(r.id))}:null})}
`;
const B4=String.raw`
  /* v16.50: Import requests from another marketplace - Pass brings the profile photo, bio and every channel of that profile into the seller's account. KYC is never imported. */
  if(sec==="imports"&&!c&&M==="GET"){const st=["pending","new","passed","rejected","all"].includes(url.searchParams.get("s"))?url.searchParams.get("s"):"pending";
   const r=await env.DB.prepare("SELECT i.*,u.name uname,u.email uemail,u.avatar uav,u.kyc_status ukyc FROM import_reqs i LEFT JOIN users u ON u.id=i.user_id "+(st==="all"?"":"WHERE i.status=?")+" ORDER BY i.id DESC LIMIT 200").bind(...(st==="all"?[]:[st])).all();
   const rows=r.results.map(i=>{let d={},li=[];try{d=JSON.parse(i.data||"{}")}catch(e){}try{li=JSON.parse(i.listing_ids||"[]")}catch(e){}
    return {id:i.id,lid:"IMP"+(1000+Number(i.id)),user:{id:i.user_id,name:i.uname||"User",email:i.uemail,avatar:i.uav,kyc:i.ukyc==="approved"},site:i.site,url:i.url,code:i.code,status:i.status,found:!!i.found,note:i.note||"",name:d.name||"",bio:d.bio||"",avatar:d.avatar||"",channels:d.channels||[],created_at:i.created_at,checked_at:i.checked_at,reviewed_at:i.reviewed_at,listings:li}});
   const cc=await env.DB.batch(["new","pending","passed","rejected"].map(k=>env.DB.prepare("SELECT count(*) n FROM import_reqs WHERE status=?").bind(k)));
   return J({imports:rows,counts:{new:cc[0].results[0].n,pending:cc[1].results[0].n,passed:cc[2].results[0].n,rejected:cc[3].results[0].n}})}
  if(sec==="imports"&&c&&M==="POST"){const x=await body();const i=await env.DB.prepare("SELECT * FROM import_reqs WHERE id=?").bind(int(c)).first();if(!i)nf("Import request not found");const act=x.action;
   if(act==="reject"){if(i.status==="passed")bad("This import is already passed - the seller's account has the data");const why=str(x.reason,300)||"Could not verify the code on that profile";
    await env.DB.prepare("UPDATE import_reqs SET status='rejected',note=?,reviewed_at=?,reviewed_by=? WHERE id=?").bind(why,now(),u.id,i.id).run();
    await notify(env,i.user_id,"Import request not approved",why+" You can fix the profile and send the request again.","#/mylistings");
    await audit(env,u.id,"admin.import_reject",i.id,{reason:why});return J({ok:true})}
   if(act!=="pass")bad("Unknown action");
   if(i.status==="passed")bad("This import is already passed");
   const usr=await env.DB.prepare("SELECT id,name,avatar,bio FROM users WHERE id=?").bind(i.user_id).first();if(!usr)nf("That seller's account is not found");
   let d={};try{d=JSON.parse(i.data||"{}")}catch(e){}
   const nm=str(x.name,60)||str(d.name,60);const av=str(x.avatar,400)||str(d.avatar,400);const bio=str(x.bio,900)||str(d.bio,900);
   if(av&&!/^https?:\/\//i.test(av))bad("The photo must be a link (https://...) - an import never needs a file upload");
   const set=[],val=[];if(nm){set.push("name=?");val.push(nm)}if(av){set.push("avatar=?");val.push(av)}if(bio){set.push("bio=?");val.push(bio)}
   if(set.length){val.push(usr.id);await env.DB.prepare("UPDATE users SET "+set.join(",")+" WHERE id=?").bind(...val).run()}
   const chs=Array.isArray(x.channels)?x.channels:(Array.isArray(d.channels)?d.channels:[]);const made=[];const t=now();
   for(const ch of chs.slice(0,60)){
    const title=str(ch&&ch.title,100);if(!title)continue;
    const pf=["YouTube","Telegram","Facebook","Instagram","X"].includes(str(ch&&ch.platform,20))?str(ch&&ch.platform,20):"YouTube";
    const rr=await env.DB.prepare("INSERT INTO listings(seller_id,platform,url,handle,title,logo,subs,videos,views,category,price,description,verify_code,ownership_verified,verified_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,'unverified',?,?)")
     .bind(usr.id,pf,str(ch&&ch.url,400),"",title,av,Math.max(0,int(ch&&ch.subs)),Math.max(0,int(ch&&ch.videos)),Math.max(0,int(ch&&ch.views)),"",0,bio,i.code,t,t,t).run();
    made.push(lid(rr.meta&&rr.meta.last_row_id||0))}
   await env.DB.prepare("UPDATE import_reqs SET status='passed',reviewed_at=?,reviewed_by=?,listing_ids=? WHERE id=?").bind(t,u.id,JSON.stringify(made),i.id).run();
   await notify(env,i.user_id,"Profile imported",(made.length?made.length+" channel"+(made.length===1?"":"s")+" added to your listings - set the price and finish each one.":"Your profile details are updated.")+" Open My Listings.","#/mylistings");
   await audit(env,u.id,"admin.import_pass",i.id,{channels:made.length,found:!!i.found,site:i.site});
   return J({ok:true,listings:made})}
`;
function clean(t){return t.replace(/^\n+/,"").replace(/\s+$/,"");}
function after(text,anchor,block,label){
  const i=text.indexOf(anchor);
  if(i<0){console.error("patch-import: anchor not found ["+label+"]");process.exit(1);}
  const eol=text.indexOf("\n",i);
  const cut=eol<0?text.length:eol+1;
  return text.slice(0,cut)+block+"\n"+text.slice(cut);
}
function before(text,anchor,block,label){
  const i=text.indexOf(anchor);
  if(i<0){console.error("patch-import: anchor not found ["+label+"]");process.exit(1);}
  return text.slice(0,i)+block+"\n"+text.slice(i);
}
let useTxt=false;
try{useTxt=fs.existsSync(TXT);}catch(e){}
let s=fs.readFileSync(SRC,"utf8");
if(s.indexOf("import_reqs")>=0){console.log("patch-import: already applied, nothing to do");process.exit(0);}
if(useTxt){
  const raw=fs.readFileSync(TXT,"utf8");
  const parts=raw.split(/^---BLOCK([1-4])---[ \t]*\r?\n/m);
  const B={};
  for(let i=1;i+1<parts.length;i+=2)B[parts[i]]=clean(parts[i+1]);
  if(B["1"]&&B["2"]&&B["3"]&&B["4"]){
    s=after(s,'"CREATE INDEX IF NOT EXISTS ix_xfer_new ON email_transfers(new_email)",',B["1"],"migr");
    s=before(s,"/* ---------- API ---------- */",B["2"],"api");
    s=before(s,"/* --- KYC --- */",B["3"],"kyc");
  }else{useTxt=false;}
}
if(!useTxt){
  s=after(s,'"CREATE INDEX IF NOT EXISTS ix_xfer_new ON email_transfers(new_email)",',clean(B1),"migr");
  s=before(s,"/* ---------- API ---------- */",clean(B2),"api");
  s=before(s,"/* --- KYC --- */",clean(B3),"kyc");
}
const c=s.indexOf("owner-only below");
if(c<0){console.error("patch-import: anchor not found [owner-comment]");process.exit(1);}
const oi=s.indexOf("owner();",c);
if(oi<0){console.error("patch-import: anchor not found [owner-call]");process.exit(1);}
const eol=s.indexOf("\n",oi);
const cut=eol<0?s.length:eol+1;
s=s.slice(0,cut)+clean(B4)+"\n"+s.slice(cut);
fs.writeFileSync(SRC,s);
const ok=s.indexOf("IMP_NO")>=0&&s.indexOf('a==="import"')>=0&&s.indexOf("admin.import_pass")>=0&&s.indexOf("CREATE TABLE IF NOT EXISTS import_reqs")>=0;
console.log("patch-import: applied, bytes="+s.length+", checks="+(ok?"ok":"FAILED"));
if(!ok)process.exit(1);
