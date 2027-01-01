// An example color theme. Import it from Extensions > Import > From URL... with
// /extensions/example-theme.ts, then run Color Theme: Night from the command palette.
//
// A theme only sets colors, so it needs no code. Set the surfaces (`background`, `card`) and
// text, and the studio makes the rest to match: menus and dialogs (`popover`), Kbd and code
// (`muted`), hover (`accent`), tooltips, and the block canvas grid. Set any of those to change it.
Sprocket.register({
  id: "sprocket.example-theme",
  name: "Night",
  version: "1.0.0",
  publisher: "Sprocket Team",
  description: "A deep blue dark theme, to show how an extension adds one.",
  color: "#7aa2ff",
  permissions: ["themes"],
  readme: [
    "# Night",
    "",
    "A deep blue dark theme. Pick it with **Color Theme: Night** in the command palette.",
    "",
    "Read its source at `/extensions/example-theme.ts`: a theme is a list of colors.",
  ].join("\n"),
  contributes: {
    themes: [
      {
        id: "night",
        label: "Night",
        base: "dark",
        ui: {
          background: "#0b1020",
          fg: "#e6ebff",
          card: "#121a33",
          popover: "#18213f",
          tooltip: "#26315a",
          muted: "#1c2647",
          accent: "#243058",
          primary: "#7aa2ff",
          "primary-fg": "#0b1020",
          border: "#24304f",
          "canvas-grid": "#1a2442",
        },
        blocks: { looks: "#b48cff", control: "#ffb454" },
      },
    ],
  },
});
