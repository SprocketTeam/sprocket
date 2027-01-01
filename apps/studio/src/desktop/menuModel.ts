import { accountName } from "@sprocket/course";
import { commandAllowed, extensions, menuAllowed } from "@sprocket/lang";
import { currentWorkspace } from "../editor/shell/workspaces.ts";
import { createElement, type ComponentType } from "react";
import { BLOCK_STYLES, type ThemeKind } from "../settings/themes.ts";
import {
  RiCodeLine,
  RiCommandLine,
  RiCompass3Line,
  RiShutDownLine,
  RiFileUploadLine,
  RiHistoryLine,
  RiLayoutLine,
  RiPaletteLine,
  RiRefreshLine,
  RiSettings3Line,
  RiStackLine,
  RiWindowLine,
} from "@remixicon/react";
import {
  COMMANDS,
  allCommands,
  commandShortcut,
  hotkeysOf,
  keysOf,
  shortcut,
  openProjectRequest,
  whyNot,
  type Command,
  type CommandGroup,
} from "../editor/shell/commands.ts";
import { openProject } from "../editor/projects/actions.ts";
import { type AccountInfo } from "../account/client.ts";
import { isDesktop } from "./platform.ts";
import { closedKind, reopenTab, type ClosedTab } from "../editor/shell/recentlyClosed.ts";
import { extensionCommands } from "../extensions/contributions.ts";
import {
  chosenColorTheme,
  colorThemeChoice,
  colorThemeKey,
  contributedThemes,
  leaveColorTheme,
  selectColorTheme,
} from "../extensions/themes.ts";
import { setReduceMotion } from "../motion.ts";
import type { BlockColors, Theme } from "../prefs.ts";
import { SceneIcon } from "../editor/scene/NodeIcon.tsx";
import {
  runnableScenes,
  sceneKind,
  subscenesOf,
  type Scene,
  type SceneKind,
} from "../project/model.ts";
import { projectSceneWord } from "../project/appProject.ts";
import { editedScene, store } from "../project/store.ts";
import type { Keybindings } from "../settings/schema.ts";
import { getSetting } from "../settings.ts";
import {
  getTheme,
  getThemeState,
  isHighContrast,
  setHighContrast,
  setModeTheme,
  setTheme,
} from "../theme.ts";
import { showSettingsCategory } from "../settings/category.ts";
import { openSettings } from "../editor/shell/dock/tabs.ts";
import { toAccelerator } from "./accelerator.ts";
import { closeWindow, toggleWindowFullscreen } from "./platform.ts";

export type NativeItem =
  | "Separator"
  | "Undo"
  | "Redo"
  | "Cut"
  | "Copy"
  | "Paste"
  | "SelectAll"
  | "Minimize"
  | "Maximize"
  | "Fullscreen"
  | "Hide"
  | "HideOthers"
  | "ShowAll"
  | "Quit"
  | "Services"
  | "BringAllToFront"
  | "About";

export type MenuIcon = ComponentType<{ className?: string }>;

// Icon, shortcut text, detail, label, destructive and radio are for the in-page menu; macOS ignores them.
export type MenuNode =
  | {
      kind: "item";
      id: string;
      text: string;
      enabled: boolean;
      accelerator?: string;
      run?: () => void;
      icon?: MenuIcon;
      shortcut?: string;
      detail?: string;
      /** Why it's disabled, as the in-page menu row's title. */
      disabledWhy?: string;
      label?: boolean;
      destructive?: boolean;
    }
  | {
      kind: "check";
      id: string;
      text: string;
      enabled: boolean;
      checked: boolean;
      run: () => void;
      radio?: boolean;
      icon?: MenuIcon;
      disabledWhy?: string;
    }
  | {
      kind: "submenu";
      id: string;
      text: string;
      items: MenuNode[];
      icon?: MenuIcon;
      wide?: boolean;
    }
  | { kind: "native"; item: NativeItem; text?: string };

export type MenuPlatform = "mac" | "web";

export interface MenuContext {
  bindings: Keybindings;
  /** A text field has focus or page text is selected, so Edit gives the system's text commands. */
  textFocus: boolean;
  recent: { id: string; name: string; file?: string }[];
  closedTabs?: ClosedTab[];
  openPalette: () => void;
  /** Undefined while it's loading, null when signed out. */
  account?: AccountInfo | null;
}

