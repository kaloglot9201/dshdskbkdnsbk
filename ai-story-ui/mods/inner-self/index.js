// Inner Self: карточки внутренних мыслей персонажей.
// Ты создаёшь обычную карточку персонажа (например «Капитан Волк») и вписываешь её название в настройках мода.
// Каждые N ходов мод просит ИИ перечитать историю, сравнить её с прежними мыслями и переписать их.

const TITLE = "Мысли: ";
const DEFAULT_SYSTEM =
  "You maintain the private inner thoughts of a character in an interactive story. " +
  "You are given the character card, the character's previous inner thoughts and the story so far. " +
  "Never contradict the story and never invent major facts. Write in the same language as the story text. " +
  "Output ONLY the thoughts: first person, present tense, 3 to 6 sentences, no quotation marks, no narration, no headings.";

App.settings.define({
  title: "Inner Self: мысли персонажей",
  fields: [
    { type: "hint", label: "Создай карточку персонажа и впиши её название ниже. Мод сам создаст рядом карточку «Мысли: имя» и будет переписывать её." },
    { key: "names", type: "textarea", scope: "session", default: "", label: "Персонажи (названия карточек, по одному в строке)" },
    { key: "interval", type: "slider", scope: "session", default: 5, min: 1, max: 30, step: 1, label: "Обновлять мысли каждые N ходов" },
    { key: "hud", type: "toggle", scope: "session", default: true, label: "Показывать счётчик сверху" },
    { type: "button", label: "Обновить мысли сейчас", onClick: () => update("manual") },
    { type: "button", label: "Сбросить счётчик (начать с нуля)", onClick: () => resetCounter() },
    { type: "header", label: "Как ИИ думает" },
    { key: "storyTokens", type: "slider", default: 6000, min: 1000, max: 14000, step: 500, label: "Сколько истории читать (токены)", hint: "Ограничено размером контекста модели. Более старое ИИ знает из прежних мыслей." },
    { key: "thoughtTokens", type: "slider", default: 220, min: 80, max: 500, step: 10, label: "Длина мыслей (токены)" },
    { key: "temp", type: "slider", default: 0.7, min: 0, max: 1.5, step: 0.05, label: "Temperature" },
    { key: "prefix", type: "text", default: "{name}'s private thoughts (never spoken aloud): ", label: "Начало текста карточки мыслей", hint: "{name} заменяется на имя персонажа. Этот текст попадёт в запрос к основной модели." },
    { key: "inject", type: "select", scope: "session", default: "keys", label: "Когда подавать мысли основной модели",
      options: [{ value: "keys", label: "Когда упоминается персонаж (по ключевым словам)" }, { value: "always", label: "Всегда, в каждом запросе" }],
      hint: "«Всегда» закрепляет карточки мыслей: они идут в каждый запрос и занимают место в контексте." },
    { key: "keep", type: "toggle", default: true, label: "Сохранять прошлые версии мыслей в заметках карточки" },
    { key: "system", type: "textarea", default: DEFAULT_SYSTEM, label: "Инструкция для ИИ" },
    { type: "button", label: "Сбросить инструкцию", onClick: () => App.settings.set("system", DEFAULT_SYSTEM) },
  ],
});

const hud = App.ui.addHud({ id: "inner" });
let running = false;
const norm = (s) => String(s || "").trim().toLowerCase();

function names() {
  return String(App.settings.get("names") || "").split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
}
function ensureInit() {
  if (!App.session.info()) return false;
  if (App.storage.get("base", null) === null) {
    App.storage.set("base", App.story.turns());
    App.storage.set("block", 0);
  }
  return true;
}
function since() {
  return Math.max(0, App.story.turns() - App.storage.get("base", 0));
}
function interval() {
  return Math.max(1, Math.floor(App.settings.get("interval")) || 1);
}
function resetCounter() {
  if (!App.session.info()) return;
  App.storage.set("base", App.story.turns());
  App.storage.set("block", 0);
  hudUpdate();
  App.ui.toast("Счётчик сброшен");
}
function hudUpdate() {
  if (!App.session.info() || !App.settings.get("hud") || !names().length) { hud.set(""); return; }
  if (running) { hud.set("Мысли: обновляю..."); return; }
  hud.set("Мысли: " + (since() % interval()) + "/" + interval());
}
function check() {
  if (!ensureInit()) return;
  const block = Math.floor(since() / interval());
  const last = App.storage.get("block", 0);
  if (block > last) { App.storage.set("block", block); update("auto"); }
  else if (block < last) App.storage.set("block", block);
  hudUpdate();
}

