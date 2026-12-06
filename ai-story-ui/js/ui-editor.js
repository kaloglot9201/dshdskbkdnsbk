import { $, esc, uid, clone, DEF_SYS } from './utils.js';
import { state } from './store.js';
import { jget, jpost, api } from './api.js';
import { renderCards } from './ui-cards.js';
import { toast, save, flushSave, applyMods, render, renderModList } from './app.js';
import { renderHome, closeAct, showHome } from './ui-home.js';

const S = state.S;
let PRESETS = null;
const edState = () => JSON.stringify([state.ED.meta, S.cards, S.sys, S.persona, S.note, S.noteDepth, S.mods]);

export function restoreBackup() {
  const b = state.ED.backup;
  S.entries = b.entries; S.cards = b.cards; S.sys = b.sys; S.persona = b.persona; S.note = b.note; S.noteDepth = b.noteDepth; S.mods = b.mods; S.modData = b.modData;
}
export async function openEditor(kind, id, tab) {
  closeAct();
  let d, isNew = false;
  if (id === null) {
    isNew = true;
    d = { id: "c" + uid(), name: "Новый сценарий", desc: "", opening: "", cover: "", cards: [], sys: DEF_SYS, persona: "", note: "", noteDepth: 2, mods: [], modData: {}, created: Date.now() };
  } else if (state.CUR && state.CUR.kind === kind && state.CUR.id === id) {
    d = { name: state.CUR.meta.name, cover: state.CUR.meta.cover, scenarioName: state.CUR.meta.scenarioName, scenarioId: state.CUR.meta.scenarioId, created: state.CUR.meta.created, entries: S.entries, cards: S.cards, sys: S.sys, persona: S.persona, note: S.note, noteDepth: S.noteDepth, mods: S.mods, modData: S.modData };
  } else {
    d = await jget("/api/store/" + kind + "/" + id);
  }
  state.ED = { kind, id: isNew ? d.id : id, isNew, live: !!(state.CUR && !isNew && state.CUR.kind === kind && state.CUR.id === id),
    backup: { entries: S.entries, cards: S.cards, sys: S.sys, persona: S.persona, note: S.note, noteDepth: S.noteDepth, mods: S.mods, modData: S.modData },
    meta: { name: d.name || "Без названия", desc: d.desc || "", opening: d.opening || "", cover: d.cover || "", scenarioId: d.scenarioId || null, scenarioName: d.scenarioName || "", created: d.created || Date.now() } };
  S.entries = kind === "sessions" ? (d.entries || []) : [];
  S.cards = clone(d.cards || []);
  S.sys = d.sys != null ? d.sys : DEF_SYS; S.persona = d.persona || ""; S.note = d.note || ""; S.noteDepth = d.noteDepth != null ? d.noteDepth : 2;
  S.mods = clone(d.mods || []); S.modData = clone(d.modData || {});
  state.ED.snap = edState();
  fillEditor(); showETab(tab || "main");
  $("mEd").classList.add("on"); document.body.style.overflow = "hidden";
}
export async function loadPresets() {
  if (PRESETS === null) { try { PRESETS = await jget("/api/covers"); } catch (e) { PRESETS = []; } }
  $("edPresets").innerHTML = PRESETS.map(f => '<img src="/covers/' + f + '" data-c="/covers/' + f + '" alt="">').join("");
  markPreset();
}
function markPreset() { document.querySelectorAll("#edPresets img").forEach(i => i.classList.toggle("sel", !!state.ED && state.ED.meta.cover === i.dataset.c)); }
$("edPresets").addEventListener("click", e => { const i = e.target.closest("img"); if (!i || !state.ED) return; state.ED.meta.cover = i.dataset.c; setCover(); });
function setCover() {
  const c = state.ED.meta.cover; markPreset();
  $("edCover").style.backgroundImage = c ? "url(" + c + ")" : "none";
  $("edCoverEmpty").style.display = c ? "none" : "grid";
}
export function fillEditor() {
  const scen = state.ED.kind === "scenarios";
  $("edTitle").textContent = scen ? (state.ED.isNew ? "Новый сценарий" : "Редактор сценария") : "Редактор сессии";
  $("edName").value = state.ED.meta.name || ""; $("edDesc").value = state.ED.meta.desc || ""; $("edOpen").value = state.ED.meta.opening || "";
  document.querySelectorAll("#mEd [data-only]").forEach(el => { el.style.display = el.dataset.only === (scen ? "scen" : "sess") ? "" : "none"; });
  $("edSessInfo").textContent = scen ? "" : ((state.ED.meta.scenarioName ? "Создана из сценария: " + state.ED.meta.scenarioName + ". " : "Без сценария. ") + "Записей: " + S.entries.length + ".");
  $("fSys").value = S.sys; $("fPersona").value = S.persona; $("fNote").value = S.note; $("fDepth").value = S.noteDepth;
  setCover(); renderCards(); loadPresets();
}
function showETab(t) {
  document.querySelectorAll("#edTabs button").forEach(b => b.classList.toggle("sel", b.dataset.e === t));
  document.querySelectorAll("#mEd .pane").forEach(p => p.classList.toggle("on", p.id === "e-" + t));
  if (t === "cards") renderCards();
  if (t === "mods") renderModList($("edModList"), "draft");
  $("mEd").scrollTop = 0;
}
document.querySelectorAll("#edTabs button").forEach(b => b.onclick = () => showETab(b.dataset.e));
[["edName", "name"], ["edDesc", "desc"], ["edOpen", "opening"]].forEach(([id, k]) => { $(id).addEventListener("input", () => { if (state.ED) state.ED.meta[k] = $(id).value; }); });

