const DEFAULT_SYSTEM =
  "You write story cards for an interactive fiction world. Output ONLY a short description (3 to 5 sentences) of the requested subject: plain prose, no title, no markdown, no dialogue, no questions.";

App.settings.define({
  title: "Быстрая карточка",
  fields: [
    { key: "type", type: "select", label: "Тип по умолчанию", default: "Character", options: ["Character", "Location", "Item", "Faction", "Creature", "Other"] },
    { key: "askType", type: "toggle", label: "Спрашивать тип каждый раз", default: true },
    { key: "story", type: "slider", label: "Сколько истории видит ИИ (токены)", default: 2500, min: 0, max: 8000, step: 250 },
    { key: "tokens", type: "slider", label: "Длина карточки (токены)", default: 300, min: 100, max: 600, step: 10 },
    { key: "temp", type: "slider", label: "Temperature", default: 0.8, min: 0, max: 1.5, step: 0.05 },
    { key: "system", type: "textarea", label: "Инструкция для ИИ", default: DEFAULT_SYSTEM },
    { type: "button", label: "Сбросить инструкцию", onClick: () => App.settings.set("system", DEFAULT_SYSTEM) },
  ],
});

App.ui.addTopButton({
  id: "quick-card",
  icon: "spark",
  title: "Быстрая карточка",
  onClick: async () => {
    const name = await App.ui.prompt("Название карточки", "Например: Капитан Вейл");
    if (!name) return;
    const type = App.settings.get("askType")
      ? await App.ui.choose("Тип карточки", ["Character", "Location", "Item", "Faction", "Creature", "Other"])
      : App.settings.get("type");
    if (!type) return;
    App.ui.toast("Генерирую карточку...");
    try {
      const text = await App.generate({
        system: App.settings.get("system"),
        prompt: 'Write the story card for the ' + type.toLowerCase() + ' named "' + name + '".',
        includeStory: App.settings.get("story"),
        maxTokens: App.settings.get("tokens"),
        temperature: App.settings.get("temp"),
      });
      App.cards.add({ title: name, type, keys: name, entry: text });
      App.ui.toast("Карточка создана: " + name);
    } catch (e) {
      App.ui.toast("Не получилось: " + e.message);
    }
  },
});
