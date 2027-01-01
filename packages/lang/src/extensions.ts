import type { Type } from "./ast.ts";
import type { Value } from "./builtins.ts";
import type { Schema } from "./extensions/schema.ts";
import type { ProjectWorkspace, WorkspaceContribution } from "./extensions/workspaces.ts";

/**
 * What an extension may do. The first five let it contribute to the studio; the rest are
 * what its code can reach. Each is declared in the manifest, granted on its own, and revocable.
 */
export type CorePermission =
  | "blocks"
  | "commands"
  | "statusBar"
  | "panels"
  | "themes"
  | "variables"
  | "keyboard"
  | "timers"
  | "network"
  | "storage"
  | "clipboard"
  | "notifications"
  | "testing"
  | "workspaces"
  | "sourceControl"
  | "account";

/**
 * A core permission, or the id of a contribution point another extension defines
 * (`lessons`): adding to a point needs a permission of the same name.
 */
export type Permission = CorePermission | (string & {});

export const PERMISSIONS: Record<CorePermission, string> = {
  blocks: "Add blocks you can use in your projects",
  commands: "Add commands to the command palette and menus",
  statusBar: "Show items in the status bar",
  panels: "Open its own panels and dialogs in the editor",
  themes: "Offer color themes for the editor and blocks",
  variables: "Add kinds of variable, and keep their values",
  account: "Store data in your Sprocket account",
  testing: "Test your app by using it the way a human would",
  workspaces: "Open projects and add workspaces",
  sourceControl: "Read and use Source Control (git)",
  keyboard: "Listen to the keyboard while your app runs",
  timers: "Run blocks later, on a timer",
  network: "Send and receive data over the internet",
  storage: "Save data in this browser",
  clipboard: "Read and write the clipboard",
  notifications: "Show notifications",
};

export type PermissionRisk = "low" | "medium" | "high";

export interface PermissionInfo {
  title: string;
  /** What it lets an extension do, to follow "Allow it to". */
  action: string;
  /** What granting it means, in plain words. */
  detail: string;
  risk: PermissionRisk;
}

export const PERMISSION_INFO: Record<CorePermission, PermissionInfo> = {
  blocks: {
    title: "Blocks",
    action: "Add blocks",
    detail: "Its blocks show up when you add blocks. They run only when your app runs them.",
    risk: "low",
  },
  commands: {
    title: "Commands",
    action: "Add commands",
    detail:
      "Its commands show in the command palette and the Extensions menu. They run only when you pick them.",
    risk: "low",
  },
  statusBar: {
    title: "Status bar",
    action: "Show items in the status bar",
    detail: "It can show short text in the status bar and change it while it runs.",
    risk: "low",
  },
  panels: {
    title: "Panels",
    action: "Open its own panels",
    detail:
      "It can show panels and dialogs built from text, lists, and buttons. It can't add its own HTML or scripts to the editor.",
    risk: "low",
  },
  themes: {
    title: "Themes",
    action: "Add color themes",
    detail:
      "It can offer color themes. A theme only sets colors the studio lists, never its own styles.",
    risk: "low",
  },
  testing: {
    title: "Testing",
    action: "Test your app",
    detail:
      "It can run the open project out of sight and press, type and read its nodes, to check what your app does. It can't change your blocks.",
    risk: "low",
  },
  sourceControl: {
    title: "Source Control",
    action: "Use Source Control",
    detail:
      "It can read the open project's commits, branches and changes. In projects it opened itself, like a lesson, it can also commit, switch branches, merge and stash.",
    risk: "medium",
  },
  workspaces: {
    title: "Workspaces",
    action: "Open projects and add workspaces",
    detail:
      "It can open a project of its own, and add workspaces you can switch to. It never sees or changes your other projects.",
    risk: "low",
  },
  variables: {
    title: "Variables",
    action: "Add kinds of variable",
    detail:
      "It adds kinds of variable you can pick when you make one, like Cloud variables. It can read and change the values of those variables in your projects, and no others.",
    risk: "medium",
  },
  account: {
    title: "Sprocket account",
    action: "Store data in your Sprocket account",
    detail:
      "While you're signed in, it can add and change its data in your account. It never sees your password or info it didn't add itself.",
    risk: "medium",
  },
  keyboard: {
    title: "Keyboard",
    action: "Listen to the keyboard",
    detail:
      "It detects keys pressed in your app while its running. It won't detect keys pressed elsewhere in the editor.",
    risk: "medium",
  },
  timers: {
    title: "Timers",
    action: "Run blocks on a timer",
    detail: "It can run blocks later, while your app runs.",
    risk: "low",
  },
  network: {
    title: "Network",
    action: "Access the internet",
    detail:
      "It can download from and send to any website. Anything your app gives its blocks could be sent.",
    risk: "high",
  },
  storage: {
    title: "Storage",
    action: "Save data in this browser",
    detail:
      "It keeps its own saved data in this browser. It can't see your projects or other extensions' data.",
    risk: "medium",
  },
  clipboard: {
    title: "Clipboard",
    action: "Read and change the clipboard",
    detail: "It can read and change what you've copied.",
    risk: "high",
  },
  notifications: {
    title: "Notifications",
    action: "Show notifications",
    detail: "It can add messages to the notification tray.",
    risk: "low",
  },
};

// Object.keys is typed as string[]; these are the table's own keys.
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as CorePermission[];

export const isCorePermission = (p: string): p is CorePermission => Object.hasOwn(PERMISSIONS, p);

export type ContributionKind =
  | "blocks"
  | "commands"
  | "statusBar"
  | "panels"
  | "themes"
  | "devtools"
  | "variables"
  | "workspaces";

/** Each kind of contribution needs its own permission. */
export const CONTRIBUTION_PERMISSION: Record<ContributionKind, CorePermission> = {
  blocks: "blocks",
  commands: "commands",
  statusBar: "statusBar",
  panels: "panels",
  themes: "themes",
  devtools: "commands",
  variables: "variables",
  workspaces: "workspaces",
};