function prefixFor(name) {
  return String(App.settings.get("prefix") || "").replace(/\{name\}/g, name);
}

async function update(reason) {
  if (running || !App.session.info()) return;
  const list = names();
  if (!list.length) {
    if (reason === "manual") App.ui.toast("Впиши имена персонажей в настройках мода");
    return;
  }
  running = true; hudUpdate();
  let done = 0;
  try {
    for (const name of list) {
      let cards = App.cards.list();
      const ci = cards.findIndex((c) => norm(c.title) === norm(name));
      if (ci < 0) { App.ui.toast("Нет карточки персонажа: " + name); continue; }
      const ch = cards[ci];
      const tIdx = () => App.cards.list().findIndex((c) => norm(c.title) === norm(TITLE + name));
      const ti = cards.findIndex((c) => norm(c.title) === norm(TITLE + name));
      const prefix = prefixFor(name);
      let prev = ti >= 0 ? (cards[ti].entry || "") : "";
      if (prev.startsWith(prefix)) prev = prev.slice(prefix.length);

      const system = App.settings.get("system");
      const prompt =
        "Character: " + ch.title + "\n" +
        "Character card: " + (ch.entry || "(empty)") + "\n\n" +
        "Previous inner thoughts: " + (prev || "(none yet)") + "\n\n" +
        "Task: Read the story above. Compare it with the previous inner thoughts. Work out what has changed for this character: " +
        "events, relationships, trust, goals, fears, secrets, mood, and who the character was before versus now. " +
        "Then rewrite the character's inner thoughts as they are NOW: keep what is still true, update what changed. " +
        "Output only the thoughts.";
      const outTokens = App.settings.get("thoughtTokens");
      const budget = Math.max(0, Math.min(App.settings.get("storyTokens"), App.util.ctx() - App.util.tok(system + prompt) - outTokens - 300));

      const text = await App.generate({
        system, prompt, includeStory: budget, maxTokens: outTokens, temperature: App.settings.get("temp"),
      });
      if (!text) continue;
      const entry = prefix + text;
      const j = tIdx();
      if (j >= 0) {
        const old = App.cards.list()[j];
        const patch = { entry, pinned: App.settings.get("inject") === "always" };
        if (App.settings.get("keep") && prev)
          patch.notes = (old.notes ? old.notes + "\n\n" : "") + "[" + new Date().toLocaleString("ru-RU") + "]\n" + prev;
        App.cards.update(j, patch);
      } else {
        App.cards.add({ title: TITLE + name, type: "Character", keys: ch.keys || name, entry, pinned: App.settings.get("inject") === "always" });
      }
      done++;
    }
    if (done) App.ui.toast("Мысли персонажей обновлены: " + done);
  } catch (e) {
    App.ui.toast("Inner Self: " + e.message);
  } finally {
    running = false; hudUpdate();
  }
}

App.ui.addTopButton({
  id: "inner-self",
  icon: "💭",
  title: "Обновить мысли персонажей",
  onClick: () => update("manual"),
});

App.on("turnEnd", check);
App.on("sessionOpen", () => { ensureInit(); hudUpdate(); });
App.on("entriesChanged", hudUpdate);
function syncPins() {
  const pin = App.settings.get("inject") === "always";
  App.cards.list().forEach((c, i) => {
    if (c.title.startsWith(TITLE) && !!c.pinned !== pin) App.cards.update(i, { pinned: pin });
  });
}
App.settings.onChange((key) => {
  if (key === "inject" && App.session.info()) syncPins();
  if (key === "interval" && ensureInit()) App.storage.set("block", Math.floor(since() / interval()));
  hudUpdate();
});
ensureInit();
hudUpdate();
