import { $, esc, sleep } from './utils.js';
import { iconHtml } from './icons.js';
import { state } from './store.js';
import { api } from './api.js';
import { ACTIVE, MENU_TABS } from './events.js';
import { PERMS, GEN_USE, ensurePerms, genCanRun, genCommit } from './perms.js';
import { streamChat } from './generate.js';
import { toast, render, save, modError, requestGenPerm } from './app.js';

export let SANDBOX_READY = false;
export let SANDBOX_READY_PROMISE = null;

export function sandboxBoot(){
  if(SANDBOX_READY) return SANDBOX_READY_PROMISE;
  SANDBOX_READY = true;
  const fr = $("sandboxFrame");
  SANDBOX_READY_PROMISE = new Promise(resolve => {
    const onReady = (e) => {
      if(e.data && e.data.__sbx && e.data.type === "ready" && e.source === fr.contentWindow){
        window.removeEventListener("message", onReady);
        resolve();
      }
    };
    window.addEventListener("message", onReady);
  });
  fr.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8">
<style>html,body{margin:0;background:transparent;color:#e9e7e2;font-family:system-ui,sans-serif}</style>
</head><body><script>
(function(){
  const pending = new Map(); let seq = 0;
  function call(method, args){
    return new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      parent.postMessage({ __sbx:true, type:"call", id, method, args }, "*");
    });
  }
  window.addEventListener("message", e => {
    if(!e.data || !e.data.__sbx) return;
    if(e.data.type === "result"){
      const p = pending.get(e.data.id); if(!p) return;
      pending.delete(e.data.id);
      if(e.data.error) p.reject(new Error(e.data.error));
      else p.resolve(e.data.result);
    } else if(e.data.type === "event"){
      window.dispatchEvent(new CustomEvent("sbx:"+e.data.event, { detail:e.data }));
    } else if(e.data.type === "load"){
      const s = document.createElement("script");
      s.src = e.data.url;
      s.onload = () => { try { URL.revokeObjectURL(e.data.url); } catch(_){} };
      document.body.appendChild(s);
    }
  });
  const App = {
    version: 1,
    ui: { toast: (m) => call("ui.toast", [m]), addTopButton: (o) => call("ui.addTopButton", [o]), addBottomButton: (o) => call("ui.addBottomButton", [o]), addMenuTab: (o) => call("ui.addMenuTab", [o]) },
    style: { add: (css) => call("style.add", [css]) },
    story: { get: () => call("story.get", []) },
    storage: { get: (k, d, s) => call("storage.get", [k, d, s]), set: (k, v, s) => call("storage.set", [k, v, s]) },
    files: { write: (name, data) => call("files.write", [name, data]) },
    generate: (o) => call("generate", [o]),
  };
  parent.postMessage({ __sbx:true, type:"ready" }, "*");
  window.__App = App;
})();
<\/script></body></html>`;
  return SANDBOX_READY_PROMISE;
}

export function loadSandboxMod(man){
  const ready = sandboxBoot();
  const fr = $("sandboxFrame");
  fr.dataset.modId = man.id;
  
  if(!ACTIVE[man.id]) ACTIVE[man.id] = { mod: { id: man.id, name: man.name, version: man.version }, _fields: null, _onSet: [], _cleanup: [] };
  
  const code = man.js || "index.js";
  return Promise.all([
    api("/mods/"+man.id+"/"+code).then(r => r.text()),
    ready
  ]).then(([src]) => {
    const blob = new Blob([src], { type: "text/javascript" });
    const url = URL.createObjectURL(blob);
    fr.contentWindow.postMessage({ __sbx:true, type:"load", url, modId:man.id, modName:man.name }, "*");
  }).catch(e => modError(man.id, e));
}

const SANDBOX_HANDLERS = {
  "ui.toast": ([m]) => { toast(String(m||"")); return true; },
  "ui.addTopButton": ([o]) => {
    const id = "sbx:" + (o.id || Math.random().toString(36).slice(2));
    const b = document.createElement("button");
    b.dataset.sbx = id;
    b.innerHTML = iconHtml(o.icon);
    b.title = o.title || "";
    b.onclick = () => $("sandboxFrame").contentWindow.postMessage({ __sbx:true, type:"event", id, event:"click" }, "*");
    document.querySelector(".fab").insertBefore(b, $("bSet"));
    const A = ACTIVE[$("sandboxFrame").dataset.modId];
    if(A) A._cleanup.push(() => b.remove());
    return id;
  },
  "ui.addBottomButton": ([o]) => {
    const id = "sbx:" + (o.id || Math.random().toString(36).slice(2));
    const b = document.createElement("button");
    b.className = "pill";
    b.dataset.sbx = id;
    b.innerHTML = (o.icon ? iconHtml(o.icon) : "") + "<span>" + esc(o.label||"") + "</span>";
    b.onclick = () => $("sandboxFrame").contentWindow.postMessage({ __sbx:true, type:"event", id, event:"click" }, "*");
    $("pills").appendChild(b);
    const A = ACTIVE[$("sandboxFrame").dataset.modId];
    if(A) A._cleanup.push(() => b.remove());
    return id;
  },
  "ui.addMenuTab": ([o]) => {
    const tid = "sbx-" + (o.id || Math.random().toString(36).slice(2));
    const btn = document.createElement("button");
    btn.dataset.t = tid; btn.dataset.scope = o.scope || "session"; btn.textContent = o.title || o.id;
    btn.onclick = () => document.querySelector("#tabs button[data-t='"+tid+"']")?.click();
    $("tabs").insertBefore(btn, $("tabPlus"));
    const pane = document.createElement("div");
    pane.className = "pane"; pane.id = "p-" + tid;
    pane.innerHTML = '<div class="hint">Мод ещё не отрисовал вкладку (нужен следующий блок).</div>';
    $("menu").querySelector(".done").before(pane);
    MENU_TABS[tid] = { mod: "sbx", render: () => {} };
    const A = ACTIVE[$("sandboxFrame").dataset.modId];
    if(A) A._cleanup.push(() => { btn.remove(); pane.remove(); delete MENU_TABS[tid]; });
    return tid;
  },
  "style.add": ([css]) => {
    const s = document.createElement("style");
    s.dataset.sbx = "1"; s.textContent = String(css || "");
    document.head.appendChild(s);
    const A = ACTIVE[$("sandboxFrame").dataset.modId];
    if(A) A._cleanup.push(() => s.remove());
    return true;
  },
  "story.get": () => JSON.parse(JSON.stringify(state.S.entries)),
  "storage.get": ([k, def, scope]) => {
    const modId = $("sandboxFrame").dataset.modId;
    const bag = scope === "global" ? (state.S.modGlobalData[modId] || {}) : ((state.S.modData||{})[modId] || {});
    return k in bag ? bag[k] : def;
  },
  "storage.set": ([k, v, scope]) => {
    const modId = $("sandboxFrame").dataset.modId;
    if(scope === "global"){ (state.S.modGlobalData[modId] = state.S.modGlobalData[modId] || {})[k] = v; }
    else { state.S.modData = state.S.modData || {}; (state.S.modData[modId] = state.S.modData[modId] || {})[k] = v; }
    save();
    return true;
  },
  "files.write": ([name, data]) => {
    const modId = $("sandboxFrame").dataset.modId;
    if(!/^[\w.-]{1,64}$/.test(String(name||""))) throw new Error("bad filename");
    return fetch("/api/mods/"+modId+"/files/"+encodeURIComponent(name), { method:"POST", body: String(data||"") })
      .then(r => r.ok ? true : Promise.reject(new Error("HTTP "+r.status)));
  },
  "generate": async ([o]) => {
    const modId = $("sandboxFrame").dataset.modId;
    while (state.busy) await sleep(150);
    state.busy = true; render();
    try {
      const prompt = String((o && o.prompt) || "");
      const system = String((o && o.system) || "You are a helpful assistant.");
      const tokens = Math.ceil((prompt.length + system.length) / 3.2) + (o.maxTokens || 300);
      const chk = genCanRun(modId, tokens);
      if (!chk.ok) {
        if (chk.reason === "blocked") throw new Error("blocked");
        const allowed = await requestGenPerm(modId, tokens);
        if (!allowed) throw new Error("denied");
      }
      const messages = [{ role:"system", content:system }, { role:"user", content:prompt }];
      let out = "";
      await streamChat(messages, o.maxTokens || 300, p => { out += p; }, null, { temp:o.temperature, top_p:o.topP });
      genCommit(modId, tokens);
      return out;
    } finally {
      state.busy = false; render();
    }
  },
  "session.info": () => state.CUR && state.CUR.kind === "sessions" ? { id: state.CUR.id, name: state.CUR.meta.name, scenario: state.CUR.meta.scenarioName } : null,
  "story.turns": () => state.CUR ? state.S.entries.filter(e => e.t === "user").length : 0,
  "cards.list": () => JSON.parse(JSON.stringify(state.S.cards)),
  "cards.add": ([c]) => {
    if(!state.CUR) throw new Error("Нет сессии");
    state.S.cards.push(Object.assign({ title:"", type:"Other", keys:"", entry:"", hint:"", pinned:false }, c));
    save();
    return state.S.cards.length - 1;
  },
  "cards.update": ([i, patch]) => {
    if(!state.CUR || !state.S.cards[i]) throw new Error("Нет карточки");
    Object.assign(state.S.cards[i], patch);
    save();
    return true;
  },
  "settings.define": ([def]) => {
    const modId = $("sandboxFrame").dataset.modId;
    const A = ACTIVE[modId];
    if(!A) return false;
    A._fields = Array.isArray(def) ? def : (def.fields || []);
    A._setTitle = (def && def.title) || modId;
    return true;
  },
  "settings.get": ([k]) => {
    const modId = $("sandboxFrame").dataset.modId;
    const A = ACTIVE[modId];
    const f = (A && A._fields || []).find(x => x.key === k);
    const sess = !!(f && f.scope === "session");
    const bag = sess ? ((state.S.modData||{})[modId]||{}) : ((state.S.modSettings||{})[modId]||{});
    const key = sess ? "__s_"+k : k;
    return key in bag ? bag[key] : (f ? f.default : undefined);
  },
  "settings.set": ([k, v]) => {
    const modId = $("sandboxFrame").dataset.modId;
    const A = ACTIVE[modId];
    const f = (A && A._fields || []).find(x => x.key === k);
    const sess = !!(f && f.scope === "session");
    if(sess) {
      if(!state.CUR || state.CUR.kind !== "sessions") return false;
      state.S.modData = state.S.modData || {}; (state.S.modData[modId] = state.S.modData[modId] || {})["__s_"+k] = v;
    } else {
      state.S.modSettings = state.S.modSettings || {}; (state.S.modSettings[modId] = state.S.modSettings[modId] || {})[k] = v;
    }
    save();
    return true;
  },
};

window.addEventListener("message", async (e) => {
  if(!e.data || !e.data.__sbx) return;
  const fr = $("sandboxFrame");
  if(e.source !== fr.contentWindow) return;
  if(e.data.type === "ready") return;
  if(e.data.type === "call"){
    const h = SANDBOX_HANDLERS[e.data.method];
    if(!h){ fr.contentWindow.postMessage({ __sbx:true, type:"result", id:e.data.id, error:"unknown method" }, "*"); return; }
    try{
      const result = await h(e.data.args || []);
      fr.contentWindow.postMessage({ __sbx:true, type:"result", id:e.data.id, result }, "*");
    }catch(err){
      fr.contentWindow.postMessage({ __sbx:true, type:"result", id:e.data.id, error:String(err && err.message || err) }, "*");
    }
  }
});

export function unloadMod(id){
  const A=ACTIVE[id];if(!A)return;delete ACTIVE[id];
  A._cleanup.slice().reverse().forEach(f=>{try{f()}catch(e){}});
  const fr = $("sandboxFrame");
  if(fr && fr.dataset.modId === id){
    fr.classList.remove("active");
    delete fr.dataset.modId;
  }
}