export const THEME_OPTIONS: [Theme, string][] = [
  ["system", "System"],
  ["light", "Light"],
  ["dark", "Dark"],
];

export const BLOCK_OPTIONS: [BlockColors, string][] = [
  ["auto", "Auto"],
  ...BLOCK_STYLES.map((style): [BlockColors, string] => [style.id, style.label]),
];

const separator: MenuNode = { kind: "native", item: "Separator" };
const label = (id: string, text: string): MenuNode => ({
  kind: "item",
  id,
  text,
  enabled: false,
  label: true,
});
const none = (id: string, text: string): MenuNode => ({ kind: "item", id, text, enabled: false });

const SCENE_ICONS: Record<SceneKind, MenuIcon> = {
  ui: () => createElement(SceneIcon, { type: "ui" }),
  "2d": () => createElement(SceneIcon, { type: "2d" }),
};

const ownerSays = () =>
  store.state.owner ? `${store.state.owner.title} sets the layout.` : undefined;
const noScript = "No script open";
const notRunning = "Not running";
const notPaused = "Not paused";

// For commands that don't say why they're disabled themselves.
const REASONS: Record<string, string | (() => string | undefined)> = {
  "edit.undo": "Nothing to undo",
  "edit.redo": "Nothing to redo",
  "edit.cut": noScript,
  "edit.copy": noScript,
  "edit.paste": noScript,
  "edit.duplicate": noScript,
  "edit.delete": noScript,
  "editor.find": noScript,
  "blocks.add": noScript,
  "blocks.insert": "No blocks open",
  "blocks.toggleDisabled": "No block selected",
  "view.zoomIn": "Nothing to zoom",
  "view.zoomOut": "Nothing to zoom",
  "view.resetZoom": "Nothing to zoom",
  "view.interfaceBigger": "Already the largest size",
  "view.interfaceSmaller": "Already the smallest size",
  "view.interfaceReset": "Already the default size",
  "script.view.next": "This script has one view",
  run: "Already running",
  "run.scene": () => `No ${projectSceneWord(store.state.project)} open`,
  stop: notRunning,
  "stop.keep": notRunning,
  "stop.discard": notRunning,
  "debug.continue": notPaused,
  "debug.stepOver": notPaused,
  "debug.stepInto": notPaused,
  "debug.stepOut": notPaused,
  "debug.pause": () => (store.state.running ? "Already paused" : notRunning),
  "debug.toggleBreakpoint": "No block selected",
  "tab.reopen": "No recently closed tabs",
  "nav.back": "Nothing to go back to",
  "nav.forward": "Nothing to go forward to",
  "tab.next": "No other tabs",
  "tab.previous": "No other tabs",
  "problem.next": "No problems",
  "problem.previous": "No problems",
  "welcome.open": ownerSays,
  "file.rename": ownerSays,
  "timeline.clear": "The timeline is empty",
};

function reasonFor(c: Command): string | undefined {
  if (!c.when || c.when()) return undefined;
  const fallback = REASONS[c.id];
  return whyNot(c) ?? (typeof fallback === "function" ? fallback() : fallback);
}

function command(c: Command, ctx: MenuContext): MenuNode {
  return {
    kind: "item",
    id: c.id,
    text: c.menuTitle ?? c.title,
    enabled: c.when ? c.when() : true,
    disabledWhy: reasonFor(c),
    accelerator: toAccelerator(hotkeysOf(c, ctx.bindings)[0] ?? c.keys),
    run: c.run,
    icon: c.icon,
    destructive: c.destructive,
    shortcut: commandShortcut(c, ctx.bindings) || undefined,
  };
}

function byId(id: string, ctx: MenuContext): MenuNode {
  const c = COMMANDS.find((c) => c.id === id);
  if (!c) throw new Error(`No command ${id}`);
  return command(c, ctx);
}

function group(name: CommandGroup, ctx: MenuContext, skip: string[] = []): MenuNode[] {
  // An extension's commands only show while they apply, like Check My Work in a lesson.
  return allCommands()
    .filter(
      (c) =>
        c.group === name &&
        !skip.includes(c.id) &&
        !(c.id.startsWith("ext:") && c.when && !c.when() && !c.disabledWhy?.()),
    )
    .map((c) => command(c, ctx));
}