// The table's own keys, which Object.keys types as string[].
export const CONTRIBUTION_KINDS = Object.keys(CONTRIBUTION_PERMISSION) as ContributionKind[];

const isCoreKind = (kind: string): kind is ContributionKind =>
  Object.hasOwn(CONTRIBUTION_PERMISSION, kind);

/** What adding to a kind of contribution needs: its core permission, or the point's own. */
export const permissionFor = (kind: string): Permission =>
  isCoreKind(kind) ? CONTRIBUTION_PERMISSION[kind] : kind;

/** Permissions the code itself uses while your app runs, rather than things it adds. */
export const RUNTIME_PERMISSIONS: Permission[] = [
  "keyboard",
  "timers",
  "network",
  "storage",
  "clipboard",
  "notifications",
  "testing",
  "workspaces",
  "sourceControl",
  "account",
];

/** A value typed into the block itself. In code it's a constant. */
export interface FieldDefinition {
  type: "number" | "text";
  default: number | string;
  /** A searchable list to pick from. Free typing when omitted. */
  options?: { label: string; value: string }[];
  min?: number;
  max?: number;
  step?: number;
  /** How it's edited: a color swatch (text), a dial in degrees, or a slider (numbers; slider needs min and max). */
  widget?: "color" | "angle" | "slider";
}

/** A slot that takes any block of this type. */
export interface ArgDefinition {
  type: Type;
  /** What the slot starts with: a real value to type over, like `"https://example.com/api"`. Set it when the block's words don't say what goes there. */
  default?: number | string | boolean;
  /** The values it takes, shown as a menu that a reporter can still be dropped over. */
  options?: { label: string; value: string }[];
}

/**
 * The TypeScript a block prints. `{NAME}` is a field or argument, `{BODY}` the
 * blocks inside, `{ASYNC}` is `async ` when the body pauses, and `{$name}` a
 * module-level name made fresh for each block (`debouncer1`, `debouncer2`).
 */
export interface CodeTemplate {
  /** Names imported from the extension's module. */
  imports?: string[];
  /** Lines at the top of the module, once per block. */
  setup?: string;
  /** Statements and reporters: the code itself. */
  code?: string;
  /** Hats and C-blocks: the line before the body, and the one after. */
  open?: string;
  close?: string;
  /** C-blocks with a `catch` section: the line between the body and the catch blocks. */
  middle?: string;
}

export type BlockKind = "hat" | "statement" | "reporter" | "c-block";

/**
 * Another block this one can change into from its right-click menu, keeping what's in it.
 * Fields and arguments with the same name carry over.
 */
export interface BlockSwitch {
  /** A block in the same extension, of the same kind. */
  opcode: string;
  /** Fields and arguments called something else there: `{ WAIT: "DELAY" }`. */
  rename?: Record<string, string>;
  /** Field values to set on the new block. */
  fields?: FieldValues;
}

/** The icons a block can start with: Remix Icon line icons, drawn in the block's text color. */
export const BLOCK_ICONS = [
  "add",
  "alarm",
  "aspect",
  "bolt",
  "book",
  "braces",
  "branch",
  "broadcast",
  "calculator",
  "calendar",
  "chat",
  "check",
  "clipboard",
  "clock",
  "cloud",
  "code",
  "comment",
  "compass",
  "copy",
  "cursor",
  "database",
  "delete",
  "dice",
  "download",
  "edit",
  "eye",
  "film",
  "filter",
  "flag",
  "flask",
  "focus",
  "folder",
  "function",
  "gamepad",
  "globe",
  "hammer",
  "hash",
  "heart",
  "hourglass",
  "image",
  "infinity",
  "info",
  "key",
  "keyboard",
  "link",
  "list",
  "lock",
  "mail",
  "map",
  "mic",
  "mouse",
  "move",
  "music",
  "mute",
  "next",
  "node",
  "pages",
  "palette",
  "pause",
  "play",
  "puzzle",
  "question",
  "repeat",
  "restart",
  "return",
  "robot",
  "ruler",
  "scene",
  "search",
  "send",
  "shapes",
  "shuffle",
  "sound",
  "sparkle",
  "speed",
  "star",
  "stop",
  "swap",
  "tag",
  "terminal",
  "text",
  "timer",
  "toggle",
  "upload",
  "user",
  "warning",
] as const;

export type BlockIcon = (typeof BLOCK_ICONS)[number];

export interface BlockDefinition {
  opcode: string;
  kind: BlockKind;
  /** The block's words, with `[NAME]` where each field or argument goes. */
  text: string;
  /** Shown at the start of the block when Show Icons on All Blocks is on. */
  icon: BlockIcon;
  doc: string;
  /** Other words to find it by when searching for blocks. */
  aliases?: string[];
  /** The heading it's under in the Add Block menu, like "Players". Headings show in the order they first appear. */
  group?: string;
  fields?: Record<string, FieldDefinition>;
  args?: Record<string, ArgDefinition>;
  returns?: Type;
  /** It also works in a script that runs on the server (ADR 0067). */
  server?: boolean;
  /** Its code awaits, so scripts using it become async. */
  async?: boolean;
  /**
   * C-blocks: the words of a second section, like "else if skipped". Its blocks run when the
   * behavior calls `catchBody.run()`, and print between `middle` and `close`.
   */
  catch?: string;
  /** Blocks it can change into, like `debounce` into `throttle`. An opcode or a full switch. */
  switches?: (string | BlockSwitch)[];
  print: CodeTemplate;
}

export type StatusBarIcon =
  | "info"
  | "success"
  | "warning"
  | "error"
  | "time"
  | "code"
  | "keyboard"
  | "network"
  | "save"
  | "flask"
  | "book"
  | "map";

/** An item an extension adds to the studio's status bar. */
export interface StatusBarItem {
  /** Unique within the extension. */
  id: string;
  text: string;
  icon?: StatusBarIcon;
  tooltip?: string;
  /** Defaults to the left. */
  alignment?: "left" | "right";
  /** Higher sits closer to the edge of its side. */
  priority?: number;
  /**
   * Runs when clicked: one of the extension's own commands, or a studio command from
   * `STUDIO_COMMANDS_FOR_EXTENSIONS`. Without one the item is plain text.
   */
  command?: string;
}