function pickImage(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        const s = Math.min(im.width, im.height), c = document.createElement("canvas");
        c.width = c.height = 480;
        c.getContext("2d").drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 480, 480);
        res(c.toDataURL("image/jpeg", 0.82));
      };
      im.onerror = rej; im.src = fr.result;
    };
    fr.onerror = rej; fr.readAsDataURL(file);
  });
}
$("edCoverFile").onchange = async e => {
  const f = e.target.files[0]; if (!f || !state.ED) return;
  try { state.ED.meta.cover = await pickImage(f); setCover(); } catch (err) { alert("Не удалось открыть картинку"); }
  e.target.value = "";
};
$("edCoverClear").onclick = () => { if (state.ED) { state.ED.meta.cover = ""; setCover(); } };
function closeEditorUi() { $("mEd").classList.remove("on"); document.body.style.overflow = ""; }
$("edCancel").onclick = () => {
  if (!state.ED) return;
  if (edState() !== state.ED.snap && !confirm("Отменить несохранённые изменения?")) return;
  restoreBackup(); state.ED = null; closeEditorUi();
};
$("edSave").onclick = async () => {
  if (!state.ED) return;
  const e = state.ED, m = e.meta;
  if (!(m.name || "").trim()) m.name = e.kind === "sessions" ? "Без названия" : "Новый сценарий";
  if (e.live) {
    Object.assign(state.CUR.meta, { name: m.name, cover: m.cover });
    state.ED = null; await flushSave(); await applyMods(); render();
  } else {
    const rec = Object.assign({ id: e.id }, m, { entries: e.kind === "sessions" ? S.entries : [], cards: S.cards, sys: S.sys, persona: S.persona, note: S.note, noteDepth: S.noteDepth, mods: S.mods, modData: S.modData, updated: Date.now() });
    await jpost("/api/store/" + e.kind + "/" + e.id, rec);
    restoreBackup(); state.ED = null;
  }
  closeEditorUi();
  if (!state.CUR) renderHome();
};

$("sesEdit").onclick = () => {
  if (!state.CUR) return;
  $("menu").classList.remove("on"); document.body.style.overflow = "";
  openEditor("sessions", state.CUR.id);
};
$("sesHome").onclick = async () => { $("menu").classList.remove("on"); document.body.style.overflow = ""; await flushSave(); showHome(); };
$("sesDel").onclick = async () => {
  if (!state.CUR || !confirm("Удалить эту сессию безвозвратно?")) return;
  const id = state.CUR.id; clearTimeout(state.saveT); state.CUR = null;
  await api("/api/store/sessions/" + id, { method: "DELETE" });
  showHome();
};
$("sesToScen").onclick = async () => {
  if (!state.CUR) return;
  const id = "c" + uid(), now = Date.now();
  const sc = { id, name: (state.CUR.meta.name || "Сценарий") + " (сценарий)", cover: state.CUR.meta.cover || "", desc: "", opening: (S.entries[0] && S.entries[0].t === "ai") ? S.entries[0].text : "", created: now, updated: now,
    cards: clone(S.cards), sys: S.sys, persona: S.persona, note: S.note, noteDepth: S.noteDepth, mods: clone(S.mods), modData: clone(S.modData) };
  await jpost("/api/store/scenarios/" + id, sc);
  $("sesInfo").textContent = "Сценарий создан: " + sc.name + ". Найди его на главной в ряду «Сценарии».";
};