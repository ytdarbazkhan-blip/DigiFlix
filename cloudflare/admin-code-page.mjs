/* DigiFlix self-host — the owner-only code editor page (served at /admin/code).
 * Plain HTML + JS, no build step, no framework. It talks only to
 * /api/admin/code/* on the same origin, with the site's own session cookie and
 * the site's own CSRF header (x-dfx: 1).
 * NOTE: written without backticks or ${ } so it can live inside this template
 * string safely.
 */
export const ADMIN_CODE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>DigiFlix — Code updater</title>
<style>
:root{--bg:#0f1115;--pan:#171a21;--pan2:#1e222b;--line:#2a2f3a;--tx:#e7eaf0;--dim:#9aa3b2;--acc:#3b82f6;--ok:#22c55e;--bad:#ef4444;--warn:#f59e0b}
*{box-sizing:border-box}
body{margin:0;font:14px/1.45 Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--tx)}
header{display:flex;align-items:center;gap:12px;padding:10px 14px;border-bottom:1px solid var(--line);background:var(--pan);position:sticky;top:0;z-index:5;flex-wrap:wrap}
header b{font-size:15px}
.pill{font-size:12px;color:var(--dim);border:1px solid var(--line);border-radius:999px;padding:3px 9px}
a{color:var(--acc);text-decoration:none}
.wrap{display:grid;grid-template-columns:250px 1fr;height:calc(100vh - 49px)}
aside{border-right:1px solid var(--line);overflow:auto;background:var(--pan)}
aside .hd{padding:8px 12px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);border-bottom:1px solid var(--line)}
.f{display:flex;align-items:center;gap:6px;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid #20242d;color:var(--tx);padding:7px 12px;font:inherit;cursor:pointer}
.f:hover{background:var(--pan2)}
.f.on{background:#22304a}
.f span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12.5px}
.f i{font-style:normal;font-size:10px;padding:1px 5px;border-radius:4px}
.f i.d{background:#3a2f10;color:var(--warn)}
.f i.p{background:#12331f;color:var(--ok)}
main{display:flex;flex-direction:column;min-width:0;overflow:hidden}
.bar{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--line);background:var(--pan);flex-wrap:wrap}
.bar .nm{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px}
.bar .st{font-size:12px;color:var(--dim)}
.sp{flex:1}
button.b{background:var(--pan2);color:var(--tx);border:1px solid var(--line);border-radius:7px;padding:6px 11px;font:inherit;cursor:pointer}
button.b:hover{border-color:#3d4657}
button.b:disabled{opacity:.45;cursor:not-allowed}
button.pri{background:var(--acc);border-color:var(--acc);color:#fff;font-weight:600}
button.dan{color:#ffb4b4;border-color:#5a2a2a}
textarea{flex:1;width:100%;border:0;outline:0;resize:none;background:#0b0d11;color:#dbe3ef;font:12.5px/1.5 ui-monospace,Menlo,Consolas,monospace;padding:12px;tab-size:2}
.split{display:grid;grid-template-rows:1fr 0;flex:1;min-height:0}
.split.pv{grid-template-rows:1fr 46%}
iframe{width:100%;height:100%;border:0;border-top:1px solid var(--line);background:#fff}
#msg{padding:6px 12px;font-size:12.5px;border-top:1px solid var(--line);background:var(--pan);min-height:30px}
#msg.ok{color:var(--ok)}
#msg.bad{color:var(--bad)}
.vers{padding:8px 12px;border-top:1px solid var(--line);background:var(--pan);max-height:150px;overflow:auto;font-size:12.5px}
.vers .hd{padding:0 0 4px;color:var(--dim);font-size:11px;letter-spacing:.08em;text-transform:uppercase}
.vers .v{display:flex;gap:8px;align-items:center;padding:3px 0;border-bottom:1px solid #20242d}
.vers .v span{flex:1;color:var(--dim)}
@media(max-width:760px){.wrap{grid-template-columns:1fr;height:auto}aside{max-height:34vh}}
</style>
</head>
<body>
<header>
  <b>DigiFlix — Code updater</b>
  <span class="pill" id="ver">loading…</span>
  <span class="sp"></span>
  <a href="/" target="_blank" rel="noopener">Open site</a>
  <a href="/#/admin" target="_blank" rel="noopener">Admin panel</a>
</header>
<div class="wrap">
  <aside>
    <div class="hd">Files</div>
    <div id="list"></div>
  </aside>
  <main>
    <div class="bar">
      <span class="nm" id="path">— pick a file —</span>
      <span class="st" id="state"></span>
      <span class="sp"></span>
      <button class="b" id="reload" type="button" disabled>Reload uploaded file</button>
      <button class="b" id="save" type="button" disabled>Save draft</button>
      <button class="b" id="discard" type="button" disabled>Discard draft</button>
      <button class="b" id="preview" type="button" disabled>Preview</button>
      <button class="b pri" id="publish" type="button" disabled>Publish this file</button>
      <button class="b pri" id="publishAll" type="button">Publish all drafts</button>
    </div>
    <div class="split" id="split">
      <textarea id="ed" spellcheck="false" disabled placeholder="Pick a file on the left."></textarea>
      <iframe id="pv" title="Preview" style="display:none"></iframe>
    </div>
    <div class="vers" id="vers" style="display:none"></div>
    <div id="msg"></div>
  </main>
</div>
<script>
(function(){
  var S = { cur: null, base: null, draft: null, published: null, ver: 0, dirty: false };
  function $(id){ return document.getElementById(id); }
  function say(t, bad){ var e = $("msg"); e.textContent = t; e.className = bad ? "bad" : "ok"; }
  function esc(s){ return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function api(path, opt){
    opt = opt || {};
    opt.credentials = "same-origin";
    opt.headers = Object.assign({ "x-dfx": "1" }, opt.headers || {});
    if (opt.body) opt.headers["content-type"] = "application/json";
    return fetch("/api/admin/code/" + path, opt).then(function(r){
      return r.json().catch(function(){ return { error: "HTTP " + r.status }; }).then(function(j){
        if (!r.ok) throw new Error((j && j.error) ? j.error : ("HTTP " + r.status));
        return j;
      });
    });
  }

  function loadFiles(){
    return api("files").then(function(j){
      S.ver = j.code_ver;
      $("ver").textContent = j.code_ver ? ("published code version " + j.code_ver) : "nothing published yet — the site is serving the uploaded files";
      var box = $("list");
      box.innerHTML = "";
      j.files.forEach(function(f){
        var b = document.createElement("button");
        b.type = "button";
        b.className = "f" + (S.cur === f.path ? " on" : "");
        b.innerHTML = "<span>" + esc(f.path) + "</span>" +
          (f.has_draft ? "<i class='d'>draft</i>" : "") +
          (f.pub_ver ? "<i class='p'>v" + f.pub_ver + "</i>" : "");
        b.onclick = function(){ openFile(f.path); };
        box.appendChild(b);
      });
    }).catch(function(e){ say("Could not load the file list: " + e.message, true); });
  }

  function loadVersions(path){
    return api("versions?path=" + encodeURIComponent(path)).then(function(j){
      var box = $("vers");
      if (!j.versions.length){ box.style.display = "none"; box.innerHTML = ""; return; }
      box.style.display = "block";
      box.innerHTML = "<div class='hd'>History for " + esc(path) + "</div>";
      j.versions.forEach(function(v){
        var d = document.createElement("div");
        d.className = "v";
        d.innerHTML = "<b>v" + v.ver + "</b><span>" + esc(new Date(v.created_at).toLocaleString()) +
          " · " + esc(v.by_user || "") + " · " + v.bytes + " bytes" + (v.note ? " · " + esc(v.note) : "") + "</span>";
        var rb = document.createElement("button");
        rb.type = "button"; rb.className = "b dan"; rb.textContent = "Roll back";
        rb.onclick = function(){
          if (!confirm("Roll " + path + " back to v" + v.ver + "? This publishes immediately for everyone.")) return;
          api("rollback", { method: "POST", body: JSON.stringify({ path: path, id: v.id }) })
            .then(function(r){ say("Rolled back " + path + " — now published as v" + r.ver + ".", false); openFile(path); })
            .catch(function(e){ say("Rollback failed: " + e.message, true); });
        };
        d.appendChild(rb);
        box.appendChild(d);
      });
    }).catch(function(){});
  }

  function openFile(path){
    if (S.dirty && !confirm("You have unsaved changes in the editor. Throw them away?")) return;
    S.cur = path;
    S.dirty = false;
    return api("file?path=" + encodeURIComponent(path)).then(function(j){
      S.base = j.base; S.draft = j.draft; S.published = j.published;
      var txt = j.draft !== null ? j.draft : (j.published !== null ? j.published : (j.base !== null ? j.base : ""));
      $("ed").value = txt;
      $("ed").disabled = false;
      $("path").textContent = path;
      $("state").textContent = j.draft !== null ? "draft saved" :
        (j.published !== null ? ("published v" + j.pub_ver) :
        (j.base !== null ? "uploaded file, no changes" : "not in the uploaded bundle"));
      ["reload", "save", "discard", "preview", "publish"].forEach(function(id){ $(id).disabled = false; });
      loadFiles();
      loadVersions(path);
      say("Loaded " + path + " (" + txt.length + " characters).", false);
    }).catch(function(e){ say("Could not open " + path + ": " + e.message, true); });
  }

  $("ed").addEventListener("input", function(){ S.dirty = true; $("state").textContent = "edited, not saved"; });

  $("reload").onclick = function(){
    if (!S.cur) return;
    if (!confirm("Replace the editor with the uploaded file? Unsaved edits are lost.")) return;
    $("ed").value = S.base === null ? "" : S.base;
    S.dirty = true;
    say("Uploaded file loaded into the editor. Press Save draft to keep it.", false);
  };

  $("save").onclick = function(){
    if (!S.cur) return;
    api("draft", { method: "POST", body: JSON.stringify({ path: S.cur, content: $("ed").value }) })
      .then(function(r){ S.dirty = false; say("Draft saved for " + r.path + " (" + r.bytes + " bytes). Nothing is live yet.", false); loadFiles(); loadVersions(S.cur); })
      .catch(function(e){ say("Save failed: " + e.message, true); });
  };

  $("discard").onclick = function(){
    if (!S.cur) return;
    if (!confirm("Throw away the saved draft for " + S.cur + "?")) return;
    api("discard", { method: "POST", body: JSON.stringify({ path: S.cur }) })
      .then(function(){ say("Draft discarded.", false); openFile(S.cur); })
      .catch(function(e){ say("Discard failed: " + e.message, true); });
  };

  $("preview").onclick = function(){
    if (!S.cur) return;
    var go = function(){
      $("split").className = "split pv";
      var f = $("pv");
      f.style.display = "block";
      f.src = "/api/admin/code/preview?t=" + Date.now();
      say("Preview shows the site with your saved drafts. Publish to make it live.", false);
    };
    if (S.dirty) {
      api("draft", { method: "POST", body: JSON.stringify({ path: S.cur, content: $("ed").value }) })
        .then(function(){ S.dirty = false; loadFiles(); go(); })
        .catch(function(e){ say("Save failed: " + e.message, true); });
    } else go();
  };

  $("publish").onclick = function(){
    if (!S.cur) return;
    if (!confirm("Publish " + S.cur + " now? Every visitor sees it immediately.")) return;
    api("publish", { method: "POST", body: JSON.stringify({ paths: [S.cur], note: "publish " + S.cur }) })
      .then(function(r){ say("Published " + r.published.join(", ") + " as code version " + r.ver + ".", false); openFile(S.cur); })
      .catch(function(e){ say("Publish failed: " + e.message, true); });
  };

  $("publishAll").onclick = function(){
    if (!confirm("Publish every saved draft now? Every visitor sees the changes immediately.")) return;
    api("publish", { method: "POST", body: JSON.stringify({ note: "publish all drafts" }) })
      .then(function(r){ say("Published " + r.published.join(", ") + " as code version " + r.ver + ".", false); if (S.cur) openFile(S.cur); else loadFiles(); })
      .catch(function(e){ say("Publish failed: " + e.message, true); });
  };

  loadFiles();
})();
</script>
</body>
</html>
`;