/** The only studio commands an extension's status bar item may run. */
export const STUDIO_COMMANDS_FOR_EXTENSIONS = [
  "run",
  "stop",
  "fullscreen",
  "panel.output",
  "panel.preview",
];

/** The studio menus an extension's command can sit in, besides the Extensions menu. */
export const COMMAND_MENUS = ["File", "Edit", "View", "Run"] as const;
export type CommandMenu = (typeof COMMAND_MENUS)[number];

/**
 * When a command or panel is offered: its own context keys (`Sprocket.context.set`), joined
 * with `&&`, each optionally negated with `!`. `"lessonOpen && !checking"`.
 */
export type WhenClause = string;

/** A command in the command palette and the Extensions menu. Its code runs in the extension. */
export interface CommandContribution {
  /** Unique within the extension. */
  id: string;
  title: string;
  icon?: StatusBarIcon;
  /** Also shows in this studio menu. */
  menu?: CommandMenu;
  /** Offered only while this holds. */
  when?: WhenClause;
  /**
   * While `when` doesn't hold, it stays in the palette and menus, disabled, and says this.
   * Without one it's hidden then.
   */
  disabledWhy?: string;
  /** Its default shortcut. People can change it in Keyboard Shortcuts. */
  keybinding?: Keybinding;
}

/**
 * A shortcut like `"Mod+Shift+K"`, or one per platform. `Mod` is Cmd on a Mac and Ctrl elsewhere.
 * `{ default: "Ctrl+Alt+K", mac: "Mod+Alt+K" }`.
 */
export type Keybinding = string | PlatformKeybinding;

/** A shortcut per platform. A platform not named uses `default`. */
export interface PlatformKeybinding {
  default: string;
  mac?: string;
  win?: string;
  linux?: string;
}

export type KeybindingPlatform = "mac" | "win" | "linux";

/** A button in Sprocket Devtools that runs the extension's command of the same `id`. */
export interface DevtoolsContribution {
  id: string;
  title: string;
  detail?: string;
  /** Its button is disabled while this doesn't hold. */
  when?: WhenClause;
  /** Why its button is disabled, while `when` doesn't hold. */
  disabledWhy?: string;
}

/** A panel the editor can open. It shows a `PanelNode` tree the extension sends, never HTML. */
export interface PanelContribution {
  id: string;
  title: string;
  icon?: StatusBarIcon;
  /** `editor` opens beside your scripts (the default); `side` stacks with Game; `bottom` is a tab beside Output and Assets; `activity` is a button in the activity bar that opens it in the left side bar; `devtools` is a tab in Devtools. */
  location?: "editor" | "side" | "bottom" | "activity" | "devtools";
  /** Offered in View only while this holds. */
  when?: WhenClause;
}

export type PanelIcon =
  | StatusBarIcon
  | "back"
  | "forward"
  | "expand"
  | "check"
  | "user"
  | "star"
  | "server";

export type PanelTone = "success" | "info" | "warning";

/** One box in a `graph` part. */
export interface GraphNode {
  /** Unique within the graph, for its links. */
  id: string;
  label: string;
  detail?: string;
  icon?: PanelIcon;
  tone?: PanelTone;
  /** From left to right; a column with nothing in it takes no room. */
  column: number;
}

/** A line between two of a graph's nodes. */
export interface GraphLink {
  from: string;
  to: string;
  label?: string;
  tone?: PanelTone;
  /** Thicker, while something is crossing it. */
  active?: boolean;
  dashed?: boolean;
}

/** One line in a `log` part. */
export interface LogItem {
  text: string;
  /** When it happened, in milliseconds since 1970. */
  time?: number;
  /** What it's about, before the text. */
  label?: string;
  /** An arrow for something received or sent. */
  way?: "in" | "out";
  detail?: string;
  tone?: PanelTone;
  /** How many times it happened, when that's more than once. */
  count?: number;
}

export type ResultStatus = "pending" | "passed" | "failed";

/** One row in a `results` part: a test and how it went. */
export interface ResultItem {
  title: string;
  status: ResultStatus;
  /** Shown when the row is open: why it failed. */
  message?: string;
  /** Markdown behind a Show Hint button, on a failed row. */
  hint?: string;
  /** Shown when the row is open: what it does, step by step. */
  lines?: string[];
  expected?: string;
  actual?: string;
}

export type GridCell = string | { status: ResultStatus; label: string };

export interface StepItem {
  title: string;
  body?: string;
  /** Marks its number as done. */
  done?: boolean;
  parts?: PanelNode[];
}

