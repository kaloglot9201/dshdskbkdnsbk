App.settings.define({
  title: "Янтарная тема",
  fields: [
    { key: "accent", type: "color", label: "Акцентный цвет", default: "#f2b35c" },
    { key: "bg", type: "color", label: "Фон", default: "#14110d" },
    { key: "fg", type: "color", label: "Цвет текста", default: "#efe6d6" },
  ],
});

function apply() {
  App.style.setVars({
    "--accent": App.settings.get("accent"),
    "--bg": App.settings.get("bg"),
    "--fg": App.settings.get("fg"),
    "--dim": "#a39682",
    "--line": "#3a3226",
    "--pill": "rgba(45,38,29,.92)",
    "--hl": "rgba(242,179,92,.16)",
    "--sheet": "#1d1812",
    "--btn": "#2d261d",
  });
}
apply();
App.settings.onChange(apply);
