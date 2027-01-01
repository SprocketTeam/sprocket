// An example Sprocket extension. Import it from Extensions > Import > From URL...
// with /extensions/web-tools.ts. It runs in a sandboxed worker and gets only what you allow.
import type { BlockDefinition } from "@sprocket/lang";

const BLOCKS: BlockDefinition[] = [
  {
    opcode: "fetchText",
    kind: "reporter",
    text: "text from [URL]",
    icon: "globe",
    doc: "Downloads a page or file and gives back its text.",
    args: { URL: { type: { kind: "text" }, default: "https://example.com/api" } },
    returns: { kind: "text" },
    async: true,
    print: { imports: ["fetchText"], code: "await fetchText({URL})" },
  },
  {
    opcode: "reverse",
    kind: "reporter",
    text: "reverse [TEXT]",
    icon: "swap",
    doc: "The text, back to front.",
    args: { TEXT: { type: { kind: "text" }, default: "Hello!" } },
    returns: { kind: "text" },
    print: { imports: ["reverse"], code: "reverse({TEXT})" },
  },
  {
    opcode: "save",
    kind: "statement",
    text: "save [VALUE] as [NAME]",
    icon: "database",
    doc: "Keeps a value in this browser, even after a refresh.",
    aliases: ["store", "remember", "local storage"],
    args: {
      VALUE: { type: { kind: "text" } },
      NAME: { type: { kind: "text" }, default: "score" },
    },
    async: true,
    print: { imports: ["save"], code: "await save({NAME}, {VALUE});" },
  },
  {
    opcode: "saved",
    kind: "reporter",
    text: "value saved as [NAME]",
    icon: "database",
    doc: "The value saved under this name, or empty text if there isn't one.",
    aliases: ["saved", "load", "recall", "local storage"],
    args: { NAME: { type: { kind: "text" }, default: "score" } },
    returns: { kind: "text" },
    async: true,
    print: { imports: ["saved"], code: "await saved({NAME})" },
  },
];

let downloads = 0;
let bytes = 0;

const showStats = () => {
  Sprocket.statusBar.update("downloads", { text: `${downloads} downloaded` });
  Sprocket.panels.render("stats", [
    { type: "heading", text: "Downloads" },
    {
      type: "table",
      rows: [
        ["Pages", String(downloads)],
        ["Characters", String(bytes)],
      ],
    },
    { type: "separator" },
    { type: "button", label: "Reset", action: "reset" },
  ]);
};

Sprocket.commands.register("resetStats", () => {
  downloads = 0;
  bytes = 0;
  showStats();
});
Sprocket.panels.onOpen("stats", showStats);
Sprocket.panels.onAction("stats", (action: string) => {
  if (action !== "reset") return;
  downloads = 0;
  bytes = 0;
  showStats();
});

Sprocket.register({
  id: "sprocket.web-tools",
  name: "Web Tools",
  version: "1.0.0",
  publisher: "Sprocket Team",
  description: "Fetch text from the web, and a few text helpers.",
  color: "#4C97FF",
  module: "./web-tools",
  permissions: ["blocks", "commands", "statusBar", "panels", "network", "storage"],
  granularPermissions: true,
  readme: [
    "# Web Tools",
    "",
    "An example extension. It runs in a sandboxed worker and only gets the permissions you allow.",
    "",
    "- **text from (url)** downloads a page and gives back its text. Needs *Network*.",
    "- **reverse (text)** gives the text back to front.",
    "- **save (value) as (name)** and **value saved as (name)** keep a value in this browser. Needs *Storage*.",
    "",
    "It also adds a **Downloads** panel, a status bar count, and a command to reset it.",
  ].join("\n"),
  contributes: {
    blocks: BLOCKS,
    commands: [{ id: "resetStats", title: "Reset download count" }],
    panels: [{ id: "stats", title: "Downloads", icon: "network" }],
    statusBar: [
      {
        id: "downloads",
        text: "0 downloaded",
        icon: "network",
        alignment: "right",
        tooltip: "Web Tools",
      },
    ],
  },
  behaviors: {
    fetchText: {
      run: async ({ args }) => {
        const response = await fetch(args[0] as string);
        const text = await response.text();
        downloads++;
        bytes += text.length;
        showStats();
        return text;
      },
    },
    save: {
      run: async ({ args }) => {
        await Sprocket.storage.set(args[1] as string, args[0]);
      },
    },
    saved: {
      run: async ({ args }) => {
        const value = await Sprocket.storage.get(args[0] as string);
        return typeof value === "string" ? value : "";
      },
    },
    reverse: {
      run: ({ args }) =>
        Array.from(new Intl.Segmenter().segment(args[0] as string), (s) => s.segment)
          .reverse()
          .join(""),
    },
  },
});