/** What a panel shows: a small set of parts the studio draws itself. */
export type PanelNode =
  | { type: "heading"; text: string }
  | {
      type: "title";
      text: string;
      /** A line above the title, like where it sits in a course. */
      eyebrow?: string;
      /** Makes the eyebrow a link back, to an https:// page. */
      eyebrowHref?: string;
      summary?: string;
      /** Small icon buttons at the top right. */
      actions?: { icon: PanelIcon; label: string; action: string }[];
    }
  | { type: "text"; text: string; muted?: boolean }
  /** Markdown, drawn by the studio. Links open in a new tab; HTML isn't allowed. */
  | { type: "markdown"; text: string }
  /** Numbered instructions, each a title, a Markdown body and parts of its own (not more steps). */
  | { type: "steps"; items: StepItem[] }
  /** A YouTube or Vimeo link, or an https:// .mp4 or .webm file. */
  | { type: "video"; url: string; title?: string }
  /**
   * A multiple-choice question. Picking a choice sends `<action>:<index>`; the extension
   * decides if it's right and sends back `picked` and `correct`.
   */
  | {
      type: "choice";
      prompt: string;
      choices: string[];
      action: string;
      picked?: number;
      correct?: boolean;
      /** Shown once `correct` is set. Markdown. */
      explain?: string;
      /** Takes one answer, like a prediction: a wrong one also ends it and shows `explain`. */
      once?: boolean;
    }
  | { type: "results"; items: ResultItem[] }
  | { type: "callout"; tone: "success" | "info" | "warning"; title: string; text?: string }
  | { type: "list"; items: string[] }
  | { type: "table"; rows: [string, string][] }
  /** A table with a header row. A cell is text, or a pass/fail mark with words for screen readers. `csv` names the file for its Copy and Save as CSV buttons. */
  | { type: "grid"; columns: string[]; rows: GridCell[][]; csv?: string }
  | { type: "progress"; value: number; label?: string }
  /** Boxes in columns with lines between them. `label` says what it shows, for screen readers. */
  | { type: "graph"; label: string; nodes: GraphNode[]; links: GraphLink[] }
  /** Things that happened, in the order you give them, with a filter box. */
  | { type: "log"; items: LogItem[] }
  /** Parts side by side, like buttons. A row can't hold another row. */
  | { type: "row"; parts: PanelNode[] }
  /** A dropdown. Picking an option sends `<action>:<value>`. */
  | {
      type: "select";
      label: string;
      action: string;
      value: string;
      options: { value: string; label: string }[];
    }
  | { type: "badge"; text: string }
  | {
      type: "button";
      label: string;
      action: string;
      variant?: "default" | "outline" | "success";
      icon?: PanelIcon;
      /** A tooltip. */
      hint?: string;
      /** Pushes it to the far side of a footer. */
      end?: boolean;
    }
  /** Opens an https:// page in a new tab. */
  | { type: "link"; label: string; href: string; end?: boolean }
  /** A course path: groups of rows, each with a status. A row with an `action` is a button. */
  | {
      type: "path";
      groups: {
        title: string;
        items: {
          label: string;
          detail?: string;
          status: "done" | "current" | "open" | "soon";
          action?: string;
        }[];
      }[];
    }
  | { type: "separator" };

/** A panel's parts, with an optional footer that stays put while the rest scrolls. */
export type PanelView = PanelNode[] | { body: PanelNode[]; footer?: PanelNode[] };

/** A dialog an extension shows. Each button closes it and resolves with its action. */
export interface DialogOptions {
  title: string;
  eyebrow?: string;
  summary?: string;
  body: PanelNode[];
  /** A short line beside the buttons. */
  note?: string;
  buttons: { label: string; action: string; primary?: boolean }[];
  size?: "default" | "large";
}

export interface QuickPickOption {
  id: string;
  label: string;
  detail?: string;
  icon?: PanelIcon;
}

export interface QuickPickOptions {
  title: string;
  placeholder?: string;
  items: QuickPickOption[];
}

export const SIDE_VIEWS = ["explorer", "search", "scm", "extensions"] as const;
export type SideView = (typeof SIDE_VIEWS)[number];

/** Studio views a workspace shows. Everything shows unless it's set to false. */
export interface WorkspaceViews {
  explorer?: boolean;
  inspector?: boolean;
  output?: boolean;
  /** The TypeScript toggle on scripts. */
  typescript?: boolean;
  /** The HTML toggle in Game. */
  html?: boolean;
  /** Clicking the page in the Page Editor to select and reorder. Off, the page only shows. */
  pageEditing?: boolean;
  /** The menus in the web studio's title bar. The desktop app's own menus always show. */
  menubar?: boolean;
  /** The side bar views the activity bar has buttons for, in its order. All of them if left out. */
  sideViews?: SideView[];
}

/** A project an extension opens as its own workspace, like a lesson on its starter. */
export interface WorkspaceOptions {
  /** Unique within the extension. Opening the same id again goes back to its copy. */
  id: string;
  /** Shown as the project's name. */
  title: string;
  /** What Save writes to a `.sprocket` file, or its `project`. Used the first time only. */
  project: unknown;
  views?: WorkspaceViews;
  /** Its own `side` panels, stacked with Game. */
  panels?: string[];
  /**
   * Only these blocks show in the add-block menu: a category (`"event"`, `"control"`,
   * `"operator"`, `"variable"`, `"list"`, `"function"`, `"node"`, `"looks"`), a block's key
   * (`"control:if"`), or the start of one (`"setProp"`, `"setProp:Light"`). Leave it out for every block.
   */
  blocks?: string[];
  /** Other extensions that work in this workspace, by id. None if left out; the one opening it always does. */
  extensions?: string[];
  /** The link that comes back here, under `/x/<extension id>/`. */
  link?: string;
  /**
   * The workspace it opens in: one it contributes, by id, or one written here. Its `views`,
   * `panels`, `blocks` and `extensions` above are part of it too.
   */
  workspace?: string | ProjectWorkspace;
}

/** The extension's workspace that's open now, if any. */
export interface WorkspaceInfo {
  id: string;
}

/** What Source Control shows, for checks on git. */
export interface RepoSnapshot {
  branch?: string;
  branches: string[];
  clean: boolean;
  /** The current branch's commits, newest first. */
  commits: string[];
  /** Each branch's newest commit. */
  tips: Record<string, string>;
}

/** Its open workspace as it is now, to check it somewhere else (like a course's server). */
export interface WorkspaceSnapshot {
  /** The project, as `.sprocket` files hold it, without asset bytes. */
  project: unknown;
  /** Only with `sourceControl`. */
  repo?: RepoSnapshot;
}

/** A value a test step compares against. */
export type TestValue = string | number | boolean;
/** What an expect step compares a prop with: a value, or a list prop's items in order. */
export type ExpectValue = TestValue | string[];

/**
 * One thing a test does to the running app, the way a person would, or one thing it expects
 * to see. Data, not code: the studio runs it, and can show it in plain words.
 */