/** Extension commands for a menu the studio lists by hand. */
function extensionItems(name: CommandGroup, ctx: MenuContext): MenuNode[] {
  return group(name, ctx).filter((node) => node.kind === "item" && node.id.startsWith("ext:"));
}

function check(
  id: string,
  text: string,
  checked: boolean,
  run: () => void,
  extra: { radio?: boolean; icon?: MenuIcon } = {},
) {
  return { kind: "check", id, text, checked, run, enabled: true, ...extra } satisfies MenuNode;
}

const radio = (id: string, text: string, checked: boolean, run: () => void, icon?: MenuIcon) =>
  check(id, text, checked, run, { radio: true, icon });

/** The Appearance submenu's theme choices, the same in the Sprocket and View menus. */
function appearanceItems(prefix: string): MenuNode[] {
  const mode = getTheme();
  const state = getThemeState();
  const blocks = getSetting("appearance.blockColors");
  const picked = colorThemeKey(colorThemeChoice());
  // High Contrast is its own toggle, so its themes aren't listed.
  const themes = (kind: ThemeKind): MenuNode[] => [
    ...state.editorThemes
      .filter((t) => t.kind === kind && !t.highContrast)
      .map((t) =>
        radio(
          `${prefix}.${kind}:${t.id}`,
          t.label,
          !chosenColorTheme(kind) && state.chosen[kind].id === t.id,
          () => {
            leaveColorTheme(kind);
            setModeTheme(kind, t.id);
          },
        ),
      ),
    ...contributedThemes()
      .filter(({ theme }) => theme.base === kind)
      .map(({ extension, theme }) => {
        const key = colorThemeKey({ extension, theme: theme.id });
        return radio(`${prefix}.${kind}:ext:${key}`, theme.label, picked === key, () =>
          selectColorTheme({ extension, theme: theme.id }),
        );
      }),
  ];
  const highContrast = isHighContrast();
  // High Contrast picks its own themes; Settings still sets one for each mode.
  const themeMenus: MenuNode[] = highContrast
    ? []
    : [
        {
          kind: "submenu",
          id: `${prefix}.lightTheme`,
          text: "Light Theme",
          items: themes("light"),
        },
        { kind: "submenu", id: `${prefix}.darkTheme`, text: "Dark Theme", items: themes("dark") },
      ];
  return [
    ...THEME_OPTIONS.map(([value, text]) =>
      radio(`${prefix}.theme:${value}`, text, mode === value, () => setTheme(value)),
    ),
    separator,
    ...themeMenus,
    {
      kind: "submenu",
      id: `${prefix}.blocks`,
      text: "Block Colors",
      items: BLOCK_OPTIONS.map(([value, text]) =>
        radio(`${prefix}.blocks:${value}`, text, blocks === value, () =>
          store.setBlockTheme(value),
        ),
      ),
    },
    separator,
    check(`${prefix}.highContrast`, "High Contrast", highContrast, () =>
      setHighContrast(!highContrast),
    ),
  ];
}

const appearanceSettings = (prefix: string): MenuNode => ({
  kind: "item",
  id: `${prefix}.appearanceSettings`,
  text: "Appearance Settings",
  enabled: true,
  icon: RiSettings3Line,
  run: () => {
    openSettings();
    showSettingsCategory("Appearance");
  },
});

function accountItems(ctx: MenuContext): MenuNode[] {
  if (ctx.account?.user)
    return [
      { ...byId("app.account", ctx), detail: accountName(ctx.account.user) } as MenuNode,
      byId("app.cloud", ctx),
      byId("app.signOut", ctx),
    ];
  return [byId("app.signIn", ctx)];
}

/**
 * The Sprocket menu's own items: the macOS app menu, the in-page Sprocket menu on the desktop,
 * and the Preferences menu in the activity bar all start with these.
 */
