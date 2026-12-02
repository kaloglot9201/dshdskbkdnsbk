App.settings.define({
  title: "Счётчик ходов",
  fields: [
    { key: "show", type: "toggle", label: "Показывать счётчик", default: true },
    { key: "prefix", type: "text", label: "Подпись", default: "Ход" },
    { key: "mode", type: "select", label: "Что считать", default: "user", scope: "session",
      options: [{ value: "user", label: "Только мои ходы" }, { value: "all", label: "Все записи" }],
      hint: "Эта настройка своя у каждой сессии." },
  ],
});

const hud = App.ui.addHud({ id: "turns" });
function update() {
  if (!App.session.info() || !App.settings.get("show")) { hud.set(""); return; }
  const n = App.settings.get("mode") === "all" ? App.story.get().length : App.story.turns();
  hud.set(App.settings.get("prefix") + " " + n);
}
["sessionOpen", "sessionClose", "inputSent", "turnEnd", "entriesChanged"].forEach((e) => App.on(e, update));
App.settings.onChange(update);
update();