export type TestStep =
  | { do: "wait"; seconds: number }
  | { do: "press"; node: string }
  /** Presses a row of a List, by its index from 0. */
  | { do: "pressItem"; node: string; index: number }
  | { do: "type"; node: string; text: string }
  /** Types into a box and presses Enter. */
  | { do: "submit"; node: string; text: string }
  /** Moves focus out of a box. */
  | { do: "leave"; node: string }
  | { do: "submitForm"; node: string }
  | { do: "key"; key: string }
  /** Closes the app and runs it again; what it saved in storage stays. */
  | { do: "restart" }
  | {
      do: "expect";
      node: string;
      prop: string;
      toBe?: ExpectValue;
      notToBe?: ExpectValue;
      /** A number from `atLeast` to `atMost` (either can be left out), for things that move. */
      atLeast?: number;
      atMost?: number;
      /** Shown when it fails, in place of a made-up one. `{actual}` is what the app showed. */
      message?: string;
    }
  /** A line the app printed to Output. */
  | { do: "expectOutput"; toInclude: string; message?: string }
  /** The page or scene that's showing. */
  | { do: "expectScene"; name: string; message?: string }
  /** How many clones of a node there are now, not counting the node itself. */
  | {
      do: "expectClones";
      node: string;
      toBe?: number;
      atLeast?: number;
      atMost?: number;
      message?: string;
    }
  /** Source Control: at least this many commits on the current branch. */
  | { do: "expectCommits"; atLeast: number; message?: string }
  /** A branch exists, and with `current`, it's the one checked out. */
  | { do: "expectBranch"; name: string; current?: boolean; message?: string }
  /** Nothing left to commit. */
  | { do: "expectClean"; message?: string }
  /** The current branch has every commit from this one. */
  | { do: "expectMerged"; branch: string; message?: string };

/** A behavioral test: it starts the app fresh, then runs its steps. */
export interface AppTest {
  name: string;
  steps: TestStep[];
}

/** One picked file's results. `error` says why a file couldn't be tested, with no results. */
export interface FileTestResult {
  file: string;
  results: TestResult[];
  error?: string;
}

export interface TestResult {
  name: string;
  passed: boolean;
  message?: string;
  expected?: string;
  actual?: string;
}

const shown = (value: ExpectValue): string =>
  Array.isArray(value)
    ? value.length
      ? value.map(shown).join(", ")
      : "an empty list"
    : typeof value === "string"
      ? `“${value}”`
      : String(value);

/** Whether a prop's value is the one expected; lists match item by item. */
export function sameValue(actual: unknown, expected: ExpectValue) {
  if (!Array.isArray(expected)) return actual === expected;
  return (
    Array.isArray(actual) &&
    actual.length === expected.length &&
    actual.every((item, i) => String(item) === expected[i])
  );
}

/** A test step in plain words, for people reading what a test does. */
export function rangeText(atLeast?: number, atMost?: number): string {
  if (atLeast !== undefined && atMost !== undefined) return `from ${atLeast} to ${atMost}`;
  return atLeast !== undefined ? `at least ${atLeast}` : `at most ${atMost}`;
}

export function describeTestStep(step: TestStep): string {
  switch (step.do) {
    case "wait":
      return `Waits ${step.seconds} ${step.seconds === 1 ? "second" : "seconds"}`;
    case "press":
      return `Presses ${step.node}`;
    case "pressItem":
      return `Presses row ${step.index + 1} of ${step.node}`;
    case "type":
      return `Types ${shown(step.text)} into ${step.node}`;
    case "submit":
      return `Types ${shown(step.text)} into ${step.node} and presses Enter`;
    case "leave":
      return `Leaves ${step.node}`;
    case "submitForm":
      return `Submits ${step.node}`;
    case "key":
      return `Presses the ${step.key} key`;
    case "restart":
      return "Closes the app and opens it again";
    case "expect":
      return step.toBe !== undefined
        ? `Expects ${step.node}'s ${step.prop} to be ${shown(step.toBe)}`
        : step.notToBe !== undefined
          ? `Expects ${step.node}'s ${step.prop} not to be ${shown(step.notToBe)}`
          : step.atLeast !== undefined || step.atMost !== undefined
            ? `Expects ${step.node}'s ${step.prop} to be ${rangeText(step.atLeast, step.atMost)}`
            : `Expects ${step.node} to have ${step.prop}`;
    case "expectOutput":
      return `Expects Output to include ${shown(step.toInclude)}`;
    case "expectScene":
      return `Expects ${step.name} to be showing`;
    case "expectClones":
      return `Expects ${step.toBe !== undefined ? step.toBe : rangeText(step.atLeast, step.atMost)} ${step.toBe === 1 ? "clone" : "clones"} of ${step.node}`;
    case "expectCommits":
      return `Expects at least ${step.atLeast} ${step.atLeast === 1 ? "commit" : "commits"}`;
    case "expectBranch":
      return step.current
        ? `Expects to be on branch ${step.name}`
        : `Expects a branch named ${step.name}`;
    case "expectClean":
      return "Expects everything to be committed";
    case "expectMerged":
      return `Expects ${step.branch} to be merged`;
  }
}

/** The open project's repo, as extensions see it. */
export interface SourceControlState {
  /** Missing while a commit, not a branch, is checked out. */
  branch?: string;
  branches: string[];
  changes: { path: string; kind: "added" | "modified" | "deleted"; staged: boolean }[];
  /** Newest first, on the current branch. */
  commits: { oid: string; message: string; time: number; parents: string[] }[];
}

export type SourceControlEvent =
  | { kind: "commit"; oid: string; message: string }
  | { kind: "checkout"; ref: string }
  | { kind: "branch"; name: string }
  | { kind: "merge"; branch: string }
  | { kind: "stash" | "unstash" | "discard" | "restore" };

/**
 * A kind of contribution an extension adds for others to fill, like VS Code's contribution
 * points. Others list items under `contributes[id]` and ask for the `id` permission; the
 * studio checks each item against `schema` and hands the defining extension what passes.
 */
export interface ContributionPoint {
  /** camelCase, unique across extensions: `lessons`. Also the permission's name. */
  id: string;
  /** Plural, for lists: "Lessons". */
  title: string;
  /** Follows "Allow it to", like "Add lessons". */
  action: string;
  /** What granting it means, in plain words. */
  detail: string;
  /** What one item looks like. Items need a text `id`, unique within the extension. */
  schema: Schema;
  /** Where an item opens, under the defining extension's links: `{extension}` and `{id}` are filled in. */
  link?: string;
}