export function sprocketItems(ctx: MenuContext, platform: MenuPlatform): MenuNode[] {
  return [
    platform === "mac"
      ? { kind: "native", item: "About", text: "About Sprocket" }
      : byId("app.about", ctx),
    ...(isDesktop() && import.meta.env.DEV
      ? [
          {
            kind: "item",
            id: "app.updates",
            text: "Check for Updates…",
            enabled: false,
            disabledWhy: "Coming soon",
            icon: RiRefreshLine,
          } satisfies MenuNode,
        ]
      : []),
    separator,
    byId("settings.open", ctx),
    byId("settings.keybindings", ctx),
    byId("panel.extensions", ctx),
    {
      kind: "submenu",
      id: "app.appearance",
      text: "Appearance",
      icon: RiPaletteLine,
      items: [...appearanceItems("app"), separator, appearanceSettings("app")],
    },
  ];
}

// Not the native Quit, which exits without asking.
const quitItem = (platform: MenuPlatform): MenuNode => ({
  kind: "item",
  id: "app.quit",
  text: "Quit Sprocket",
  enabled: true,
  accelerator: "CmdOrCtrl+Q",
  shortcut: platform === "mac" ? undefined : shortcut("Mod+Q"),
  icon: RiShutDownLine,
  run: () => void closeWindow(),
});

function appMenu(ctx: MenuContext, platform: MenuPlatform): MenuNode {
  const mac = platform === "mac";
  return {
    kind: "submenu",
    id: "app",
    text: "Sprocket",
    items: [
      ...sprocketItems(ctx, platform),
      separator,
      ...accountItems(ctx),
      ...(mac
        ? [
            separator,
            { kind: "native", item: "Services" } satisfies MenuNode,
            separator,
            { kind: "native", item: "Hide", text: "Hide Sprocket" } satisfies MenuNode,
            { kind: "native", item: "HideOthers" } satisfies MenuNode,
            { kind: "native", item: "ShowAll" } satisfies MenuNode,
          ]
        : []),
      separator,
      quitItem(platform),
    ],
  };
}

// Nothing here works yet, so it only shows in development.
const importMenu = (mac: boolean): MenuNode => ({
  kind: "submenu",
  id: "file.import",
  text: "Import",
  icon: RiFileUploadLine,
  wide: true,
  items: [
    label("file.import.soon", "Coming Soon"),
    {
      kind: "item",
      id: "file.import.sb3",
      text: "Scratch, TurboWarp (.sb3)…",
      enabled: false,
    },
    {
      kind: "item",
      id: "file.import.pmp",
      text: mac ? "PenguinMod (.pmp)… (Beta)" : "PenguinMod (.pmp)…",
      shortcut: mac ? undefined : "BETA",
      enabled: false,
    },
  ],
});

function fileMenu(ctx: MenuContext, platform: MenuPlatform): MenuNode {
  const mac = platform === "mac";
  return {
    kind: "submenu",
    id: "file",
    text: "File",
    items: [
      byId("file.new", ctx),
      byId("file.open", ctx),
      {
        kind: "submenu",
        id: "file.recent",
        text: "Open Recent",
        icon: RiHistoryLine,
        wide: true,
        items: [
          ...(ctx.recent.length === 0
            ? [none("file.recent.none", "No Recent Projects")]
            : ctx.recent.map((p): MenuNode => ({
                kind: "item",
                id: `file.recent:${p.id}`,
                text: p.name,
                detail: p.file,
                enabled: true,
                run: () => openProject(p.id),
              }))),
          separator,
          {
            kind: "item",
            id: "file.recent.more",
            text: "More…",
            enabled: true,
            run: () => openProjectRequest.set(true),
          },
        ],
      },
      byId("file.openFile", ctx),
      // A desktop app has no use for a link to itself.
      ...(isDesktop() ? [] : [byId("desktop.open", ctx)]),
      ...extensionItems("File", ctx),
      separator,
      byId("file.save", ctx),
      byId("file.saveProject", ctx),
      byId("file.saveAs", ctx),
      byId("file.saveToTeam", ctx),
      byId("file.rename", ctx),
      byId("file.info", ctx),
      separator,
      ...(import.meta.env.DEV ? [importMenu(mac)] : []),
      byId("file.share", ctx),
      byId("file.export", ctx),
      // byId("file.handIn", ctx),
      separator,
      byId("git.switchBranch", ctx),
      ...group("Project", ctx),
      ...(isDesktop() ? [separator, byId("window.close", ctx)] : []),
    ],
  };
}

