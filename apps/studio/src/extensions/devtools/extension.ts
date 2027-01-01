import { defineExtension } from "@sprocket/lang";

// Devtools for the project someone is making (ADR 0062). Its one panel holds every extension's
// panels with the location `devtools`, and Logs, the studio's list of what extensions did.
// Debugging is its commands (`commands.ts`) and block menu items (`blockMenu.ts`).

export const DEVTOOLS = "sprocket.devtools";
export const DEVTOOLS_PANEL = "devtools";

export const devtools = defineExtension({
  id: DEVTOOLS,
  name: "Devtools",
  version: "1.0.0",
  publisher: "Sprocket Team",
  description: "See what your project and its extensions are doing while it runs.",
  readme: `# Devtools

A panel beside the Console that shows what's going on inside your project. Open it with **View > Devtools**.

- **Connections** and **Traffic** come from Networking: who's in the room, what they share, and every message and web request. **Go Offline** and **Room delay** give your app a bad connection, to test what happens.
- **Performance** shows how long the last frames took, and how much of that each script used.
- **Logs** lists what each extension did, what it wrote with \`Sprocket.log\`, and what it wasn't allowed to do. What your project prints is in the Console.
- **Messages** lists what each extension and the studio say to each other while the tab is open. Select one to see its details. Passwords, tokens, and what's in your account, saved data, and clipboard are hidden.

In a workspace that has the Debugger, it also adds breakpoints, logpoints, watches, and stepping to a block's menu and the Command Palette, as **Debug: Add Breakpoint** and so on.

Other extensions can add tabs too. Give a panel the location \`devtools\`:

\`\`\`ts
contributes: {
  panels: [{ id: "queue", title: "Queue", location: "devtools" }],
},
\`\`\`
`,
  module: "",
  permissions: ["panels"],
  builtIn: true,
  required: true,
  behaviors: {},
  contributes: {
    panels: [{ id: DEVTOOLS_PANEL, title: "Devtools", icon: "flask", location: "bottom" }],
  },
});