/** One extension's items in a point, checked against the point's schema. */
export interface PointContribution {
  extension: { id: string; name: string };
  items: (Record<string, unknown> & { id: string })[];
  /** Items left out, and why. */
  problems: string[];
}

export const BLOCK_COLOR_TOKENS = [
  "event",
  "control",
  "looks",
  "operator",
  "variable",
  "list",
  "function",
  "node",
  "extension",
] as const;

export type BlockColorToken = (typeof BLOCK_COLOR_TOKENS)[number];

/** The studio's own CSS variables a theme may set. Nothing else, and only to a color. */
export const UI_COLOR_TOKENS = [
  "background",
  "fg",
  "card",
  "card-fg",
  "popover",
  "popover-fg",
  "tooltip",
  "tooltip-fg",
  "primary",
  "primary-fg",
  "secondary",
  "secondary-fg",
  "muted",
  "muted-fg",
  "accent",
  "accent-fg",
  "destructive",
  "success",
  "success-fg",
  "warning",
  "info",
  "border",
  "input",
  "ring",
  "canvas-grid",
  "canvas-scrollbar",
] as const;

export type UiColorToken = (typeof UI_COLOR_TOKENS)[number];

/**
 * A kind of variable you can pick when you make one, like Cloud variables. Its variables are
 * saved ones kept under `$<id>:`; the extension reads and changes them with `Sprocket.variables`.
 */
export interface VariableKindContribution {
  /** Lowercase letters and digits, like `cloud`. */
  id: string;
  /** What one is called: "Cloud variable". */
  title: string;
  /** Where it's kept, shown when you pick it: "Kept with your Sprocket account, on every device you sign in on." */
  description: string;
}

export interface ThemeContribution {
  id: string;
  label: string;
  /** The light or dark studio it's drawn on top of. */
  base: "light" | "dark";
  /** Block category colors, as `#rrggbb`. */
  blocks?: Partial<Record<BlockColorToken, string>>;
  /** Studio colors, as `#rgb`, `#rrggbb`, or `#rrggbbaa`. */
  ui?: Partial<Record<UiColorToken, string>>;
}

/**
 * Everything an extension adds, like VS Code's contribution points. Each kind needs its
 * permission. Other keys add to points that extensions define (`lessons`).
 */
export interface Contributions {
  blocks?: BlockDefinition[];
  commands?: CommandContribution[];
  /** Buttons in Sprocket Devtools (development builds only), each running one of its commands. */
  devtools?: DevtoolsContribution[];
  statusBar?: StatusBarItem[];
  panels?: PanelContribution[];
  themes?: ThemeContribution[];
  variables?: VariableKindContribution[];
  /** Editor profiles in the Workspaces menu, made of its panels and the studio's. */
  workspaces?: WorkspaceContribution[];
  [point: string]: unknown[] | undefined;
}

/** What a running extension may change about one of its status bar items. */
export interface StatusBarUpdate {
  text?: string;
  tooltip?: string;
  visible?: boolean;
}

export type NotificationKind = "info" | "success" | "warning" | "error";

/** A message in the studio's notification tray. Needs the `notifications` permission. */
export interface ExtensionNotification {
  title: string;
  detail?: string;
  kind?: NotificationKind;
}

export const EXTENSION_PLATFORMS = ["web", "desktop"] as const;
/** The web studio or the desktop app. */
export type ExtensionPlatform = (typeof EXTENSION_PLATFORMS)[number];

/** An extension that another one needs, or works better with (ADR 0058). */
export interface ExtensionDependency {
  id: string;
  /** The versions that work: `1.2.3` (only that one), `^1.2.3`, `~1.2.3`, or `>=1.2.3`. */
  version: string;
  /** Where to install it from: an https:// URL, or a path next to this extension. Built-in ones have none. */
  source?: string;
  /** It works without this one too. */
  optional?: boolean;
}

export interface ExtensionManifest {
  /** Reverse-DNS style, unique: `sprocket.cloud`. */
  id: string;
  name: string;
  version: string;
  publisher: string;
  description: string;
  /** The repository the extension comes from. Its README is the extension's page. */
  repository?: string;
  /** Markdown shown as the extension's page, in place of the repository's README. */
  readme?: string;
  /** Markdown listing what changed in each version, newest first. */
  changelog?: string;
  /** Block color. Without one, blocks use the Extensions color. */
  color?: string;
  /** The module the printed TypeScript imports from. Needed with blocks. */
  module?: string;
  /** Everything it may do. Each contribution kind needs its permission listed here too. */
  permissions: Permission[];
  /** Lets people allow some permissions and not others. Without it, they're allowed together. */
  granularPermissions?: boolean;
  /**
   * The only sites `network` reaches: `"example.com"`, `"*.example.com"` (its subdomains),
   * `"localhost:3000"`, `"localhost:*"` (any port). Without a port, only the usual one. Leave it
   * out to reach any site.
   */
  hosts?: string[];
  /** Where it's available. Leave it out for both. */
  platforms?: ExtensionPlatform[];
  /** Other extensions it uses. People see and agree to each one before it's installed. */
  dependencies?: ExtensionDependency[];
  contributes: Contributions;
  /** Kinds of contribution it defines for other extensions to fill. */
  contributionPoints?: ContributionPoint[];
}

export type FieldValues = Record<string, number | string>;

export interface BodyControl {
  /** Runs the blocks inside as their own script, starting `seconds` from now. */
  run(seconds?: number): { cancel(): void };
}

export interface RunContext {
  fields: FieldValues;
  args: Value[];
  /** Script time, in seconds. Paused with everything else when debugging. */
  time: number;
  /** Kept per block, across runs: the place for timers and counters. */
  state: Record<string, unknown>;
  body: BodyControl;
  /** The blocks in its `catch` section, if it has one. */
  catchBody: BodyControl;
  /** Built-ins only: aborts when nobody waits for the block's promise anymore. */
  signal?: AbortSignal;
}