function editMenu(ctx: MenuContext, platform: MenuPlatform): MenuNode {
  const text: MenuNode[] = [
    { kind: "native", item: "Undo" },
    { kind: "native", item: "Redo" },
    separator,
    { kind: "native", item: "Cut" },
    { kind: "native", item: "Copy" },
    { kind: "native", item: "Paste" },
    { kind: "native", item: "SelectAll" },
  ];
  const blocks: MenuNode[] = [
    byId("edit.undo", ctx),
    byId("edit.redo", ctx),
    separator,
    byId("edit.cut", ctx),
    byId("edit.copy", ctx),
    byId("edit.paste", ctx),
    byId("edit.duplicate", ctx),
    byId("edit.delete", ctx),
  ];
  return {
    kind: "submenu",
    id: "edit",
    text: "Edit",
    items: [
      ...(platform === "mac" && ctx.textFocus ? text : blocks),
      separator,
      byId("editor.find", ctx),
      byId("edit.renameSymbol", ctx),
      ...extensionItems("Edit", ctx),
      byId("blocks.add", ctx),
      byId("blocks.insert", ctx),
      byId("blocks.toggleDisabled", ctx),
    ],
  };
}

const PANEL_IDS = [
  ["welcome.open"],
  ["panel.explorer", "explorer.files", "panel.search", "panel.scm"],
  ["panel.scene", "panel.preview", "panel.inspector", "panel.assets"],
  [
    "panel.signals",
    "panel.transitions",
    "panel.animation",
    "panel.mixer",
    "panel.slicer",
    "panel.spriteEditor",
  ],
  ["panel.output", "panel.problems", "panel.references", "debug.show", "panel.savedData"],
  ["panel.history"],
];

function viewMenu(ctx: MenuContext, platform: MenuPlatform): MenuNode {
  // The Extensions menu manages extensions, and the Sprocket menu has Settings on the desktop.
  const elsewhere = [
    "palette.commands",
    "tab.recent",
    "view.fullscreen",
    "panel.extensions",
    ...(platform === "mac" || isDesktop() ? ["settings.open"] : []),
  ];
  const all = group("View", ctx, elsewhere);
  const placed = new Set<string>();
  const take = (ids: string[]) =>
    ids.flatMap((id) => {
      const node = all.find((n) => n.kind === "item" && n.id === id);
      if (!node) return [];
      placed.add(id);
      return [node];
    });
  const startsWith = (prefix: string) =>
    take(
      all.flatMap((n) =>
        n.kind === "item" && n.id.startsWith(prefix) && !placed.has(n.id) ? [n.id] : [],
      ),
    );
  const sub = (id: string, text: string, icon: MenuIcon, items: MenuNode[]): MenuNode => ({
    kind: "submenu",
    id,
    text,
    icon,
    items,
  });

  const tabs = take(["empty.new", "tab.close"]);
  const reopen = take(["tab.reopen"]);
  const bars = take(["sidebar.toggle", "panel.toggle", "secondarySidebar.toggle"]);
  const panels = PANEL_IDS.flatMap((ids) => [...take(ids), separator]);
  const zoom = take(["view.zoomIn", "view.zoomOut", "view.resetZoom"]);
  const script = [
    ...take(["script.view.next"]),
    ...startsWith("script.view."),
    separator,
    ...startsWith("script.viewSelection."),
    separator,
    ...startsWith("script.convert."),
  ];
  const interfaceSize = take([
    "view.interfaceBigger",
    "view.interfaceSmaller",
    "view.interfaceReset",
  ]);
  const settings = [
    ...take(["settings.open", "settings.project", "settings.keybindings"]),
    separator,
    ...take(["settings.export", "settings.import", "settings.clearProject"]),
  ];
  // Extension panels and any View command not placed above.
  const rest = all.filter((n) => n.kind === "item" && !placed.has(n.id));

  return {
    kind: "submenu",
    id: "view",
    text: "View",
    items: [
      {
        kind: "item",
        id: "view.palette",
        text: "Command Palette…",
        enabled: true,
        accelerator: "CmdOrCtrl+Shift+P",
        shortcut: keysOf("palette.commands") ?? shortcut("Mod+Shift+P"),
        icon: RiCommandLine,
        run: ctx.openPalette,
      },
      separator,
      ...tabs,
      {
        kind: "submenu",
        id: "view.closed",
        text: "Recently Closed",
        icon: RiHistoryLine,
        wide: true,
        items: [
          ...reopen,
          separator,
          ...((ctx.closedTabs ?? []).length === 0
            ? [none("view.closed.none", "No Recently Closed Tabs")]
            : (ctx.closedTabs ?? []).slice(0, 10).map((entry): MenuNode => ({
                kind: "item",
                id: `view.closed:${entry.id}`,
                text: entry.title,
                detail: closedKind(entry),
                enabled: true,
                run: () => void reopenTab(entry),
              }))),
          separator,
          { ...byId("tab.recent", ctx), text: "Show All…" } as MenuNode,
        ],
      },
      separator,
      ...bars,
      sub("view.open", "Open View", RiWindowLine, [...panels, ...rest]),
      sub("view.layout", "Layout", RiLayoutLine, [
        ...group("Layout", ctx, ["layout.reset", "workspace.save", "workspace.manage"]),
        separator,
        byId("layout.reset", ctx),
      ]),
      separator,
      ...zoom,
      sub("view.script", "Script View", RiCodeLine, script),
      separator,
      sub("view.appearance", "Appearance", RiPaletteLine, [
        ...appearanceItems("view"),
        check("view.reduceMotion", "Reduce Motion", getSetting("accessibility.reduceMotion"), () =>
          setReduceMotion(!getSetting("accessibility.reduceMotion")),
        ),
        separator,
        ...interfaceSize,
        separator,
        appearanceSettings("view"),
      ]),
      sub("view.settings", "Settings", RiSettings3Line, settings),
      ...fullscreenItem(platform),
    ],
  };
}