export interface ListenHost {
  /** The running app's element (a DOM element in browsers); listen there, not the whole page. */
  target?: unknown;
}

/** How a block behaves when it runs. Third-party extensions run these in a sandbox. */
export interface BlockBehavior {
  /** Statements, reporters, and C-blocks. A promise pauses the script until it settles. */
  run?(context: RunContext): Value | Promise<Value> | void;
  /** Hats: start listening, calling `fire` each time the hat should start its script. */
  listen?(fields: FieldValues, fire: () => void, host?: ListenHost): () => void;
  /** Extra checks on the typed-in fields; a message is shown as a problem. */
  check?(fields: FieldValues): string | undefined;
}

export interface Extension extends ExtensionManifest {
  module: string;
  /** The blocks it adds right now: what it declares, once `blocks` is granted. */
  blocks: BlockDefinition[];
  behaviors: Record<string, BlockBehavior>;
  /** Ships with Sprocket and runs in the studio. Every built-in extension is trusted. */
  builtIn?: boolean;
  /** Built-ins only: this studio needs it, so it can't be turned off. */
  required?: boolean;
  /** Built-ins only: it comes with another extension, so the Extensions view doesn't list it. */
  unlisted?: boolean;
  /** Part of Sprocket: its blocks are always there, so it's never listed, added, or turned off. */
  core?: boolean;
  /** Published by Sprocket from the studio's own site. Still sandboxed. Set by the studio, never the manifest. */
  trusted?: boolean;
  /** Built-ins only: starts its code with the same `Sprocket` object a sandboxed extension gets. */
  activate?(api: ExtensionApi): void;
  /** Built-ins only: it was turned off, so it undoes what `activate` changed. */
  deactivate?(): void;
  /** Built-ins only: the running app stopped, so what its blocks opened closes. */
  stopped?(): void;
}

export type Trust = "built-in" | "trusted" | "unverified";

export function trustOf(extension: Extension): Trust {
  return extension.trusted ? "trusted" : extension.builtIn ? "built-in" : "unverified";
}

/** A block search may add a trusted extension to a project in one step. */
export function isTrusted(extension: Extension) {
  return trustOf(extension) !== "unverified";
}

/** Why a block's icon can't be used, if it can't. */
export function blockIconProblem(opcode: string, icon: unknown): string | undefined {
  if (icon === undefined) return `\`${opcode}\` needs an icon, like "bolt" or "timer".`;
  if (!(BLOCK_ICONS as readonly unknown[]).includes(icon))
    return `\`${opcode}\`'s icon ${JSON.stringify(icon)} isn't in the list of block icons.`;
  return undefined;
}

/** An extension from its manifest and code, with every block it declares. */
export function defineExtension(
  definition: ExtensionManifest &
    Pick<
      Extension,
      | "behaviors"
      | "builtIn"
      | "required"
      | "unlisted"
      | "core"
      | "trusted"
      | "activate"
      | "deactivate"
      | "stopped"
    >,
): Extension {
  for (const block of definition.contributes.blocks ?? []) {
    const problem = blockIconProblem(block.opcode, block.icon);
    if (problem) throw new Error(`${definition.id}: ${problem}`);
  }
  return {
    ...definition,
    module: definition.module ?? "",
    blocks: definition.contributes.blocks ?? [],
  };
}

/** The extension as it may act: contributions whose permission isn't granted are left out. */
export function withGrants(extension: Extension, granted: readonly Permission[]): Extension {
  const allowed = (kind: string) =>
    extension.permissions.includes(permissionFor(kind)) && granted.includes(permissionFor(kind));
  const contributes: Contributions = {};
  for (const [kind, list] of Object.entries(extension.contributes))
    if (allowed(kind)) contributes[kind] = list;
  return { ...extension, contributes, blocks: contributes.blocks ?? [] };
}

/** Permissions it declares that aren't granted, among those its code uses while an app runs. */
export function missingRuntimePermissions(
  extension: Pick<ExtensionManifest, "permissions">,
  granted: readonly Permission[],
): Permission[] {
  return extension.permissions.filter(
    (p) => RUNTIME_PERMISSIONS.includes(p) && !granted.includes(p),
  );
}

const registry = new Map<string, Extension>();

export function registerExtension(extension: Extension) {
  registry.set(extension.id, extension);
}

export function unregisterExtension(id: string) {
  registry.delete(id);
}

export function extensions(): Extension[] {
  return [...registry.values()];
}

export function findExtension(id: string): Extension | undefined {
  return registry.get(id);
}

export function findBlock(extension: string, opcode: string) {
  const ext = registry.get(extension);
  const block = ext?.blocks.find((b) => b.opcode === opcode);
  return ext && block
    ? { extension: ext, block, behavior: ext.behaviors[opcode] ?? {} }
    : undefined;
}

/** Status bar items for a side, in order: the highest priority nearest the edge. */
export function statusBarItems(
  list: Extension[],
  alignment: "left" | "right",
): { extension: string; item: StatusBarItem }[] {
  return list
    .flatMap((ext) =>
      (ext.contributes.statusBar ?? [])
        .filter((item) => (item.alignment ?? "left") === alignment)
        .map((item) => ({ extension: ext.id, item })),
    )
    .sort((a, b) => (b.item.priority ?? 0) - (a.item.priority ?? 0));
}

/** The parts of a block's text: words, and the names of its fields and arguments. */
export function blockParts(text: string): ({ word: string } | { input: string })[] {
  return text
    .split(/(\[[A-Z0-9_]+\])/)
    .filter(Boolean)
    .map((part) => {
      const input = /^\[([A-Z0-9_]+)\]$/.exec(part)?.[1];
      return input ? { input } : { word: part.trim() };
    })
    .filter((part) => !("word" in part) || part.word);
}