// macOS retitles its item Enter or Exit Full Screen; Windows and Linux use F11.
function fullscreenItem(platform: MenuPlatform): MenuNode[] {
  if (platform === "mac")
    return [separator, { kind: "native", item: "Fullscreen", text: "Enter Full Screen" }];
  if (!isDesktop()) return [];
  return [
    separator,
    {
      kind: "item",
      id: "view.fullscreen",
      text: "Full Screen",
      enabled: true,
      shortcut: "F11",
      run: () => void toggleWindowFullscreen(),
    },
  ];
}

// A scene with subscenes opens to itself (its root) and them (ADR 0028).
function switchItem(s: Scene, current: string | undefined): MenuNode {
  const own = radio(
    `scene.switch:${s.id}`,
    s.name,
    s.id === current,
    () => store.editScene(s.id),
    SCENE_ICONS[sceneKind(s)],
  );
  const subs = subscenesOf(store.state.project, s.id);
  if (!subs.length) return own;
  return {
    kind: "submenu",
    id: `scene.switch.sub:${s.id}`,
    text: s.name,
    items: [
      { ...own, text: `${s.name} (root)` },
      separator,
      ...subs.map((sub) => {
        const item = switchItem(sub, current);
        return item.kind === "submenu" ? item : { ...item, icon: RiStackLine };
      }),
    ],
  };
}

function sceneMenu(ctx: MenuContext): MenuNode {
  return {
    kind: "submenu",
    id: "scene",
    text: "Scene",
    items: [
      byId("scene.new", ctx),
      separator,
      byId("scene.rename", ctx),
      byId("scene.duplicate", ctx),
      byId("scene.main", ctx),
      byId("scene.delete", ctx),
      separator,
      byId("scene.settings", ctx),
      byId("project.settings", ctx),
      separator,
      byId("scene.reveal", ctx),
    ],
  };
}

function goMenu(ctx: MenuContext): MenuNode {
  const { project } = store.state;
  const current = editedScene(store.state)?.id;
  const scenes = runnableScenes(project);
  const word = (options?: Parameters<typeof projectSceneWord>[1]) =>
    projectSceneWord(project, options);
  return {
    kind: "submenu",
    id: "go",
    text: "Go",
    items: [
      byId("nav.back", ctx),
      byId("nav.forward", ctx),
      byId("nav.recent", ctx),
      separator,
      byId("palette.files", ctx),
      byId("go.symbol", ctx),
      byId("go.line", ctx),
      byId("go.references", ctx),
      {
        kind: "submenu",
        id: "scene.switch",
        text: `Go to ${word({ capital: true })}`,
        icon: RiCompass3Line,
        items: scenes.length
          ? scenes.map((s) => switchItem(s, current))
          : [none("scene.switch.none", `No ${word({ plural: true })}`)],
      },
      separator,
      byId("tab.next", ctx),
      byId("tab.previous", ctx),
      separator,
      byId("problem.next", ctx),
      byId("problem.previous", ctx),
    ],
  };
}

function extensionsMenu(ctx: MenuContext): MenuNode {
  const running = extensions();
  const commands = extensionCommands().filter((c) => c.group === "Extensions");
  const sections = running.flatMap((extension) => {
    const textOf = (c: (typeof commands)[number]) => c.menuTitle ?? c.title;
    const own = commands
      .filter((c) => c.id.startsWith(`ext:${extension.id}:`))
      // An extension can have a command that opens its panel, which has one already.
      .filter((c, i, all) => all.findIndex((other) => textOf(other) === textOf(c)) === i);
    if (own.length === 0) return [];
    return [
      label(`ext.label:${extension.id}`, extension.name),
      ...own.map((c): MenuNode => ({
        kind: "item",
        id: c.id,
        text: textOf(c),
        enabled: c.when ? c.when() : true,
        disabledWhy: whyNot(c),
        run: c.run,
        icon: c.icon,
      })),
      separator,
    ];
  });
  return {
    kind: "submenu",
    id: "extensions",
    text: "Extensions",
    items: [
      ...sections,
      { ...byId("panel.extensions", ctx), text: "Manage Extensions" } as MenuNode,
      byId("ext.import", ctx),
      byId("ext.submit", ctx),
    ],
  };
}

function windowMenu(): MenuNode {
  return {
    kind: "submenu",
    id: "window",
    text: "Window",
    items: [
      { kind: "native", item: "Minimize" },
      { kind: "native", item: "Maximize", text: "Zoom" },
      separator,
      { kind: "native", item: "BringAllToFront" },
    ],
  };
}

const isSeparator = (n: MenuNode) => n.kind === "native" && n.item === "Separator";

// Drops separators that would sit first, last or next to another, as when a group is empty.
function tidy(node: MenuNode): MenuNode {
  if (node.kind !== "submenu") return node;
  const { features } = currentWorkspace();
  const items: MenuNode[] = [];
  for (const child of node.items.map(tidy)) {
    if (child.kind === "submenu" && child.items.length === 0) continue;
    if (child.kind === "item" && !commandAllowed(features, child.id)) continue;
    if (isSeparator(child) && (items.length === 0 || isSeparator(items[items.length - 1])))
      continue;
    items.push(child);
  }
  while (items.length > 0 && isSeparator(items[items.length - 1])) items.pop();
  return { ...node, items };
}

/** The Preferences menu's share of the Sprocket menu, narrowed by the workspace like the menubar. */
export function preferencesItems(ctx: MenuContext): MenuNode[] {
  const menu = tidy({
    kind: "submenu",
    id: "preferences",
    text: "Preferences",
    items: sprocketItems(ctx, "web"),
  });
  return menu.kind === "submenu" ? menu.items : [];
}

/** The menubar for a target: the macOS system menu, or the in-page one on the web and elsewhere. */
export function buildMenu(ctx: MenuContext, { platform }: { platform: MenuPlatform }): MenuNode[] {
  const mac = platform === "mac";
  const menus: MenuNode[] = [
    // The desktop app always has its Sprocket menu, whatever the workspace.
    ...(mac || isDesktop() ? [appMenu(ctx, platform)] : []),
    fileMenu(ctx, platform),
    editMenu(ctx, platform),
    viewMenu(ctx, platform),
    goMenu(ctx),
    // Not "run": that is the Run command's id, and the native menu finds items by id.
    { kind: "submenu", id: "menu.run", text: "Run", items: group("Run", ctx) },
    sceneMenu(ctx),
    extensionsMenu(ctx),
    ...(mac ? [windowMenu()] : []),
    {
      kind: "submenu",
      id: "menu.help",
      text: "Help",
      items: [byId("help.docs", ctx), byId("help.feedback", ctx)],
    },
  ];
  // The macOS menu bar stays whole; a workspace narrows the in-page one.
  const { features } = currentWorkspace();
  return menus
    .filter(
      (menu) =>
        mac || menu.kind !== "submenu" || menu.id === "app" || menuAllowed(features, menu.text),
    )
    .map(tidy);
}