/** Fills a template's `{NAME}`, `{ASYNC}`, and `{$name}` placeholders. */
export function fillTemplate(
  template: string,
  values: Record<string, string>,
  names: Record<string, string>,
): string {
  return template
    .replace(/\{\$([A-Za-z]+)\}/g, (_, name: string) => names[name] ?? name)
    .replace(/\{([A-Z0-9_]+)\}/g, (match, name: string) => values[name] ?? match);
}

export type LogLevel = "info" | "warning" | "error";

/** What an extension's code passes to `Sprocket.register()`: its manifest, and how its blocks run. */
export interface ExtensionDefinition extends ExtensionManifest {
  behaviors?: Record<string, BlockBehavior>;
}

/** The `Sprocket` global inside an extension. Built-in extensions get the same object. */
export interface AccountReply {
  status: number;
  body?: unknown;
}

export interface ExtensionApi {
  register(definition: ExtensionDefinition): void;
  /** Needs `storage`. Values are JSON. */
  storage: {
    get(key: string): Promise<unknown>;
    set(key: string, value: unknown): Promise<void>;
    remove(key: string): Promise<void>;
  };
  /**
   * Needs `clipboard`: text only. The browser may refuse, and then the promise rejects with its
   * reason. Most only allow it just after a press, and only while the studio has the focus.
   */
  clipboard: {
    readText(): Promise<string>;
    writeText(text: string): Promise<void>;
  };
  /** Needs `statusBar`; the item must be declared in the manifest. */
  statusBar: { update(id: string, update: StatusBarUpdate): void };
  /**
   * Needs `variables`: the open project's variables of a kind it adds. Values are JSON text by
   * key (`$cloud:Store.tasks`); null removes one.
   */
  variables: {
    read(kind: string): Promise<{ project: string; values: Record<string, string> }>;
    write(kind: string, values: Record<string, string | null>): Promise<void>;
    /** After one of them changed in the open project, with the keys that changed. */
    onDidChange(kind: string, handler: (keys: string[]) => void): void;
    /** Before the project runs: what it's waited for, up to 2 seconds, like bringing down newer values. */
    onWillRun(handler: () => unknown): void;
  };
  /**
   * Needs `account`: requests to its own part of Sprocket's server, `/api/x/<its id>/<path>`, as
   * the signed-in person. Status 401 when nobody is signed in, 0 when offline.
   */
  account: {
    fetch(path: string, init?: { method?: "GET" | "POST"; body?: unknown }): Promise<AccountReply>;
  };
  /** Needs `notifications`. */
  notify(notification: ExtensionNotification): Promise<void>;
  /** Needs `commands`; the command must be declared in the manifest, or be a devtools button. */
  commands: { register(id: string, handler: () => void | Promise<void>): void };
  /** Needs `panels`; the panel must be declared in the manifest. */
  panels: {
    render(id: string, view: PanelView): void;
    /** Opens the panel, or brings it to the front. */
    reveal(id: string): void;
    onOpen(id: string, handler: () => void): void;
    /** Runs when the panel is closed everywhere, so it can stop drawing. */
    onClose(id: string, handler: () => void): void;
    onAction(id: string, handler: (action: string) => void): void;
  };
  /** Adds a line to the Logs tab in Devtools, up to 500 characters. Needs no permission. */
  log(text: string, level?: LogLevel): void;
  /** Its own keys for `when` clauses. Values are true when set to anything but false, 0, "" or null. */
  context: { set(key: string, value: TestValue | null): void };
  window: {
    /** Needs `panels`. Resolves with the pressed button's action, or nothing if it was dismissed. */
    showDialog(dialog: DialogOptions): Promise<string | undefined>;
    /** Needs `commands`. Resolves with the picked item's id, or nothing. */
    showQuickPick(pick: QuickPickOptions): Promise<string | undefined>;
  };
  /** Needs `workspaces`. */
  workspace: {
    open(options: WorkspaceOptions): Promise<void>;
    /** Replaces its open workspace's project, as a step Undo can take back. */
    replace(project: unknown, label: string): Promise<void>;
    /** Reads its open workspace's project. Only a workspace it opened, never your others. */
    read(): Promise<WorkspaceSnapshot>;
    /** Goes back to where you were before it opened one of its own. */
    close(): Promise<void>;
    /** Runs now, and each time the open workspace changes: one of its own, or `null`. */
    onDidChange(handler: (workspace: WorkspaceInfo | null) => void): void;
    /** Runs after each change to its open workspace's project. */
    onDidEdit(handler: () => void): void;
  };
  /** Needs `sourceControl`. Changes only work in a workspace it opened. */
  sourceControl: {
    state(): Promise<SourceControlState>;
    /** Commits what's staged, or every change when nothing is. Resolves with the commit. */
    commit(message: string): Promise<string>;
    /** Makes a branch from the current commit and switches to it. */
    createBranch(name: string): Promise<void>;
    checkout(ref: string): Promise<void>;
    merge(branch: string): Promise<void>;
    stash(): Promise<void>;
    unstash(): Promise<void>;
    /** Runs after each commit, switch, merge or stash in the open project. */
    onDidChange(handler: (event: SourceControlEvent) => void): void;
  };
  /** Needs `testing`. */
  app: {
    /** Runs each test on a fresh copy of the open project, out of sight. */
    test(tests: AppTest[]): Promise<TestResult[]>;
    /**
     * Asks the person to pick `.sprocket` files, then runs the tests on each, like grading
     * hand-ins. Only the file names and results come back, never what's in the files.
     */
    testFiles(tests: AppTest[]): Promise<FileTestResult[]>;
  };
  /** Items other extensions add to the points it defines. */
  contributions: {
    get(point: string): Promise<PointContribution[]>;
    onDidChange(point: string, handler: () => void): void;
  };
  /** Links under `/x/<extension id>/`, so a page or another app can open something in it. */
  links: {
    /** Runs when one of its links is opened. Open a workspace here to show it. */
    onOpen(handler: (path: string) => void | Promise<void>): void;
    /** Needs `workspaces`. Goes to one of its own links. */
    open(path: string): void;
  };
}
