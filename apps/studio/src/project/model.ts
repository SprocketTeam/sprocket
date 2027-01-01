import {
  BUILTIN_RECORDS,
  codeName,
  EASES,
  types,
  type AssetKind,
  type Ease,
  type Param,
  type Program,
  type RecordDecl,
  type SceneInfo,
  type SceneNodeInfo,
  type Type,
} from "@sprocket/lang";
import { serverScene, type ServerFile } from "@sprocket/multiplayer/serverFile";
import type { Layout } from "../blocks/serialize.ts";
import { newId } from "../id";
import { builtInScene, isBuiltInNodeId, QUESTION_SCENE } from "./builtInScenes.ts";
import {
  collisionLayers,
  DEFAULT_COLLISION_LAYERS,
  DEFAULT_LAYERS,
  layerChoices,
  projectLayers,
} from "./layers.ts";
import { busNames, DEFAULT_BUSES } from "./buses.ts";
import { soundNames } from "./sounds.ts";
import { eventNames } from "./keyframes.ts";
import { rulesOf, type TransitionRule } from "./transitionRules.ts";

// Like Godot, a scene is only a node tree: its root decides what it is. A scene drawn on the 2D
// screen is "2d"; one laid out as a page of controls is "ui".
export type SceneKind = "ui" | "2d";

export const SCHEMA = 1;

/** What a project makes, chosen when it's made, like a Godot project's renderer: it decides the views, words and how it runs. */
export type ProjectType = "app" | "game";

export const PROJECT_TYPES: Record<
  ProjectType,
  { name: string; scene: SceneKind; preview: string; runsLive: boolean }
> = {
  app: { name: "App", scene: "ui", preview: "App", runsLive: true },
  game: { name: "Game", scene: "2d", preview: "Game", runsLive: false },
};

/** A saved project without a type is a game if it has a 2D scene, else an app. */
export const inferProjectType = (project: Pick<Project, "scenes">): ProjectType =>
  project.scenes.some((s) => sceneKind(s) === "2d") ? "game" : "app";

export interface Project {
  schema?: number;
  /** Which project its cloud variables belong to, on every device; made when they're first used. */
  id?: string;
  name: string;
  /** When it was made, in milliseconds. Missing on one from before this was kept. */
  created?: number;
  /** The template it started from. */
  template?: string;
  /** The shared project it's a copy of, by its id. */
  remixOf?: string;
  type: ProjectType;
  scenes: Scene[];
  /** The id of the scene that shows first. Missing means the first one. */
  main?: string;
  settings: Record<string, PropValue>;
  extensions?: string[];
  /** Where each extension in `extensions` was installed from, so a shared file can offer to install it. */
  extensionSources?: Record<string, string>;
  /** Scripts that run on every node of a class, like Godot's scripts on a base type. */
  bases?: BaseNode[];
  /** Uploaded files; their bytes live outside the project (IndexedDB, or the file's zip). */
  assets?: Asset[];
  /** The app its exported pages sign people in to (ADR 0065). Only for the project with this id, so a copy has none. */
  signIn?: { app: string; project: string };
  /** Folders made in Assets; scenes and assets name the one they're in. */
  folders?: Folder[];
  /** Files that aren't scenes: every script, on nodes or not (ADR 0023). */
  files?: ScriptFile[];
  /** Style files: looks set once and used on many nodes (ADR 0051). */
  styles?: StyleFile[];
  /** What the Export dialog was last set to (ADR 0068). */
  export?: ExportChoices;
  /** Studio settings it sets for whoever opens it (`settings/projectSettings.ts`), checked when read. */
  studio?: Record<string, unknown>;
}

export interface ExportChoices {
  platform?: string;
  /** Website: works offline and can be installed. */
  installable?: boolean;
  /** Web page: compressed into a smaller file. */
  packed?: boolean;
  /** Where the website will be, for the share picture's full address. */
  address?: string;
}

/** A look: style props for the nodes it's attached to and every node of its types. */
export interface StyleFile {
  id: string;
  name: string;
  folder?: string;
  /** Node types it styles every node of, as a type selector does in CSS. */
  types?: NodeClassName[];
  props: Record<string, PropValue>;
}

/** A script, attached to the nodes that list it; on no node it sees no nodes and runs when it's the main file. */
export interface ScriptFile extends NodeScript {
  folder?: string;
  /** Runs from Run until Stop beside every scene; any script reads its public variables by its name. */
  autoload?: true;
  /** Runs on the server for a match (ADR 0067), never in the player's game. */
  server?: true;
  /** The node type it's written for: it attaches only to nodes of this type or a subtype. */
  extends?: NodeType;
}

export interface Folder {
  id: string;
  name: string;
  /** The folder it's inside; missing means the top level. */
  parent?: string;
}

export interface Asset {
  id: string;
  name: string;
  /** Its MIME type, like image/png. */
  type: string;
  size: number;
  folder?: string;
}

/** A node tree, with settings. */
export interface Scene {
  id: string;
  name: string;
  root: SceneNode | null;
  settings: Record<string, PropValue>;
  folder?: string;
  /** The scene it's a subscene of (ADR 0028): that scene's Subscenes node shows it. */
  parent?: string;
}

export interface SceneNode {
  id: string;
  type: NodeType;
  name: string;
  props: Record<string, PropValue>;
  /** Added modifiers (ADR 0012), each bringing props that live in `props`. */
  modifiers?: ModifierName[];
  /** The script files attached to it, by id, in the order they run. */
  scripts?: string[];
  /** The style files attached to it, by id; later ones win. */
  styles?: string[];
  /** Its own values for its scripts' public variables, by script id, then variable name. */
  fields?: Record<string, Record<string, FieldValue>>;
  children: SceneNode[];
  /** Placed from another scene, like Godot's instanced scene: that scene's id. It shows that scene's
   * root and children and runs its scripts; its props are the root's, except `overrides`. */
  instance?: string;
  /** The props set on this instance itself; the rest follow the scene it's from. */
  overrides?: string[];
  /** Presses in the Scene view pass through it, as with Unity's scene picking. */
  unpickable?: true;
  /** Every script in its scene sees it, not only the ones near it (ADR 0073). */
  public?: true;
  /** Only on a running tree's root: the copies `spawn` put inside its nodes, by the node's id. */
  spawned?: Record<string, SceneNode[]>;
}

/** Holds a class's own scripts. Its `type` is the class (often abstract); it's never shown. */
export interface BaseNode extends Omit<SceneNode, "type" | "scripts"> {
  type: NodeClassName;
  scripts?: NodeScript[];
}

export interface NodeScript {
  id: string;
  name: string;
  program: Program;
  layout?: Layout;
  /** Text typed in a text view, kept even when it doesn't read yet; `base` is the code it was typed over. */
  draft?: { text: string; base: string };
  /** Written as code: it opens in the Code view instead of Blocks. */
  code?: true;
}

export type ScriptKind = "blocks" | "code";

export interface ScriptRef {
  scene: Scene;
  node: SceneNode;
  script: NodeScript;
  /** The class it runs on, for a script on a base rather than on one node. */
  base?: NodeClassName;
  /** The script file; on no node, `node` is its stand-in, and on several, the first. */
  file?: ScriptFile;
}

export type PropValue = string | number | boolean | string[];

/** What a node can start a public variable at: lists and records too, as plain JSON. */
export type FieldValue = string | number | boolean | FieldValue[] | { [field: string]: FieldValue };

type PropBase = {
  name: string;
  doc: string;
  /** Hidden in the inspector while another prop has this value, like a time with no transition. */
  hiddenWhen?: Record<string, PropValue>;
  /** Shown only while another prop has one of these values, like a stagger only for cascade. */
  shownWhen?: Record<string, PropValue[]>;
  /** The inspector groups props with the same section under one collapsible heading. */
  section?: string;
  /** Not in the inspector: state a running app sets, like a List's checked rows. */
  scriptOnly?: boolean;
  /** Not in the inspector: its panel edits it, like an Animation's frame times. */
  panelOnly?: boolean;
};

/** Whether the inspector shows `prop`, given the values of the props beside it. */
export const propShown = (prop: PropSpec, values: Record<string, PropValue | undefined>) =>
  !prop.scriptOnly &&
  !prop.panelOnly &&
  (!prop.hiddenWhen ||
    Object.entries(prop.hiddenWhen).every(([name, value]) => values[name] !== value)) &&
  (!prop.shownWhen ||
    Object.entries(prop.shownWhen).every(([name, options]) => options.includes(values[name]!)));

// "length" is a CSS size: a number of pixels, a percentage, or a keyword like auto.
export type PropSpec = PropBase &
  (
    | {
        kind: "text";
        default: string;
        multiline?: boolean;
        /** A picture: a web address, or `asset:<id>` for an uploaded image. */
        image?: boolean;
        /** The picture has to be one of the project's, not a web address or an emoji. */
        assetsOnly?: boolean;
        /** A sound: `asset:<id>` for an uploaded one. */
        sound?: boolean;
        /** A font: `asset:<id>` for an uploaded one. */
        font?: boolean;
        /** One of Remix Icon's icons, by name, like pencil-line. */
        icon?: boolean;
        /** One of the project's draw layers; empty means its parent's. */
        layer?: boolean;
        /** One of the project's collision layers; empty means Default. */
        collisionLayer?: boolean;
      }
    | {
        kind: "number";
        default: number | string;
        min?: number;
        max?: number;
        step?: number;
        /** Words it can be instead of a number, like zIndex's auto. Scripts read them as 0. */
        keywords?: string[];
        /** It can be left empty (""), which means it isn't set; scripts read that as 0. */
        optional?: boolean;
        /** What empty means, shown in the empty box. */
        placeholder?: string;
      }
    | { kind: "boolean"; default: boolean }
    | { kind: "choice"; default: string; options: string[] }
    | {
        kind: "color";
        default: string;
        /** The color empty means, shown muted in the empty box. */
        placeholder?: string;
      }
    | { kind: "length"; default: string; keywords: string[] }
    | {
        kind: "list";
        default: string[];
        /** What each item is to scripts; text when left out. */
        of?: "boolean";
      }
    /** Scenes in order, by id. */
    | { kind: "scenes"; default: string[] }
    /** Named sounds, each a JSON SoundItem (project/sounds.ts). */
    | { kind: "sounds"; default: string[] }
  );

export interface MethodSpec {
  name: string;
  params?: Param[];
  doc: string;
}

export interface SignalSpec {
  name: string;
  params: Param[];
  doc: string;
}

export interface NodeClass {
  extends?: string;
  doc: string;
  abstract?: boolean;
  canHaveChildren?: boolean;
  props?: PropSpec[];
  signals?: SignalSpec[];
  methods?: MethodSpec[];
  keywords?: string[];
  defaults?: Record<string, PropValue>;
  /** Modifiers every node of this class has, built in (names from MODIFIERS). */
  modifiers?: string[];
}

export interface NodeTypeSpec {
  doc: string;
  canHaveChildren: boolean;
  props: PropSpec[];
  signals: SignalSpec[];
  methods: MethodSpec[];
}

const validate: MethodSpec = {
  name: "validate",
  doc: "Run its checks now and show the first problem in its error.",
};

const clear: MethodSpec = {
  name: "clear",
  doc: "Remove every copy that spawn put inside it.",
};

const icon = (doc: string, fallback = ""): PropSpec => ({
  name: "icon",
  kind: "text",
  default: fallback,
  icon: true,
  doc,
});

const horizontalAlign: PropSpec = {
  name: "horizontalAlign",
  kind: "choice",
  default: "left",
  options: ["left", "center", "right"],
  doc: "Which side the text lines up on.",
};

const reserve: PropSpec = {
  name: "reserve",
  kind: "boolean",
  default: false,
  doc: "Keep room for an empty line when there's no text, or when it ends in a new line.",
};

// Like Godot's Label: alignment in its box, and whether long lines wrap.
const textLayout: PropSpec[] = [
  horizontalAlign,
  {
    name: "verticalAlign",
    kind: "choice",
    default: "top",
    options: ["top", "center", "bottom"],
    doc: "Where the text sits when its box is taller than the text.",
  },
  {
    name: "wrap",
    kind: "boolean",
    default: true,
    doc: "Break long lines to fit. Off: a long line is cut off with ….",
  },
];

export const ANCHORS = [
  "top",
  "top-left",
  "top-right",
  "left",
  "center",
  "right",
  "bottom",
  "bottom-left",
  "bottom-right",
] as const;

const anchor2D: PropSpec = {
  name: "anchor",
  kind: "choice",
  default: "center",
  options: [...ANCHORS],
  doc: "The point of it that sits on its x and y, which it turns and scales around.",
};

/** Where an anchor is across and down its box: 0, 0.5 or 1. Unknown ones are the center. */
export function anchorPoint(anchor: PropValue | undefined): { x: number; y: number } {
  const a = String(anchor ?? "center");
  return {
    x: a.endsWith("left") ? 0 : a.endsWith("right") ? 1 : 0.5,
    y: a.startsWith("top") ? 0 : a.startsWith("bottom") ? 1 : 0.5,
  };
}

const textParam: Param = { name: "text", type: types.text };
const numberParam = (name: string): Param => ({ name, type: types.number });

export const NODE_CLASSES = {
  Node: {
    doc: "The base of every node. On its own, it only holds other nodes.",
    keywords: ["root", "group", "hud", "layer", "folder"],
    props: [
      {
        name: "enabled",
        kind: "boolean",
        default: true,
        doc: "Whether it and the nodes inside it show, run, and touch other nodes.",
      },
      {
        name: "process",
        kind: "choice",
        default: "inherit",
        options: ["inherit", "pausable", "whenPaused", "always", "disabled"],
        doc: "When it runs while the game is paused. inherit: like the node it's in (pausable at the root). pausable: stops. whenPaused: runs only then. always: runs either way. disabled: never runs.",
      },
    ],
  },
  Animation: {
    extends: "Node",
    canHaveChildren: false,
    doc: "One of a Sprite's animations: pictures shown one after another, and named events.",
    keywords: [
      "animation",
      "frames",
      "flipbook",
      "costumes",
      "spritesheet",
      "animatedsprite",
      "keyframes",
      "timeline",
      "animationplayer",
    ],
    props: [
      {
        name: "frames",
        kind: "list",
        default: [],
        doc: "Its pictures in order: uploaded images, or where they are on the web.",
      },
      {
        name: "fps",
        kind: "number",
        default: 8,
        min: 0,
        doc: "How many frames it shows a second, for frames without their own times.",
      },
      {
        name: "loop",
        kind: "boolean",
        default: true,
        doc: "Start over after the last frame. Off: stop there and send animationFinished.",
      },
      {
        name: "length",
        kind: "number",
        default: 0,
        min: 0,
        step: 0.1,
        doc: "How long it runs, in seconds. 0: until its last frame, layer key, or event.",
      },
      {
        name: "times",
        kind: "list",
        default: [],
        panelOnly: true,
        doc: "When each frame starts, in seconds, in the order of its frames. Set them in the Animation panel.",
      },
      {
        name: "events",
        kind: "list",
        default: [],
        doc: "Named moments on its timeline. The Sprite sends animationEvent as it plays past one.",
      },
      {
        name: "layers",
        kind: "list",
        default: [],
        panelOnly: true,
        doc: "Pictures drawn over its frames, each changing at its own times.",
      },
      {
        name: "playsOver",
        kind: "list",
        default: [],
        doc: "Animations it plays on top of. Empty: it plays only as the sprite's animation.",
      },
    ],
  },
  Audio: {
    extends: "Node",
    modifiers: ["Audio"],
    doc: "A node with the Audio modifier built in, for playing sounds.",
    keywords: [
      "music",
      "audio",
      "song",
      "loop",
      "ambience",
      "background music",
      "speaker",
      "AudioPlayer",
      "AudioStreamPlayer",
    ],
  },
  Timer: {
    extends: "Node",
    doc: "Counts down, then sends a signal.",
    keywords: ["wait", "interval", "countdown", "clock"],
    props: [
      { name: "seconds", kind: "number", default: 1, min: 0, doc: "How long to count down." },
      { name: "repeat", kind: "boolean", default: false, doc: "Start again after finishing." },
    ],
    signals: [{ name: "timeout", params: [], doc: "Sent when the countdown finishes." }],
  },
  Control: {
    extends: "Node",
    abstract: true,
    doc: "The base of every user interface node.",
    props: [
      { name: "visible", kind: "boolean", default: true, doc: "Whether it's shown." },
      {
        name: "hasFocus",
        kind: "boolean",
        default: false,
        doc: "Whether it has the keyboard focus. Setting it moves the focus here.",
      },
      {
        name: "expand",
        kind: "boolean",
        default: false,
        doc: "Take up the spare room in the row or column it's in.",
      },
      {
        name: "opacity",
        kind: "number",
        default: 1,
        min: 0,
        max: 1,
        step: 0.01,
        doc: "How solid it and the nodes inside it are: 1 is solid, 0 is invisible.",
      },
    ],
    methods: [
      {
        name: "grabFocus",
        doc: "Give it the keyboard focus.",
      },
    ],
    signals: [
      { name: "focused", params: [], doc: "Sent when it gets the keyboard focus." },
      { name: "unfocused", params: [], doc: "Sent when it loses the keyboard focus." },
      {
        name: "hovered",
        params: [],
        doc: "Sent when the mouse moves onto it. Touch never sends it.",
      },
      { name: "unhovered", params: [], doc: "Sent when the mouse moves off it." },
    ],
  },
  Layout: {
    extends: "Control",
    abstract: true,
    canHaveChildren: true,
    doc: "The base of controls that arrange the nodes inside them.",
    methods: [clear],
    props: [
      {
        name: "maxWidth",
        kind: "number",
        default: "",
        optional: true,
        min: 0,
        doc: "The widest it gets, in pixels, staying centered. Empty means no limit.",
      },
    ],
  },
  Container: {
    extends: "Layout",
    canHaveChildren: true,
    doc: "Lays out the nodes inside it in a row or a column.",
    keywords: ["box", "stack", "row", "column", "vbox", "hbox", "flex", "layout"],
    props: [
      {
        name: "direction",
        kind: "choice",
        default: "column",
        options: ["column", "row"],
        doc: "Stack children top to bottom, or left to right.",
      },
      {
        name: "gap",
        kind: "number",
        default: 8,
        min: 0,
        doc: "Space between children, in pixels.",
      },
      {
        name: "align",
        kind: "choice",
        default: "stretch",
        options: ["stretch", "start", "center", "end"],
        doc: "Where children line up across the direction.",
      },
      {
        name: "justify",
        kind: "choice",
        default: "start",
        options: ["start", "center", "end", "space-between", "space-around", "space-evenly"],
        doc: "Where children sit along the direction, and how spare room is shared.",
      },
      {
        name: "wrap",
        kind: "boolean",
        default: false,
        doc: "Start a new line when children don't fit, instead of squeezing them.",
      },
    ],
    signals: [{ name: "pressed", params: [], doc: "Sent when the container is pressed." }],
  },
  Grid: {
    extends: "Layout",
    canHaveChildren: true,
    doc: "Lays out the nodes inside it in rows of equal columns.",
    keywords: ["table", "columns", "layout"],
    props: [
      { name: "columns", kind: "number", default: 2, min: 1, doc: "How many columns." },
      { name: "gap", kind: "number", default: 8, min: 0, doc: "Space between cells, in pixels." },
    ],
    signals: [{ name: "pressed", params: [], doc: "Sent when the grid is pressed." }],
  },
  Panel: {
    extends: "Layout",
    canHaveChildren: true,
    doc: "A card with a border and padding around the nodes inside it.",
    keywords: ["card", "box", "group", "frame"],
    defaults: {
      paddingX: 12,
      paddingY: 12,
      background: "#ffffff",
      borderWidth: 1,
      borderColor: "#e4e4e7",
      borderRadius: 12,
      shadow: "small",
    },
    signals: [{ name: "pressed", params: [], doc: "Sent when the panel is pressed." }],
  },
  Subpages: {
    extends: "Layout",
    canHaveChildren: false,
    doc: "Shows one of its page's subpages at a time. Each is set up fresh when it shows.",
    keywords: ["tabs", "subpage", "subscene", "router", "outlet", "views", "screens", "navigation"],
    props: [
      {
        name: "start",
        kind: "number",
        default: 1,
        min: 1,
        step: 1,
        doc: "The subpage it starts on, counting from 1. The editor shows it too.",
      },
    ],
  },
  Dialog: {
    extends: "Layout",
    canHaveChildren: true,
    doc: "A window over the whole app. While it's visible, nothing behind it can be used.",
    keywords: ["modal", "popup", "alert", "confirm", "overlay", "window", "sheet", "AcceptDialog"],
    defaults: {
      visible: false,
      maxWidth: 380,
      paddingX: 20,
      paddingY: 20,
      background: "#ffffff",
      borderRadius: 16,
      shadow: "large",
    },
    props: [
      {
        name: "gap",
        kind: "number",
        default: 12,
        min: 0,
        doc: "Space between children, in pixels.",
      },
      {
        name: "dismissible",
        kind: "boolean",
        default: true,
        doc: "Escape or a click outside closes it and sends closed.",
      },
      {
        name: "backdrop",
        kind: "color",
        default: "#18181b80",
        doc: "The color laid over the app behind it.",
      },
    ],
    signals: [
      {
        name: "closed",
        params: [],
        doc: "Sent when Escape or a click outside closes it, not when a script hides it.",
      },
    ],
  },
  Center: {
    extends: "Layout",
    canHaveChildren: true,
    doc: "Centers the nodes inside it.",
    keywords: ["middle", "align", "layout"],
    signals: [{ name: "pressed", params: [], doc: "Sent when it's pressed." }],
  },
  Scroll: {
    extends: "Layout",
    canHaveChildren: true,
    doc: "Scrolls the nodes inside it when they don't fit.",
    keywords: ["overflow", "scroll view"],
    defaults: { height: "200" },
    signals: [{ name: "pressed", params: [], doc: "Sent when it's pressed." }],
  },
  Form: {
    extends: "Layout",
    canHaveChildren: true,
    doc: "Groups input boxes, and submits them together once every required one is filled in.",
    methods: [
      {
        name: "submit",
        doc: "Check every box inside it, and send submitted if they all pass.",
      },
      { name: "reset", doc: "Put its boxes back how they were designed and clear their errors." },
    ],
    keywords: ["submit", "enter", "sign up", "login", "fields", "validation"],
    props: [
      {
        name: "gap",
        kind: "number",
        default: 8,
        min: 0,
        doc: "Space between children, in pixels.",
      },
      {
        name: "clearOnSubmit",
        kind: "boolean",
        default: false,
        doc: "Empty its boxes after it submits.",
      },
    ],
    signals: [
      {
        name: "submitted",
        params: [],
        doc: "Sent when it's submitted with every required box filled in.",
      },
    ],
  },
  Field: {
    extends: "Layout",
    canHaveChildren: true,
    doc: "Adds a label, an optional hint, and a problem message to the box inside it.",
    keywords: ["label", "form", "caption", "hint"],
    props: [
      { name: "label", kind: "text", default: "Label", doc: "What the box is for." },
      { name: "hint", kind: "text", default: "", doc: "Extra help shown under the box." },
    ],
  },
  List: {
    extends: "Layout",
    canHaveChildren: true,
    doc: "Shows a row for each of its items, then one per node inside it.",
    keywords: ["rows", "items", "ul", "itemlist"],
    props: [
      { name: "items", kind: "list", default: [], doc: "The text of each row." },
      {
        name: "checkable",
        kind: "boolean",
        default: false,
        doc: "Give each row a checkbox. A checked row's text is crossed out.",
      },
      {
        name: "checked",
        kind: "list",
        of: "boolean",
        default: [],
        scriptOnly: true,
        doc: "Whether each row is checked, in the same order as items. Rows past its end aren't.",
      },
    ],
    signals: [
      { name: "pressed", params: [], doc: "Sent when the list is pressed." },
      { name: "itemPressed", params: [numberParam("index")], doc: "Sent when a row is pressed." },
      {
        name: "itemToggled",
        params: [numberParam("index"), { name: "checked", type: types.boolean }],
        doc: "Sent when a row's box is checked or unchecked, after checked changes.",
      },
    ],
  },
  Label: {
    extends: "Control",
    doc: "Shows a line of text.",
    keywords: ["text", "string"],
    props: [
      { name: "text", kind: "text", default: "Label", doc: "The text to show.", multiline: true },
      ...textLayout,
      reserve,
    ],
    signals: [{ name: "pressed", params: [], doc: "Sent when the label is pressed." }],
  },
  Paragraph: {
    extends: "Control",
    canHaveChildren: true,
    doc: "Shows the nodes inside it as one text that wraps together.",
    keywords: ["text", "sentence", "inline", "link in text", "rich text", "p"],
    props: [
      {
        name: "spaces",
        kind: "boolean",
        default: true,
        doc: "Put spaces between its parts. Off: only the spaces typed in their text.",
      },
      {
        name: "horizontalAlign",
        kind: "choice",
        default: "auto",
        options: ["auto", "left", "center", "right"],
        doc: "Which side the text lines up on. auto: the side its language starts from.",
      },
    ],
    signals: [{ name: "pressed", params: [], doc: "Sent when the paragraph is pressed." }],
  },
  Heading: {
    extends: "Control",
    doc: "A title for a page or a section.",
    keywords: ["title", "header", "h1"],
    props: [
      { name: "text", kind: "text", default: "Heading", doc: "The text to show." },
      {
        name: "level",
        kind: "choice",
        default: "1",
        options: ["1", "2", "3"],
        doc: "1 is the biggest, for the page's title.",
      },
      ...textLayout,
      reserve,
    ],
    signals: [{ name: "pressed", params: [], doc: "Sent when the heading is pressed." }],
  },
  Link: {
    extends: "Control",
    doc: "Text that opens a web page when pressed.",
    keywords: ["url", "anchor", "href"],
    props: [
      { name: "text", kind: "text", default: "Link", doc: "The text to show." },
      {
        name: "url",
        kind: "text",
        default: "https://",
        doc: "The page it opens, starting with https://, or # and a node's name to scroll to that node.",
      },
      reserve,
    ],
    signals: [{ name: "pressed", params: [], doc: "Sent when the link is pressed." }],
  },
  Image: {
    extends: "Control",
    doc: "Shows a picture: an uploaded image, or one from the web.",
    keywords: ["picture", "photo", "img"],
    props: [
      {
        name: "url",
        kind: "text",
        default: "",
        image: true,
        doc: "Its picture: an uploaded image, or where one is on the web.",
      },
      { name: "alt", kind: "text", default: "", doc: "Describes the picture for screen readers." },
      {
        name: "fit",
        kind: "choice",
        default: "contain",
        options: ["contain", "cover", "fill"],
        doc: "How the picture fills its box: contain shows all of it, cover fills the box and crops, fill stretches it.",
      },
    ],
    defaults: { width: "160" },
    signals: [{ name: "pressed", params: [], doc: "Sent when the image is pressed." }],
  },
  Icon: {
    extends: "Control",
    doc: "An icon in any size and color, from Remix Icon.",
    keywords: ["symbol", "glyph", "pictogram", "svg", "emoji"],
    props: [
      icon("Which icon. A script can set it to another icon's name.", "star-line"),
      { name: "size", kind: "number", default: 20, min: 0, doc: "How big it is, in pixels." },
      {
        name: "color",
        kind: "color",
        default: "",
        doc: "Its color. Empty uses the text color around it.",
      },
      {
        name: "alt",
        kind: "text",
        default: "",
        doc: "Describes it for screen readers. Leave it empty when it's only decoration.",
      },
    ],
    signals: [{ name: "pressed", params: [], doc: "Sent when the icon is pressed." }],
  },
  Separator: {
    extends: "Control",
    doc: "A thin line between things.",
    keywords: ["divider", "line", "rule", "hr"],
  },
  ProgressBar: {
    extends: "Control",
    doc: "Shows how far along something is.",
    keywords: ["progress", "loading", "meter", "bar"],
    props: [
      { name: "value", kind: "number", default: 50, min: 0, doc: "How far along it is." },
      { name: "max", kind: "number", default: 100, min: 0, doc: "The value when it's full." },
      {
        name: "fillColor",
        kind: "color",
        default: "",
        placeholder: "#18181b",
        doc: "The color of the filled part. Empty is near-black.",
      },
    ],
    signals: [{ name: "pressed", params: [], doc: "Sent when the progress bar is pressed." }],
  },
  Clickable: {
    extends: "Control",
    abstract: true,
    doc: "The base of controls that are pressed or toggled.",
    props: [
      { name: "text", kind: "text", default: "Button", doc: "The text on it or beside it." },
      { name: "disabled", kind: "boolean", default: false, doc: "Whether it can't be used." },
    ],
    signals: [
      { name: "down", params: [], doc: "Sent when a pointer presses it down, before it's let go." },
      {
        name: "up",
        params: [],
        doc: "Sent when the pointer that pressed it is let go, or slides off it.",
      },
    ],
  },
  Button: {
    extends: "Clickable",
    doc: "Something to press.",
    keywords: ["click", "press", "tap", "icon button", "toolbar"],
    props: [
      {
        name: "variant",
        kind: "choice",
        default: "primary",
        options: ["primary", "secondary", "outline", "ghost", "destructive", "plain"],
        doc: "Its look before any styles. ghost: no background until the pointer is over it. plain: no background or space around it.",
      },
      icon("An icon beside its text, or on its own when the text is empty."),
      {
        name: "iconPosition",
        kind: "choice",
        default: "start",
        options: ["start", "end"],
        hiddenWhen: { icon: "" },
        doc: "Whether the icon comes before or after the text.",
      },
      {
        name: "iconSize",
        kind: "number",
        default: "",
        optional: true,
        min: 0,
        placeholder: "auto",
        hiddenWhen: { icon: "" },
        doc: "How big the icon is, in pixels. Empty is a little bigger than the text.",
      },
      {
        name: "alt",
        kind: "text",
        default: "",
        doc: "What screen readers call it. Empty uses its text.",
      },
    ],
    signals: [{ name: "pressed", params: [], doc: "Sent when the button is pressed." }],
  },
  SubmitButton: {
    extends: "Button",
    defaults: { text: "Submit" },
    doc: "A button that submits the Form it's in.",
    keywords: ["send", "save", "form", "enter"],
  },
  CheckBox: {
    extends: "Clickable",
    methods: [validate],
    defaults: { text: "CheckBox" },
    doc: "A box that's checked or not.",
    keywords: ["tick", "toggle", "boolean"],
    props: [{ name: "checked", kind: "boolean", default: false, doc: "Whether it's checked." }],
    signals: [
      {
        name: "toggled",
        params: [{ name: "checked", type: types.boolean }],
        doc: "Sent when it's checked or unchecked.",
      },
    ],
  },
  Switch: {
    extends: "Clickable",
    methods: [validate],
    defaults: { text: "Switch" },
    doc: "A switch that's on or off.",
    keywords: ["toggle", "on off", "checkbutton"],
    props: [{ name: "on", kind: "boolean", default: false, doc: "Whether it's on." }],
    signals: [
      {
        name: "toggled",
        params: [{ name: "on", type: types.boolean }],
        doc: "Sent when it's turned on or off.",
      },
    ],
  },
  TextField: {
    extends: "Control",
    methods: [validate],
    abstract: true,
    doc: "The base of boxes to type text into.",
    props: [
      { name: "value", kind: "text", default: "", doc: "The text in the box." },
      { name: "placeholder", kind: "text", default: "", doc: "Hint shown while the box is empty." },
      {
        name: "required",
        kind: "boolean",
        default: false,
        doc: "Its Form won't submit while it's empty.",
      },
      {
        name: "error",
        kind: "text",
        default: "",
        doc: "The problem shown under it. Empty shows none.",
      },
    ],
    signals: [{ name: "changed", params: [textParam], doc: "Sent on every edit." }],
  },
  TextInput: {
    extends: "TextField",
    doc: "A box to type a line of text into.",
    keywords: ["field", "entry", "lineedit", "input"],
    signals: [{ name: "submitted", params: [textParam], doc: "Sent when Enter is pressed." }],
  },
  TextArea: {
    extends: "TextField",
    doc: "A box to type several lines of text into.",
    keywords: ["multiline", "textedit", "notes"],
    props: [
      { name: "rows", kind: "number", default: 4, min: 1, doc: "How many lines tall it is." },
    ],
  },
  Picker: {
    extends: "Control",
    abstract: true,
    canHaveChildren: true,
    methods: [validate, clear],
    doc: "The base of boxes that open a list. Nodes inside it show under its options.",
    props: [
      {
        name: "options",
        kind: "list",
        default: ["One", "Two", "Three"],
        doc: "The options, in order.",
      },
      { name: "value", kind: "text", default: "", doc: "The option that's picked." },
      {
        name: "placeholder",
        kind: "text",
        default: "",
        doc: "Hint shown while nothing is picked.",
      },
      { name: "disabled", kind: "boolean", default: false, doc: "Whether it can't be used." },
      {
        name: "required",
        kind: "boolean",
        default: false,
        doc: "Its Form won't submit while nothing is picked.",
      },
      {
        name: "error",
        kind: "text",
        default: "",
        doc: "The problem shown under it. Empty shows none.",
      },
    ],
    signals: [{ name: "changed", params: [textParam], doc: "Sent when another option is picked." }],
  },
  Dropdown: {
    extends: "Picker",
    defaults: { value: "One" },
    doc: "Picks one option from a list. Nodes inside it show in the list.",
    keywords: ["select", "choice", "optionbutton", "menu"],
  },
  Combobox: {
    extends: "Picker",
    defaults: { placeholder: "Search" },
    doc: "A Dropdown with a box to search its options. Nodes inside it show in the list.",
    keywords: ["autocomplete", "search", "select", "typeahead", "suggestions", "filter"],
    props: [
      {
        name: "search",
        kind: "text",
        default: "",
        scriptOnly: true,
        doc: "What was typed last to find an option.",
      },
      {
        name: "anyText",
        kind: "boolean",
        default: false,
        doc: "Take whatever is typed as its value, even when no option matches.",
      },
    ],
    signals: [
      { name: "searched", params: [textParam], doc: "Sent on every edit, with what's typed." },
    ],
  },
  Option: {
    extends: "Clickable",
    defaults: { text: "Option" },
    doc: "A row in a Dropdown's or a Combobox's list. Picking it makes its text the value.",
    keywords: ["item", "choice", "menu item", "action", "create", "row"],
    props: [
      icon("An icon before its text."),
      {
        name: "action",
        kind: "boolean",
        default: false,
        doc: "Picking it only sends pressed, and searching doesn't hide it.",
      },
      {
        name: "noMatches",
        kind: "boolean",
        default: false,
        doc: "Show it only when nothing in the list matches.",
      },
    ],
    signals: [{ name: "pressed", params: [], doc: "Sent when it's picked, by a press or Enter." }],
  },
  Range: {
    extends: "Control",
    methods: [validate],
    abstract: true,
    doc: "The base of controls that pick a number between a minimum and a maximum.",
    props: [
      { name: "value", kind: "number", default: 0, doc: "The number that's picked." },
      { name: "min", kind: "number", default: 0, doc: "The smallest it can be." },
      { name: "max", kind: "number", default: 100, doc: "The biggest it can be." },
      { name: "step", kind: "number", default: 1, min: 0, doc: "How far apart the choices are." },
    ],
    signals: [
      { name: "changed", params: [numberParam("value")], doc: "Sent when the number changes." },
    ],
  },
  Slider: {
    extends: "Range",
    doc: "Drag to pick a number.",
    keywords: ["range", "hslider", "volume"],
    props: [
      {
        name: "trackHeight",
        kind: "number",
        default: 6,
        min: 0,
        section: "Track",
        doc: "How thick the bar is, in pixels.",
      },
      {
        name: "trackRadius",
        kind: "number",
        default: "",
        min: 0,
        optional: true,
        placeholder: "Round",
        section: "Track",
        doc: "How rounded the bar's ends are, in pixels. Empty is fully round.",
      },
      {
        name: "fillColor",
        kind: "color",
        default: "",
        placeholder: "#18181b",
        section: "Track",
        doc: "The color of the bar up to the handle. Empty is near-black.",
      },
      {
        name: "trackColor",
        kind: "color",
        default: "",
        placeholder: "#e4e4e7",
        section: "Track",
        doc: "The color of the bar past the handle. Empty is light gray.",
      },
      {
        name: "thumbWidth",
        kind: "number",
        default: 28,
        min: 0,
        section: "Thumb",
        doc: "How wide the handle you drag is, in pixels.",
      },
      {
        name: "thumbHeight",
        kind: "number",
        default: 18,
        min: 0,
        section: "Thumb",
        doc: "How tall the handle is, in pixels.",
      },
      {
        name: "thumbRadius",
        kind: "number",
        default: "",
        min: 0,
        optional: true,
        placeholder: "Round",
        section: "Thumb",
        doc: "How rounded the handle's corners are, in pixels. Empty is fully round.",
      },
      {
        name: "thumbColor",
        kind: "color",
        default: "",
        placeholder: "#ffffff",
        section: "Thumb",
        doc: "The handle's color. Empty is white.",
      },
      {
        name: "thumbImage",
        kind: "text",
        default: "",
        image: true,
        section: "Thumb",
        doc: "A picture drawn on the handle, filling it.",
      },
      {
        name: "thumbBorderWidth",
        kind: "number",
        default: 0,
        min: 0,
        section: "Thumb",
        doc: "How thick the handle's border is, in pixels. 0 is a faint outline.",
      },
      {
        name: "thumbBorderColor",
        kind: "color",
        default: "",
        placeholder: "#18181b",
        section: "Thumb",
        hiddenWhen: { thumbBorderWidth: 0 },
        doc: "The color of the handle's border. Empty is near-black.",
      },
    ],
  },
  NumberInput: {
    extends: "Range",
    doc: "A box to type a number into, with arrows to step it.",
    keywords: ["spinbox", "number field", "stepper"],
  },
  Canvas: {
    extends: "Control",
    canHaveChildren: true,
    doc: "A game screen inside a page, with its own size, scaled to fit.",
    keywords: ["gameview", "stage", "game", "2d", "viewport"],
    props: [
      { name: "width", kind: "number", default: 480, min: 1, doc: "Its width in game pixels." },
      { name: "height", kind: "number", default: 360, min: 1, doc: "Its height in game pixels." },
      {
        name: "stretch",
        kind: "choice",
        default: "keep",
        options: ["keep", "expand"],
        doc: "How it fills a screen of another shape. keep: scaled to fit, with bars around it. expand: it grows to fill the screen, which changes width and height.",
      },
      { name: "background", kind: "color", default: "#1e293b", doc: "The color behind sprites." },
    ],
    signals: [
      {
        name: "pressed",
        params: [numberParam("x"), numberParam("y")],
        doc: "Sent when the screen is pressed, with where, in game pixels.",
      },
    ],
  },
  Node2D: {
    extends: "Node",
    abstract: true,
    canHaveChildren: true,
    doc: "The base of game nodes. Its position is in game pixels from the top left, and the nodes inside it move with it.",
    props: [
      { name: "x", kind: "number", default: 0, doc: "Across, in game pixels." },
      { name: "y", kind: "number", default: 0, doc: "Down, in game pixels." },
      { name: "rotation", kind: "number", default: 0, doc: "Turned clockwise, in degrees." },
      {
        name: "scaleX",
        kind: "number",
        default: 1,
        step: 0.1,
        doc: "How wide it's drawn: 1 is its normal size, and below 0 flips it.",
      },
      {
        name: "scaleY",
        kind: "number",
        default: 1,
        step: 0.1,
        doc: "How tall it's drawn: 1 is its normal size, and below 0 flips it.",
      },
      {
        name: "uniformScale",
        kind: "boolean",
        default: true,
        doc: "Whether the Inspector keeps its scale the same across and down.",
      },
      {
        name: "opacity",
        section: "Rendering",
        kind: "number",
        default: 1,
        min: 0,
        max: 1,
        step: 0.01,
        doc: "How solid it and the nodes inside it are: 1 is solid, 0 is invisible.",
      },
      { name: "visible", kind: "boolean", default: true, doc: "Whether it's shown." },
      {
        name: "layer",
        section: "Rendering",
        kind: "text",
        default: "",
        layer: true,
        doc: "The draw layer it's on. Later layers draw on top. Empty: its parent's layer.",
      },
      {
        name: "order",
        section: "Rendering",
        kind: "number",
        default: 0,
        step: 1,
        doc: "Within its layer, higher draws on top. Nodes inside it add theirs to it.",
      },
      {
        name: "scroll",
        section: "Rendering",
        kind: "number",
        default: 1,
        step: 0.1,
        doc: "How much it moves when the camera does: 1 moves with the world, 0 stays put on the screen.",
      },
    ],
  },
  Group2D: {
    extends: "Node2D",
    doc: "Moves, turns, and scales the game nodes inside it together.",
    keywords: ["node2d", "parent", "transform", "root"],
    methods: [clear],
    signals: [
      {
        name: "pressed",
        params: [numberParam("x"), numberParam("y")],
        doc: "As a scene's root: sent when the screen is pressed, with the position in game pixels.",
      },
    ],
  },
  Camera2D: {
    extends: "Node2D",
    doc: "Sets what the game screen shows: its position is the middle of the view. Its limits are the world's edges.",
    keywords: ["camera", "view", "follow", "scroll", "viewport", "zoom"],
    props: [
      {
        name: "current",
        kind: "boolean",
        default: true,
        doc: "Whether the screen uses this camera. The first current one wins.",
      },
      {
        name: "zoom",
        kind: "number",
        default: 1,
        min: 0.1,
        step: 0.1,
        doc: "How close it looks: 2 shows things twice as big, 0.5 shows twice as much.",
      },
      {
        name: "offsetX",
        kind: "number",
        default: 0,
        doc: "Moves the view across from the camera, in game pixels, past its limits too.",
      },
      {
        name: "offsetY",
        kind: "number",
        default: 0,
        doc: "Moves the view down from the camera, in game pixels, past its limits too.",
      },
      {
        name: "smoothing",
        kind: "number",
        default: "",
        optional: true,
        min: 0,
        placeholder: "off",
        doc: "How quickly the view catches up to the camera, where 5 is gentle and 20 is quick.",
      },
      {
        name: "limitLeft",
        section: "Limits",
        kind: "number",
        default: "",
        optional: true,
        placeholder: "off",
        doc: "The world's left edge, in game pixels: the view doesn't go past it.",
      },
      {
        name: "limitTop",
        section: "Limits",
        kind: "number",
        default: "",
        optional: true,
        placeholder: "off",
        doc: "The world's top edge, in game pixels.",
      },
      {
        name: "limitRight",
        section: "Limits",
        kind: "number",
        default: "",
        optional: true,
        placeholder: "off",
        doc: "The world's right edge, in game pixels.",
      },
      {
        name: "limitBottom",
        section: "Limits",
        kind: "number",
        default: "",
        optional: true,
        placeholder: "off",
        doc: "The world's bottom edge, in game pixels.",
      },
    ],
    methods: [
      {
        name: "shake",
        params: [numberParam("strength"), numberParam("seconds")],
        doc: "Shake the view for some seconds, by up to strength pixels. It stays still with Reduce Motion on.",
      },
    ],
  },
  Subscenes: {
    extends: "Node2D",
    canHaveChildren: false,
    doc: "Shows one of its scene's subscenes at a time. Each is placed fresh when it starts.",
    keywords: ["level", "levels", "stage", "world", "room", "state", "subscene", "level select"],
    props: [
      {
        name: "start",
        kind: "number",
        default: 1,
        min: 1,
        step: 1,
        doc: "The subscene it starts on, counting from 1. The editor shows it too.",
      },
      {
        name: "spawnX",
        kind: "number",
        default: 0,
        doc: "Across from where the Subscenes node sits to its subscene's Spawn node, plus its x. Scripts read it as spawn.x.",
      },
      {
        name: "spawnY",
        kind: "number",
        default: 0,
        doc: "Down from where the Subscenes node sits to its subscene's Spawn node, plus its y. Scripts read it as spawn.y.",
      },
      transitionProp("How one subscene turns into the next."),
      ...transitionOptionProps(),
    ],
  },
  Sprite: {
    extends: "Node2D",
    doc: "A picture in a game, placed by its anchor.",
    keywords: ["sprite2d", "character", "player", "costume", "picture"],
    props: [
      {
        name: "image",
        kind: "text",
        default: "",
        image: true,
        doc: "Its picture: an uploaded image, or where one is on the web.",
      },
      { name: "size", kind: "number", default: 48, min: 0, doc: "How big it is, in game pixels." },
      {
        name: "animation",
        section: "Animation",
        kind: "text",
        default: "",
        doc: "The Animation inside it to play, by name. Empty shows its image.",
      },
      {
        name: "step",
        section: "Animation",
        kind: "number",
        default: 0,
        min: 0,
        step: 1,
        doc: "Which frame of its animation shows, from 0.",
      },
      {
        name: "flipX",
        kind: "boolean",
        default: false,
        doc: "Show it mirrored left to right.",
      },
      {
        name: "smoothing",
        kind: "boolean",
        default: true,
        doc: "Smooth its pictures when they're scaled up. Off keeps their pixels sharp.",
      },
      anchor2D,
    ],
    signals: [
      { name: "pressed", params: [], doc: "Sent when the sprite is pressed." },
      {
        name: "animationFinished",
        params: [],
        doc: "Sent when an animation that doesn't loop shows its last frame.",
      },
      {
        name: "animationEvent",
        params: [
          { name: "event", type: types.text },
          { name: "animation", type: types.text },
        ],
        doc: "Sent when its animation plays past one of its events, with the event's name and the animation's.",
      },
    ],
  },
  Text2D: {
    extends: "Node2D",
    doc: "Text in a game, like a score.",
    keywords: ["label2d", "score", "hud"],
    props: [
      {
        name: "text",
        kind: "text",
        default: "Text",
        doc: "The text to show.",
        multiline: true,
      },
      {
        name: "font",
        section: "Font",
        kind: "text",
        default: "",
        font: true,
        doc: "Its font: one added to the project. Empty uses the project's font.",
      },
      {
        name: "size",
        section: "Font",
        kind: "number",
        default: 24,
        min: 0,
        doc: "Its font size, in game pixels.",
      },
      { name: "color", section: "Font", kind: "color", default: "#ffffff", doc: "The text color." },
      {
        name: "fontWeight",
        section: "Font",
        kind: "choice",
        default: "semibold",
        options: ["normal", "medium", "semibold", "bold"],
        doc: "How thick the letters are.",
      },
      {
        name: "lineHeight",
        section: "Font",
        kind: "number",
        default: "auto",
        keywords: ["auto"],
        min: 0,
        step: 0.1,
        doc: "How far apart its lines are, times the font size. auto: the font's own spacing.",
      },
      {
        name: "letterSpacing",
        section: "Font",
        kind: "number",
        default: 0,
        step: 0.5,
        doc: "Space added between letters, in game pixels. Below 0 pulls them together.",
      },
      {
        name: "outlineWidth",
        section: "Outline & shadow",
        kind: "number",
        default: 0,
        min: 0,
        doc: "How thick the line around its letters is, in game pixels.",
      },
      {
        name: "outlineColor",
        section: "Outline & shadow",
        kind: "color",
        default: "#000000",
        doc: "The color of the line around its letters.",
      },
      {
        name: "shadowX",
        section: "Outline & shadow",
        kind: "number",
        default: 0,
        doc: "How far right its shadow falls, in game pixels.",
      },
      {
        name: "shadowY",
        section: "Outline & shadow",
        kind: "number",
        default: 0,
        doc: "How far down its shadow falls, in game pixels. With both at 0, there's no shadow.",
      },
      {
        name: "shadowColor",
        section: "Outline & shadow",
        kind: "color",
        default: "#000000",
        doc: "The color of its shadow.",
      },
      { ...horizontalAlign, doc: "Which side its lines line up on, when there's more than one." },
      {
        name: "wrap",
        section: "Wrapping",
        kind: "boolean",
        default: false,
        doc: "Break long lines at maxWidth. Off: lines only break where the text has a new line.",
      },
      {
        name: "maxWidth",
        section: "Wrapping",
        kind: "number",
        default: 200,
        min: 1,
        doc: "How wide it gets before a line breaks, in game pixels, when wrap is on.",
      },
      { ...reserve, section: "Wrapping" },
      anchor2D,
    ],
    signals: [{ name: "pressed", params: [], doc: "Sent when the text is pressed." }],
  },
  Shape2D: {
    extends: "Node2D",
    doc: "A filled rectangle or circle, placed by its anchor.",
    keywords: ["rectangle", "circle", "colorrect", "box", "wall"],
    props: [
      {
        name: "shape",
        kind: "choice",
        default: "rectangle",
        options: ["rectangle", "circle"],
        doc: "Which shape.",
      },
      { name: "width", kind: "number", default: 32, min: 0, doc: "Its width, in game pixels." },
      { name: "height", kind: "number", default: 32, min: 0, doc: "Its height, in game pixels." },
      {
        name: "borderRadius",
        kind: "number",
        default: 0,
        min: 0,
        doc: "How round a rectangle's corners are, in game pixels.",
        shownWhen: { shape: ["rectangle"] },
      },
      { name: "color", kind: "color", default: "#38bdf8", doc: "The fill color." },
      {
        name: "image",
        kind: "text",
        default: "",
        image: true,
        doc: "A picture repeated across it, scaled to its height.",
      },
      {
        name: "smoothing",
        kind: "boolean",
        default: true,
        doc: "Smooth its pictures when they're scaled up. Off keeps their pixels sharp.",
      },
      anchor2D,
    ],
    signals: [{ name: "pressed", params: [], doc: "Sent when the shape is pressed." }],
  },
  Mask2D: {
    extends: "Node2D",
    doc: "Shows the nodes inside it only where its shape is.",
    keywords: ["clip", "crop", "hide", "window", "spotlight", "health bar", "reveal"],
    props: [
      {
        name: "shape",
        kind: "choice",
        default: "rectangle",
        options: ["rectangle", "circle"],
        doc: "Which shape.",
      },
      { name: "width", kind: "number", default: 96, min: 0, doc: "Its width, in game pixels." },
      { name: "height", kind: "number", default: 96, min: 0, doc: "Its height, in game pixels." },
      {
        name: "borderRadius",
        kind: "number",
        default: 0,
        min: 0,
        doc: "How round a rectangle's corners are, in game pixels.",
        shownWhen: { shape: ["rectangle"] },
      },
      anchor2D,
    ],
  },
} satisfies Record<string, NodeClass>;

export type NodeClassName = keyof typeof NODE_CLASSES;

export type StyleGroup = Omit<ModifierSpec, "methods" | "signals">;

export interface ModifierSpec {
  doc: string;
  /** The classes it can be added to (and every class under them). */
  on: NodeClassName | NodeClassName[];
  except?: NodeClassName[];
  props: PropSpec[];
  methods?: MethodSpec[];
  signals?: SignalSpec[];
  keywords?: string[];
}

const side = (name: "left" | "top" | "right" | "bottom"): PropSpec => ({
  name,
  kind: "length",
  default: "auto",
  keywords: ["auto"],
  doc: `How far it sits from the ${name} edge, when position isn't static. A number is pixels; 50% is half the layout.`,
});

const length = (name: string, fallback: string, keywords: string[], doc: string): PropSpec => ({
  name,
  kind: "length",
  default: fallback,
  keywords,
  doc,
});

// The nodes that draw text, so their text style is theirs.
const TEXT_NODES: NodeClassName[] = [
  "Label",
  "Paragraph",
  "Heading",
  "Link",
  "Clickable",
  "TextField",
  "Picker",
  "NumberInput",
  "List",
  "Field",
];

/** How a control looks and sits, set by its own props or by styles (ADR 0051), in Inspector order. */
export const STYLE_GROUPS = {
  Position: {
    on: "Control",
    doc: "Where it's placed, how it lines up in its layout, and what's drawn on top.",
    keywords: [
      "absolute",
      "relative",
      "sticky",
      "place",
      "layer",
      "z-index",
      "anchor",
      "align",
      "preset",
    ],
    props: [
      {
        name: "position",
        kind: "choice",
        default: "static",
        options: ["static", "relative", "absolute", "sticky"],
        doc: "static: in the flow of the page. relative: nudged by left and top. absolute: placed by its sides inside the nearest layout. sticky: stays at top while scrolling.",
      },
      {
        name: "anchor",
        kind: "choice",
        default: "center",
        options: ["none", ...ANCHORS, "fill"],
        doc: "When absolute: the point of its layout it's pinned to, which its sides are measured from. fill: every edge. none: only its sides.",
      },
      { ...side("left"), section: "Offsets" },
      { ...side("top"), section: "Offsets" },
      { ...side("right"), section: "Offsets" },
      { ...side("bottom"), section: "Offsets" },
      {
        name: "alignSelf",
        kind: "choice",
        default: "auto",
        options: ["auto", "start", "center", "end", "stretch"],
        doc: "Where it lines up across its Container, or in its Grid cell. auto follows the layout.",
      },
      {
        name: "zIndex",
        kind: "number",
        default: "auto",
        keywords: ["auto"],
        step: 1,
        doc: "Higher numbers are drawn on top. auto stacks in page order.",
      },
    ],
  },
  Size: {
    on: "Control",
    except: ["Canvas"],
    doc: "Sets how wide and tall it is, and the most and least it can be.",
    keywords: ["width", "height", "min", "max", "dimensions"],
    props: [
      length(
        "width",
        "auto",
        ["auto", "fit-content", "100%"],
        "How wide it is. auto fits its content or fills its layout; a number is pixels; 50% is half the layout.",
      ),
      length(
        "height",
        "auto",
        ["auto", "fit-content", "100%"],
        "How tall it is. auto fits its content; a number is pixels.",
      ),
      { ...length("minWidth", "auto", ["auto"], "The narrowest it gets."), section: "Limits" },
      { ...length("minHeight", "auto", ["auto"], "The shortest it gets."), section: "Limits" },
      {
        ...length("maxHeight", "none", ["none"], "The tallest it gets. none means no limit."),
        section: "Limits",
      },
    ],
  },
  Transform: {
    on: "Control",
    doc: "Turns and scales it around its pivot, without moving what's around it.",
    keywords: ["rotate", "turn", "angle", "scale", "zoom", "flip", "origin", "pivot"],
    props: [
      { name: "rotation", kind: "number", default: 0, doc: "Turned clockwise, in degrees." },
      {
        name: "scaleX",
        kind: "number",
        default: 1,
        step: 0.1,
        doc: "How wide it's drawn: 1 is its normal size, and below 0 flips it.",
      },
      {
        name: "scaleY",
        kind: "number",
        default: 1,
        step: 0.1,
        doc: "How tall it's drawn: 1 is its normal size, and below 0 flips it.",
      },
      {
        name: "pivot",
        kind: "choice",
        default: "center",
        options: [...ANCHORS],
        doc: "The point of it that stays still while it turns and scales.",
      },
    ],
  },
  Box: {
    on: "Control",
    except: ["Canvas"],
    doc: "Its padding, margin, background, border, corners, and shadow.",
    keywords: [
      "padding",
      "margin",
      "space",
      "background",
      "fill",
      "bg",
      "border",
      "outline",
      "radius",
      "rounded",
      "corner",
      "shadow",
      "elevation",
      "card",
    ],
    props: [
      {
        name: "paddingX",
        section: "Spacing",
        kind: "number",
        default: "",
        optional: true,
        min: 0,
        doc: "Space inside it on the left and right of its content, in pixels. Empty is the node's usual padding.",
      },
      {
        name: "paddingY",
        section: "Spacing",
        kind: "number",
        default: "",
        optional: true,
        min: 0,
        doc: "Space inside it above and below its content, in pixels. Empty is the node's usual padding.",
      },
      {
        name: "marginX",
        section: "Spacing",
        kind: "number",
        default: "",
        optional: true,
        doc: "Space outside it on the left and right, in pixels. Empty is the node's usual spacing.",
      },
      {
        name: "marginY",
        section: "Spacing",
        kind: "number",
        default: "",
        optional: true,
        doc: "Space outside it above and below, in pixels. Empty is the node's usual spacing.",
      },
      {
        name: "background",
        kind: "color",
        default: "",
        doc: "The color behind it. Empty is see-through.",
      },
      {
        name: "borderWidth",
        section: "Border",
        kind: "number",
        default: "",
        optional: true,
        min: 0,
        doc: "How thick its border is, in pixels. 0 means no border; empty is the node's usual border.",
      },
      {
        name: "borderColor",
        section: "Border",
        kind: "color",
        default: "#d4d4d8",
        doc: "The border's color.",
      },
      {
        name: "borderRadius",
        section: "Border",
        kind: "number",
        default: "",
        optional: true,
        min: 0,
        doc: "How round its corners are, in pixels: 0 is square. Empty is the node's usual rounding.",
      },
      {
        name: "shadow",
        kind: "choice",
        default: "none",
        options: ["none", "small", "medium", "large"],
        doc: "How big the shadow is.",
      },
      {
        name: "fade",
        kind: "number",
        default: 0,
        min: 0,
        step: 0.05,
        doc: "How long changes to its opacity, colors, and shadow take, in seconds.",
      },
    ],
  },
  Text: {
    on: TEXT_NODES,
    doc: "The font, color, size, weight, and spacing of its text.",
    keywords: [
      "font",
      "color",
      "bold",
      "size",
      "typography",
      "line height",
      "leading",
      "typeface",
      "letter spacing",
      "tracking",
    ],
    props: [
      {
        name: "font",
        kind: "text",
        default: "",
        font: true,
        doc: "The text's font: one added to the project. Empty uses the project's font.",
      },
      {
        name: "color",
        kind: "color",
        default: "",
        doc: "The text color. Empty uses the color around it.",
      },
      {
        name: "fontSize",
        kind: "number",
        default: "",
        optional: true,
        placeholder: "auto",
        min: 0,
        doc: "The text size, in pixels. Empty uses the size around it.",
      },
      {
        name: "fontWeight",
        kind: "choice",
        default: "normal",
        options: ["normal", "medium", "semibold", "bold"],
        doc: "How thick the letters are.",
      },
      {
        name: "lineHeight",
        kind: "number",
        default: "auto",
        keywords: ["auto"],
        min: 0,
        step: 0.1,
        doc: "How far apart its lines are, times the text size. auto: like the text around it.",
      },
      {
        name: "letterSpacing",
        kind: "number",
        default: 0,
        step: 0.5,
        doc: "Space added between letters, in pixels. Below 0 pulls them together.",
      },
    ],
  },
  Cursor: {
    on: "Control",
    doc: "What the pointer looks like over it, and whether its text can be selected.",
    keywords: ["pointer", "mouse", "hand", "select", "caret"],
    props: [
      {
        name: "cursor",
        kind: "choice",
        default: "default",
        options: [
          "default",
          "pointer",
          "text",
          "move",
          "grab",
          "crosshair",
          "help",
          "not-allowed",
          "none",
        ],
        doc: "The pointer's look while it's over this node.",
      },
      {
        name: "selectable",
        kind: "boolean",
        default: false,
        doc: "Whether people can select its text while playing.",
      },
    ],
  },
} satisfies Record<string, StyleGroup>;

export type StyleGroupName = keyof typeof STYLE_GROUPS;

/**
 * Parts added to a node, like Unity's components: a node only has the props it needs.
 * Their props live under the modifier (`collider.width`), so two can share a name (ADR 0012).
 */
export const MODIFIERS = {
  Tooltip: {
    on: "Control",
    doc: "Text shown when the pointer rests on it.",
    keywords: ["hint", "title", "hover"],
    props: [{ name: "text", kind: "text", default: "", doc: "The text to show." }],
  },
  Collider: {
    on: "Node2D",
    except: ["Group2D"],
    doc: "The shape that takes presses and touches other nodes with a Collider.",
    keywords: [
      "hitbox",
      "hit box",
      "collision",
      "collision shape",
      "hit area",
      "bounds",
      "click area",
      "polygon",
      "circle",
      "box",
    ],
    props: [
      {
        name: "shape",
        kind: "choice",
        default: "box",
        options: ["box", "circle", "polygon"],
        doc: "Its shape. box: a rectangle. circle: fits its width and height. polygon: its points.",
      },
      {
        name: "width",
        section: "Bounds",
        kind: "number",
        default: "auto",
        keywords: ["auto"],
        min: 0,
        doc: "How wide the box or circle is, in game pixels. auto is as wide as the node.",
      },
      {
        name: "height",
        section: "Bounds",
        kind: "number",
        default: "auto",
        keywords: ["auto"],
        min: 0,
        doc: "How tall the box or circle is, in game pixels. auto is as tall as the node.",
      },
      {
        name: "x",
        section: "Bounds",
        kind: "number",
        default: 0,
        doc: "How far across its middle is moved from the node's middle, in game pixels.",
      },
      {
        name: "y",
        section: "Bounds",
        kind: "number",
        default: 0,
        doc: "How far down its middle is moved from the node's middle, in game pixels.",
      },
      {
        name: "points",
        kind: "list",
        default: [],
        doc: "A polygon's corners as `x,y` from its middle, in order around it. Fewer than 3 uses the box.",
      },
      {
        name: "solid",
        kind: "boolean",
        default: false,
        doc: "Physics bodies can't move into it.",
      },
      {
        name: "layer",
        section: "Layers",
        kind: "text",
        default: "",
        collisionLayer: true,
        doc: "The collision layer it's on. Empty is Default.",
      },
      {
        name: "hits",
        section: "Layers",
        kind: "list",
        default: [],
        doc: "The collision layers it can touch. Empty is every layer. Both colliders need to hit each other's layer.",
      },
    ],
    signals: [
      {
        name: "touched",
        params: [{ name: "other", type: types.text }],
        doc: "Sent when its collider starts to overlap another. `other` is that node's name.",
      },
      {
        name: "bumped",
        params: [{ name: "other", type: types.text }],
        doc: "Sent to both nodes when one with Physics runs into a solid collider. `other` is the other node's name.",
      },
    ],
  },
  Validator: {
    on: "Field",
    doc: "Checks the box in its Field, and shows the first problem under it. An empty check is off.",
    keywords: ["validation", "check", "rule", "required", "pattern", "email", "length", "error"],
    props: [
      {
        name: "minLength",
        section: "Rules",
        kind: "number",
        default: "",
        optional: true,
        placeholder: "off",
        doc: "The fewest characters it takes.",
      },
      {
        name: "maxLength",
        section: "Rules",
        kind: "number",
        default: "",
        optional: true,
        placeholder: "off",
        doc: "The most characters it takes.",
      },
      {
        name: "min",
        section: "Rules",
        kind: "number",
        default: "",
        optional: true,
        placeholder: "off",
        doc: "The smallest number it takes.",
      },
      {
        name: "max",
        section: "Rules",
        kind: "number",
        default: "",
        optional: true,
        placeholder: "off",
        doc: "The largest number it takes.",
      },
      {
        name: "pattern",
        section: "Rules",
        kind: "text",
        default: "",
        doc: "A regular expression the whole value has to match.",
      },
      {
        name: "email",
        section: "Rules",
        kind: "boolean",
        default: false,
        doc: "It has to be an email address.",
      },
      {
        name: "custom",
        section: "Rules",
        kind: "boolean",
        default: false,
        doc: "Send validating, so a script can check it and set valid.",
      },
      {
        name: "message",
        section: "Checking",
        kind: "text",
        default: "",
        doc: "What to show when a check fails. Empty uses a standard message.",
      },
      {
        name: "checkOn",
        section: "Checking",
        kind: "choice",
        default: "change",
        options: ["change", "blur", "submit"],
        doc: "When it checks, besides on submit. change: every edit. blur: when the box loses focus.",
      },
      {
        name: "afterFirstSubmit",
        section: "Checking",
        kind: "boolean",
        default: true,
        doc: "Only check on edits or focus changes once someone has tried to submit.",
      },
      {
        name: "valid",
        kind: "boolean",
        default: true,
        doc: "For custom: whether the value passes. Set it while handling validating.",
      },
      {
        name: "checking",
        kind: "boolean",
        default: false,
        doc: "For custom: true while a script is handling validating. Its Form waits for it.",
      },
    ],
    signals: [
      {
        name: "validating",
        params: [{ name: "value", type: types.text }],
        doc: "For custom: sent with the box's value whenever it checks.",
      },
    ],
  },
  Physics: {
    on: "Node2D",
    doc: "Moves it every frame by its velocity and gravity, and keeps it on the screen.",
    keywords: ["velocity", "gravity", "speed", "fall", "bounce", "rigidbody", "motion"],
    props: [
      {
        name: "velocity.x",
        kind: "number",
        default: 0,
        doc: "How fast it moves across, in game pixels per second.",
      },
      {
        name: "velocity.y",
        kind: "number",
        default: 0,
        doc: "How fast it moves down, in game pixels per second.",
      },
      {
        name: "gravity",
        kind: "number",
        default: 0,
        doc: "How much faster it falls every second. 0 floats; try 600.",
      },
      {
        name: "edges",
        section: "Edges",
        kind: "choice",
        default: "none",
        options: ["bounce", "stop", "wrap", "none"],
        doc: "What happens at the screen's edge. bounce: turn around. stop: stay there. wrap: come in from the other side. none: keep going.",
      },
      {
        name: "bounciness",
        section: "Edges",
        kind: "number",
        default: 1,
        min: 0,
        step: 0.05,
        doc: "How much speed it keeps when it bounces: 1 keeps all of it, 0.5 half.",
      },
      {
        name: "onGround",
        kind: "boolean",
        default: false,
        doc: "Whether it's standing on something solid or the bottom edge. Physics sets it every frame.",
      },
    ],
    signals: [
      {
        name: "hitEdge",
        params: [{ name: "edge", type: types.text }],
        doc: "Sent when it reaches an edge of the screen: left, top, right or bottom.",
      },
    ],
  },
  Audio: {
    on: "Node",
    doc: "The sounds it can play by name. They stop when its node leaves the scene, except that one with `sceneOnly` off plays on when the scene changes.",
    keywords: [
      "sound",
      "sounds",
      "sfx",
      "effects",
      "play sound",
      "jump sound",
      "clip",
      "music",
      "audio",
      "song",
      "loop",
      "ambience",
      "background music",
      "speaker",
      "mixer",
      "volume",
      "AudioPlayer",
      "AudioStreamPlayer",
    ],
    props: [
      {
        name: "sounds",
        kind: "sounds",
        default: [],
        doc: "Its sounds, each with a name, an intro, a volume, a speed, a bus, and whether it loops, autoplays, stops with its scene, or overlaps.",
      },
    ],
    signals: [
      {
        name: "started",
        params: [{ name: "sound", type: types.text }],
        doc: "Sent when one of its sounds is first heard, with the sound's name.",
      },
      {
        name: "finished",
        params: [{ name: "sound", type: types.text }],
        doc: "Sent when one of its sounds reaches the end without looping, with the sound's name.",
      },
    ],
  },
  Draggable: {
    on: "Node2D",
    except: ["Group2D"],
    doc: "Lets the player drag it. Physics leaves it alone while it's held.",
    keywords: ["drag", "drop", "drag and drop", "mouse", "touch", "pick up", "move"],
    props: [
      {
        name: "enabled",
        kind: "boolean",
        default: true,
        doc: "Whether it can be dragged.",
      },
      {
        name: "axis",
        kind: "choice",
        default: "both",
        options: ["both", "x", "y"],
        doc: "Which way it can be dragged: both, only left and right (x), or only up and down (y).",
      },
    ],
    signals: [
      { name: "dragStarted", params: [], doc: "Sent when the player picks it up." },
      {
        name: "dropped",
        params: [
          { name: "x", type: types.number },
          { name: "y", type: types.number },
        ],
        doc: "Sent when the player lets go. `x` and `y` are where it is now.",
      },
    ],
  },
} satisfies Record<string, ModifierSpec>;

export type ModifierName = keyof typeof MODIFIERS;

export const modifierSpec = (name: ModifierName): ModifierSpec => MODIFIERS[name];

export function isModifierName(name: string): name is ModifierName {
  return name in MODIFIERS;
}

/** Where scripts reach a modifier's props: Collider's are under `collider`. */
export const modifierField = (name: string) => name[0]!.toLowerCase() + name.slice(1);

const MODIFIER_FIELDS: ReadonlyMap<string, ModifierName> = new Map(
  (Object.keys(MODIFIERS) as ModifierName[]).map((name) => [modifierField(name), name]),
);

/** The modifier a prop path is under: `collider.width` is Collider's. */
export function modifierOfPath(path: string): ModifierName | undefined {
  const dot = path.indexOf(".");
  return dot > 0 ? MODIFIER_FIELDS.get(path.slice(0, dot)) : undefined;
}

/** A modifier prop's full name on the node: Draggable's `enabled` is `draggable.enabled`. */
export const modifierPropName = (modifier: ModifierName, prop: string) =>
  `${modifierField(modifier)}.${prop}`;

/** A prop's name in its row: a modifier's props show without the modifier (`width`). */
export const propLabel = (name: string) =>
  modifierOfPath(name) ? name.slice(name.indexOf(".") + 1) : name;

/** One modifier's values by their own names: `collider.width` is `width`. */
export function modifierValues(
  props: Record<string, PropValue>,
  name: ModifierName,
): Record<string, PropValue> {
  const prefix = `${modifierField(name)}.`;
  return Object.fromEntries(
    Object.entries(props)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => [key.slice(prefix.length), value]),
  );
}

/** The modifiers a node of `type` can take, in catalog order. */
export function modifiersFor(type: NodeClassName): ModifierName[] {
  return (Object.keys(MODIFIERS) as ModifierName[]).filter((name) => {
    const spec = modifierSpec(name);
    return [spec.on].flat().some((on) => isA(type, on)) && !spec.except?.some((e) => isA(type, e));
  });
}

/** The modifiers every node of `type` has, which can't be removed. */
const builtIns = new Map<NodeClassName, readonly ModifierName[]>();

export function builtInModifiers(type: NodeClassName): readonly ModifierName[] {
  let found = builtIns.get(type);
  if (!found) {
    found = [
      ...new Set(classChain(type).flatMap((c) => (nodeClass(c).modifiers ?? []) as ModifierName[])),
    ];
    builtIns.set(type, found);
  }
  return found;
}

/** A modifier's props under their full names, with this class's defaults. */
export function modifierProps(type: NodeClassName, name: ModifierName): PropSpec[] {
  const chain = classChain(type).map(nodeClass);
  return modifierSpec(name).props.map((spec) => {
    const p = { ...spec, name: modifierPropName(name, spec.name) } as PropSpec;
    const own = chain.findLast((c) => c.defaults?.[p.name] !== undefined)?.defaults?.[p.name];
    return own === undefined ? p : ({ ...p, default: own } as PropSpec);
  });
}

/** Its built-in modifiers, then the ones added to it. */
export const modifiersOf = (node: Pick<SceneNode, "type" | "modifiers">): ModifierName[] => {
  const builtIn = builtInModifiers(node.type);
  return [
    ...builtIn,
    ...(node.modifiers ?? []).filter((c) => isModifierName(c) && !builtIn.includes(c)),
  ];
};

const instanceSpecs = new Map<string, NodeTypeSpec>();

/** Its class's props, signals and methods, plus those of its modifiers. */
export function specOf(
  node: Pick<SceneNode, "type"> & Partial<Pick<SceneNode, "modifiers">>,
): NodeTypeSpec {
  const own = modifiersOf(node);
  if (!own.length) return nodeSpec(node.type);
  const key = `${node.type}:${own.join(",")}`;
  let spec = instanceSpecs.get(key);
  if (!spec) {
    const base = nodeSpec(node.type);
    spec = {
      ...base,
      props: [...base.props, ...own.flatMap((c) => modifierProps(node.type, c))],
      methods: [...base.methods, ...own.flatMap((c) => modifierSpec(c).methods ?? [])],
      signals: [...base.signals, ...own.flatMap((c) => modifierSpec(c).signals ?? [])],
    };
    instanceSpecs.set(key, spec);
  }
  return spec;
}

/** The style groups a node of `type` takes, in Inspector order. */
export function styleGroupsFor(type: NodeClassName): StyleGroupName[] {
  return (Object.keys(STYLE_GROUPS) as StyleGroupName[]).filter((name) => {
    const group: StyleGroup = STYLE_GROUPS[name];
    return (
      [group.on].flat().some((on) => isA(type, on)) && !group.except?.some((e) => isA(type, e))
    );
  });
}

// A class's own prop of the same name wins (a Canvas's width is game pixels).
const styleGroupProps = (type: NodeClassName): PropSpec[] =>
  styleGroupsFor(type).flatMap((name) => (STYLE_GROUPS[name] as StyleGroup).props);

export const STYLE_PROPS: ReadonlyMap<string, StyleGroupName> = new Map(
  (Object.keys(STYLE_GROUPS) as StyleGroupName[]).flatMap((group) =>
    (STYLE_GROUPS[group] as StyleGroup).props.map((p) => [p.name, group] as const),
  ),
);

/** Whether a node of `type` takes this prop from a style group rather than its class. */
export function isStyleProp(type: NodeClassName, name: string): boolean {
  if (!STYLE_PROPS.has(name)) return false;
  if (classChain(type).some((c) => nodeClass(c).props?.some((p) => p.name === name))) return false;
  return styleGroupsFor(type).includes(STYLE_PROPS.get(name)!);
}

export const styleFilesOf = (project: Pick<Project, "styles">): StyleFile[] => project.styles ?? [];

export const findStyle = (project: Pick<Project, "styles">, id: string) =>
  styleFilesOf(project).find((s) => s.id === id);

/** The styles on a node, weakest first: those for its type, then those attached to it, in order. */
export function stylesOn(
  project: Pick<Project, "styles">,
  node: Pick<SceneNode, "type" | "styles">,
) {
  const all = styleFilesOf(project);
  if (!all.length) return [];
  const byType = all.filter((s) => s.types?.some((t) => isA(node.type, t)));
  const attached = (node.styles ?? []).flatMap((id) => all.find((s) => s.id === id) ?? []);
  return [...byType.filter((s) => !attached.includes(s)), ...attached];
}

/** What its styles set, for the props its type takes; its own props go over these. */
export function styledProps(
  project: Pick<Project, "styles">,
  node: Pick<SceneNode, "type" | "styles">,
): Record<string, PropValue> {
  const out: Record<string, PropValue> = {};
  for (const style of stylesOn(project, node))
    for (const [name, value] of Object.entries(style.props))
      if (isStyleProp(node.type, name)) out[name] = value;
  return out;
}

/** The style that sets a prop on this node, if one does: the last one wins. */
export function styleSetting(
  project: Pick<Project, "styles">,
  node: Pick<SceneNode, "type" | "styles">,
  prop: string,
): StyleFile | undefined {
  return stylesOn(project, node).findLast((s) => prop in s.props);
}

/** The node with its styles' values under its own props. */
export function withStyles(project: Pick<Project, "styles">, node: SceneNode): SceneNode {
  const styled = styledProps(project, node);
  if (!Object.keys(styled).length) return node;
  return { ...node, props: { ...styled, ...node.props } };
}

export const STYLE = "style:";
export const isStyleId = (id: string) => id.startsWith(STYLE);

/** Which modifier a prop of this node comes from, if any. */
export function modifierOfProp(node: SceneNode, prop: string): ModifierName | undefined {
  const name = modifierOfPath(prop);
  return name && modifiersOf(node).includes(name) ? name : undefined;
}

/** A number prop set to one of its keywords (zIndex auto) reads as 0 in scripts. */
export function scriptValue(spec: PropSpec | undefined, value: PropValue | undefined) {
  if (spec?.kind === "number" && typeof value === "string") return 0;
  return value;
}

export type NodeType = Exclude<
  NodeClassName,
  {
    [K in NodeClassName]: (typeof NODE_CLASSES)[K] extends { abstract: true } ? K : never;
  }[NodeClassName]
>;

export function nodeClass(name: NodeClassName): NodeClass & { extends?: NodeClassName } {
  return NODE_CLASSES[name] as NodeClass & { extends?: NodeClassName };
}

// Classes never change, and scripts ask this many times a frame.
const chains = new Map<NodeClassName, readonly NodeClassName[]>();

export function classChain(name: NodeClassName): readonly NodeClassName[] {
  let chain = chains.get(name);
  if (!chain) {
    const built: NodeClassName[] = [];
    for (let at: NodeClassName | undefined = name; at; at = nodeClass(at).extends)
      built.unshift(at);
    chains.set(name, (chain = built));
  }
  return chain;
}

export function isA(type: NodeClassName, base: NodeClassName): boolean {
  return classChain(type).includes(base);
}

const specs = new Map<NodeClassName, NodeTypeSpec>();

export function nodeSpec(type: NodeClassName): NodeTypeSpec {
  let spec = specs.get(type);
  if (!spec) {
    const chain = classChain(type).map(nodeClass);
    spec = {
      doc: nodeClass(type).doc,
      // A plain Node holds children, but Timers and other nodes built on it don't.
      canHaveChildren:
        type === "Node" ||
        !!chain.findLast((c) => c.canHaveChildren !== undefined)?.canHaveChildren,
      props: [...chain.flatMap((c) => c.props ?? []), ...styleGroupProps(type)]
        .filter((p, i, all) => !all.slice(i + 1).some((q) => q.name === p.name))
        .map((p) => {
          const own = chain.findLast((c) => c.defaults?.[p.name] !== undefined)?.defaults?.[p.name];
          return own === undefined ? p : ({ ...p, default: own } as PropSpec);
        }),
      signals: chain.flatMap((c) => c.signals ?? []),
      methods: chain.flatMap((c) => c.methods ?? []),
    };
    specs.set(type, spec);
  }
  return spec;
}

export const NODE_TYPES = Object.fromEntries(
  (Object.keys(NODE_CLASSES) as NodeClassName[])
    .filter((name) => !nodeClass(name).abstract)
    .map((name) => [name, nodeSpec(name)]),
) as Record<NodeType, NodeTypeSpec>;

export function isNodeType(name: string): name is NodeType {
  return name in NODE_TYPES;
}

const STRETCH: PropSpec = {
  name: "stretch",
  kind: "choice",
  default: "keep",
  options: ["keep", "expand"],
  doc: "How it fills a screen of another shape. keep: scaled to fit, with bars around it. expand: it grows to fill the screen.",
};

/** What each scene sets for itself. */
const sceneTitle: PropSpec = {
  name: "title",
  kind: "text",
  default: "",
  doc: "The title shown in the browser tab while it's showing.",
};

/** What each scene sets for itself; the background's default follows what its root makes it. */
export type TransitionKind =
  | "none"
  | "fade"
  | "dip"
  | "morph"
  | "slide"
  | "cascade"
  | "wipe"
  | "iris"
  | "dots"
  | "blinds"
  | "zoom"
  | "door";

// Functions, not constants: node classes read these before the module's constants exist.
export function transitions(): { value: TransitionKind; label: string; doc: string }[] {
  return [
    { value: "none", label: "None", doc: "It changes at once." },
    { value: "fade", label: "Fade", doc: "The old one fades into the new one." },
    { value: "dip", label: "Dip", doc: "Fades to a color, then into the new one." },
    {
      value: "morph",
      label: "Morph",
      doc: "What has the same name in both glides to its new place and size while the rest fades.",
    },
    { value: "slide", label: "Slide", doc: "The new one pushes the old one off the screen." },
    {
      value: "cascade",
      label: "Cascade",
      doc: "Pieces slide out one after another, then the new ones slide in. What has the same name in both glides.",
    },
    {
      value: "wipe",
      label: "Wipe",
      doc: "A soft edge sweeps across the screen, uncovering the new one.",
    },
    {
      value: "iris",
      label: "Iris",
      doc: "Opens in a circle from the middle of the screen, or from where transitionOrigin says.",
    },
    {
      value: "dots",
      label: "Dots",
      doc: "Holes open in a grid of dots until the new one shows through.",
    },
    {
      value: "blinds",
      label: "Blinds",
      doc: "The old one splits into strips that fold away one after another.",
    },
    {
      value: "zoom",
      label: "Zoom",
      doc: "The old one rushes toward you, blurring as it fades.",
    },
    { value: "door", label: "Door", doc: "The old one opens in the middle like a pair of doors." },
  ];
}

function transitionProp(doc: string): PropSpec {
  return {
    name: "transition",
    kind: "choice",
    default: "none",
    options: transitions().map((t) => t.value),
    doc: `${doc} ${transitions()
      .filter((t) => t.value !== "none")
      .map((t) => `${t.value}: ${t.doc.charAt(0).toLowerCase()}${t.doc.slice(1)}`)
      .join(" ")}`,
  };
}

export type TransitionDirection = "left" | "right" | "up" | "down";
export type TransitionOrder = "top-down" | "bottom-up";
/** Where an iris opens: the middle, the player's last press, the middle of the node they pressed, or a point. */
export type TransitionOrigin = "center" | "press" | "node" | "point";

/** A transition and the options its kind uses, read from the props that keep them. */
export interface TransitionSpec {
  kind: Exclude<TransitionKind, "none">;
  seconds: number;
  /** "auto" is the kind's own curve. */
  ease: Ease | "auto";
  toward: TransitionDirection;
  stagger: number;
  order: TransitionOrder;
  /** What a dip fades through. */
  color: string;
  origin: TransitionOrigin;
  /** An iris's point, as fractions of the screen's width and height. */
  originX: number;
  originY: number;
  /** How big a zoom grows the old one, and how much it blurs it, in pixels. */
  zoom: number;
  blur: number;
  /** Advanced mode's nodes with a part; empty in automatic mode. */
  rules: TransitionRule[];
  /** Advanced mode: a Text node's lines each take the node's part, one after another. */
  textLines: boolean;
}

/** Which of a transition's options each kind uses. */
export function transitionUses(): Record<
  "direction" | "stagger" | "order" | "color" | "origin" | "zoom",
  TransitionKind[]
> {
  return {
    direction: ["slide", "cascade", "wipe", "blinds", "door"],
    stagger: ["cascade", "blinds"],
    order: ["cascade"],
    color: ["dip"],
    origin: ["iris"],
    zoom: ["zoom"],
  };
}

// Functions, not constants: node classes read these before the module's constants exist.
function transitionEases(): (Ease | "auto")[] {
  return ["auto", ...EASES.map((e) => e.value)];
}
function directions(): TransitionDirection[] {
  return ["left", "right", "up", "down"];
}
function orders(): TransitionOrder[] {
  return ["top-down", "bottom-up"];
}
export function origins(): TransitionOrigin[] {
  return ["center", "press", "node", "point"];
}

/** The props that keep a transition's options; the Inspector edits them all in the transition's row. */
export const TRANSITION_OPTIONS = new Set([
  "transitionTime",
  "transitionEase",
  "transitionDirection",
  "transitionStagger",
  "transitionOrder",
  "transitionColor",
  "transitionOrigin",
  "transitionOriginX",
  "transitionOriginY",
  "transitionZoom",
  "transitionBlur",
  "transitionMode",
  "transitionNodes",
  "transitionTextLines",
]);

function transitionOptionProps(): PropSpec[] {
  return [
    {
      name: "transitionTime",
      kind: "number",
      default: 0.5,
      min: 0,
      step: 0.1,
      doc: "How long the transition takes, in seconds.",
      hiddenWhen: { transition: "none" },
    },
    {
      name: "transitionEase",
      kind: "choice",
      default: "auto",
      options: transitionEases(),
      doc: "How the transition speeds up and slows down. auto: the transition's own curve.",
      hiddenWhen: { transition: "none" },
    },
    {
      name: "transitionDirection",
      kind: "choice",
      default: "left",
      options: directions(),
      doc: "Which way things move going to a later subscene or a scene. Going back, they move the other way.",
      shownWhen: { transition: transitionUses().direction },
    },
    {
      name: "transitionStagger",
      kind: "number",
      default: 0.06,
      min: 0,
      step: 0.01,
      doc: "Seconds between one piece of a cascade or strip of blinds and the next. Long cascades space them closer.",
      shownWhen: { transition: transitionUses().stagger },
    },
    {
      name: "transitionOrder",
      kind: "choice",
      default: "top-down",
      options: orders(),
      doc: "Which pieces of a cascade move first: the top ones or the bottom ones.",
      shownWhen: { transition: transitionUses().order },
    },
    {
      name: "transitionColor",
      kind: "color",
      default: "#000000",
      doc: "The color a dip fades through.",
      shownWhen: { transition: transitionUses().color },
    },
    {
      name: "transitionOrigin",
      kind: "choice",
      default: "center",
      options: origins(),
      doc: "Where an iris opens from. press: where the player last pressed. node: the node they last pressed. point: transitionOriginX and transitionOriginY.",
      shownWhen: { transition: transitionUses().origin },
    },
    {
      name: "transitionOriginX",
      kind: "number",
      default: 50,
      min: 0,
      max: 100,
      step: 1,
      doc: "How far across the screen an iris opens from, in percent: 0 is the left edge.",
      shownWhen: { transition: transitionUses().origin, transitionOrigin: ["point"] },
    },
    {
      name: "transitionOriginY",
      kind: "number",
      default: 50,
      min: 0,
      max: 100,
      step: 1,
      doc: "How far down the screen an iris opens from, in percent: 0 is the top edge.",
      shownWhen: { transition: transitionUses().origin, transitionOrigin: ["point"] },
    },
    {
      name: "transitionZoom",
      kind: "number",
      default: 1.35,
      min: 0.1,
      step: 0.05,
      doc: "How big a zoom grows the old one: 1 stays the same size, less than 1 shrinks it.",
      shownWhen: { transition: transitionUses().zoom },
    },
    {
      name: "transitionBlur",
      kind: "number",
      default: 6,
      min: 0,
      step: 1,
      doc: "How much a zoom blurs the old one by the end, in pixels.",
      shownWhen: { transition: transitionUses().zoom },
    },
    {
      name: "transitionMode",
      kind: "choice",
      default: "automatic",
      options: ["automatic", "advanced"],
      doc: "automatic: the transition moves every node. advanced: transitionNodes sets some of them.",
      hiddenWhen: { transition: "none" },
    },
    {
      name: "transitionNodes",
      kind: "list",
      default: [],
      doc: "In advanced mode, one line per node: what it does (morph, fade, slide left, scale, clip, cut, or stay), then delay, time, and ease. Like Heading: morph Logo, delay 0.1, time 0.4, ease easeOut.",
      shownWhen: { transitionMode: ["advanced"] },
    },
    {
      name: "transitionTextLines",
      kind: "boolean",
      default: false,
      doc: "In advanced mode, a Text node's lines move one after another.",
      shownWhen: { transitionMode: ["advanced"] },
    },
  ];
}

/** The transition these props describe, or null for none. */
export function transitionOf(p: Record<string, PropValue | undefined>): TransitionSpec | null {
  const kind = String(p.transition ?? "none") as TransitionKind;
  if (!transitions().some((t) => t.value === kind)) return null;
  const seconds = Number(p.transitionTime ?? 0.5);
  if (kind === "none" || !(seconds > 0)) return null;
  const pick = <T extends string>(value: unknown, options: readonly T[], fallback: T) =>
    options.includes(value as T) ? (value as T) : fallback;
  const stagger = Number(p.transitionStagger ?? 0.06);
  const number = (value: unknown, fallback: number, min = 0, max = Infinity) => {
    const n = Number(value ?? fallback);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  return {
    kind,
    seconds,
    ease: pick(p.transitionEase, transitionEases(), "auto"),
    toward: pick(p.transitionDirection, directions(), "left"),
    stagger: stagger >= 0 ? stagger : 0.06,
    order: pick(p.transitionOrder, orders(), "top-down"),
    color:
      typeof p.transitionColor === "string" && p.transitionColor ? p.transitionColor : "#000000",
    origin: pick(p.transitionOrigin, origins(), "center"),
    originX: number(p.transitionOriginX, 50, 0, 100) / 100,
    originY: number(p.transitionOriginY, 50, 0, 100) / 100,
    zoom: number(p.transitionZoom, 1.35, 0.1),
    blur: number(p.transitionBlur, 6),
    rules: p.transitionMode === "advanced" ? rulesOf(p.transitionNodes) : [],
    textLines: p.transitionMode === "advanced" && p.transitionTextLines === true,
  };
}

export const SCENE_SETTINGS: Record<SceneKind, PropSpec[]> = {
  ui: [
    sceneTitle,
    { name: "background", kind: "color", default: "#ffffff", doc: "The color behind the page." },
  ],
  "2d": [
    sceneTitle,
    { name: "background", kind: "color", default: "#1e293b", doc: "The color behind sprites." },
    transitionProp("How the scene comes in when a script changes to it."),
    ...transitionOptionProps(),
  ],
};

/** Whether `node` draws on the 2D screen: a 2D node, or a plain node holding one. */
export function drawsOnScreen(node: SceneNode | null | undefined): boolean {
  if (!node) return false;
  if (isA(node.type, "Node2D")) return true;
  return !isA(node.type, "Control") && node.children.some(drawsOnScreen);
}

export interface CameraView {
  id: string;
  /** The spot at the middle of the screen, in the scene's game pixels. */
  x: number;
  y: number;
  zoom: number;
  /** Added to the spot last, after the limits and smoothing. */
  offset: { x: number; y: number };
  /** Clockwise, in degrees; the world turns the other way. */
  rotation: number;
  /** How quickly the view catches up to the camera, or 0 to stay on it. */
  smoothing: number;
  /** The world's edges, where they're set. */
  limits: { left?: number; top?: number; right?: number; bottom?: number };
}

const limitOf = (value: PropValue | undefined) =>
  value === "" || value === undefined || Number.isNaN(Number(value)) ? undefined : Number(value);

// Keeps the view inside the limits; a world smaller than the view centers on it.
function clampView(at: number, half: number, lo?: number, hi?: number) {
  if (lo !== undefined && hi !== undefined && hi - lo < half * 2) return (lo + hi) / 2;
  if (lo !== undefined && at - half < lo) at = lo + half;
  if (hi !== undefined && at + half > hi) at = hi - half;
  return at;
}

/**
 * Where the first current Camera2D looks, adding up its 2D parents' positions (their rotation
 * and scale aren't counted). A camera inside a Canvas belongs to that Canvas, not the screen.
 */
export function cameraView(
  root: SceneNode | null,
  propsOf: (node: SceneNode) => Record<string, PropValue>,
  screen?: { w: number; h: number },
): CameraView | null {
  const visit = (node: SceneNode, x: number, y: number): CameraView | null => {
    if (node.type === "Canvas") return null;
    const is2d = isA(node.type, "Node2D");
    if (!is2d && node.type !== "Node") return null;
    const p = propsOf(node);
    if (p.enabled === false) return null;
    const at = is2d ? { x: x + (Number(p.x) || 0), y: y + (Number(p.y) || 0) } : { x, y };
    if (node.type === "Camera2D" && p.current !== false) {
      const zoom = Math.max(0.1, Number(p.zoom) || 1);
      const smoothing = Math.max(0, Number(p.smoothing) || 0);
      const limits = {
        left: limitOf(p.limitLeft),
        top: limitOf(p.limitTop),
        right: limitOf(p.limitRight),
        bottom: limitOf(p.limitBottom),
      };
      const view = {
        id: node.id,
        zoom,
        offset: { x: Number(p.offsetX) || 0, y: Number(p.offsetY) || 0 },
        rotation: Number(p.rotation) || 0,
        smoothing,
        limits,
      };
      if (!screen) return { ...view, ...at };
      return {
        ...view,
        x: clampView(at.x, screen.w / zoom / 2, limits.left, limits.right),
        y: clampView(at.y, screen.h / zoom / 2, limits.top, limits.bottom),
      };
    }
    for (const child of node.children) {
      const found = visit(child, at.x, at.y);
      if (found) return found;
    }
    return null;
  };
  return root ? visit(root, 0, 0) : null;
}

/** A scene with a 2D root (or a plain root holding 2D nodes) is a 2D scene; otherwise a page. */
export const sceneKind = (scene: Pick<Scene, "root"> | undefined): SceneKind =>
  drawsOnScreen(scene?.root) ? "2d" : "ui";

export const sceneSettingsOf = (scene: Scene) => SCENE_SETTINGS[sceneKind(scene)];

/** What the whole project sets, like Godot's Project Settings. */
export const PROJECT_SETTINGS: PropSpec[] = [
  {
    name: "width",
    kind: "number",
    default: 480,
    min: 1,
    doc: "The width of 2D scenes' screen, in game pixels.",
  },
  {
    name: "height",
    kind: "number",
    default: 360,
    min: 1,
    doc: "The height of 2D scenes' screen, in game pixels.",
  },
  STRETCH,
  {
    name: "wholeScale",
    kind: "boolean",
    default: false,
    doc: "Scale the screen only by whole numbers. A window smaller than the screen still shrinks it.",
  },
  {
    name: "smoothing",
    kind: "boolean",
    default: true,
    doc: "Smooth pictures when they're scaled up. Off keeps their pixels sharp.",
  },
  {
    name: "maxFrameRate",
    kind: "number",
    default: "",
    // Any slower and the longest step a frame can take would put the game in slow motion.
    min: 10,
    optional: true,
    placeholder: "No limit",
    doc: "The most frames the project runs a second. Empty runs as many as the screen shows.",
  },
  {
    name: "font",
    kind: "text",
    default: "",
    font: true,
    doc: "The font of all its text, except nodes and styles that pick another. Empty uses Sprocket's.",
  },
  {
    name: "layers",
    kind: "list",
    default: DEFAULT_LAYERS,
    doc: "The draw layers of 2D scenes, bottom first. Default takes nodes whose layer is gone.",
  },
  {
    name: "collisionLayers",
    kind: "list",
    default: DEFAULT_COLLISION_LAYERS,
    doc: "The layers a Collider can be on and hit. Default takes colliders whose layer is gone.",
  },
  {
    name: "buses",
    kind: "list",
    default: DEFAULT_BUSES,
    doc: "The audio buses sounds play through, each into another, ending in Master.",
  },
];

export const defaultsFor = (specs: PropSpec[]): Record<string, PropValue> =>
  Object.fromEntries(specs.map((p) => [p.name, copyValue(p.default)]));

export const settingsOf = (specs: PropSpec[], own: Record<string, PropValue>) => ({
  ...defaultsFor(specs),
  ...own,
});

/** "page" for a UI scene, "scene" for a 2D one or any scene, for UI text; `sub` for a subpage or subscene. */
export function sceneWord(type?: SceneKind, { plural = false, capital = false, sub = false } = {}) {
  const label = (sub ? "sub" : "") + (type === "ui" ? "page" : "scene") + (plural ? "s" : "");
  return capital ? label[0]!.toUpperCase() + label.slice(1) : label;
}

/** "component" in an app, "prefab" otherwise, for UI text (ADR 0024). */
export function prefabWord(app: boolean, { plural = false, capital = false } = {}) {
  const label = (app ? "component" : "prefab") + (plural ? "s" : "");
  return capital ? label[0]!.toUpperCase() + label.slice(1) : label;
}

/** A Subscenes or Subpages node: it shows its scene's subscenes one at a time (ADR 0028). */
export const showsSubscenes = (type: NodeType) => type === "Subscenes" || type === "Subpages";

export function createScene(name: string): Scene {
  return { id: newId(), name, root: null, settings: {} };
}

/** Whether a scene is in the project, not only built in. */
export const hasOwnScene = (project: Project, id: string) =>
  project.scenes.some((s) => s.id === id);

/** Whether the project has a scene someone made, not only a changed copy of a built-in one. */
export const hasMadeScenes = (project: Project) =>
  project.scenes.some((s) => s.id !== QUESTION_SCENE);

export function findScene(project: Project, id: string): Scene | undefined {
  return project.scenes.find((s) => s.id === id) ?? builtInScene(id);
}

/** The project with its own copy of a built-in scene, for a change to it. */
export function withOwnScene(project: Project, id: string): Project {
  const scene = hasOwnScene(project, id) ? undefined : builtInScene(id);
  if (!scene) return project;
  const [next, folder] = withPrefabsFolder(project);
  const name = uniqueSceneName(project, scene.name);
  return { ...next, scenes: [...next.scenes, { ...scene, name, folder }] };
}

/** The page or scene that shows first. */
/** Whether Run starts this scene: it's the main scene, and no file runs in its place. */
export const isMainScene = (project: Project, id: string) =>
  !mainFile(project) && mainScene(project)?.id === id;

export function mainScene(project: Project): Scene | undefined {
  return (
    (project.main && findScene(project, project.main)) ||
    project.scenes.find((s) => !isPrefab(project, s)) ||
    project.scenes.find((s) => s.id !== QUESTION_SCENE)
  );
}

// Prefabs are scenes made to be placed in others (ADR 0024). They're ordinary scenes; the
// Prefabs folder at the top level (Components in an app) is what makes them prefabs.
export const PREFABS_FOLDER = "Prefabs";
export const COMPONENTS_FOLDER = "Components";

const prefabsFolderNames = (project: Project) =>
  !mainFile(project) && !project.scenes.some((s) => sceneKind(s) === "2d")
    ? [COMPONENTS_FOLDER, PREFABS_FOLDER]
    : [PREFABS_FOLDER, COMPONENTS_FOLDER];

export function prefabsFolder(project: Project): Folder | undefined {
  const top = (name: string) =>
    project.folders?.find((f) => f.parent === undefined && f.name === name);
  const [own, other] = prefabsFolderNames(project);
  return top(own!) ?? top(other!);
}

function prefabFolderIds(project: Project): Set<string> {
  const top = prefabsFolder(project);
  const ids = new Set<string>(top ? [top.id] : []);
  for (let grew = !!top; grew;) {
    grew = false;
    for (const f of project.folders ?? [])
      if (f.parent !== undefined && ids.has(f.parent) && !ids.has(f.id)) {
        ids.add(f.id);
        grew = true;
      }
  }
  return ids;
}

export function isPrefab(project: Project, scene: Scene): boolean {
  if (scene.id === QUESTION_SCENE) return true;
  return !scene.parent && !!scene.folder && prefabFolderIds(project).has(scene.folder);
}

export const prefabsOf = (project: Project) => {
  const ids = prefabFolderIds(project);
  return project.scenes.filter(
    (s) => s.id === QUESTION_SCENE || (!s.parent && s.folder && ids.has(s.folder)),
  );
};

/** The project with a Prefabs folder, made if it's missing, and that folder's id. */
export function withPrefabsFolder(project: Project): [Project, string] {
  const found = prefabsFolder(project);
  if (found) return [project, found.id];
  const folder: Folder = { id: newId(), name: prefabsFolderNames(project)[0]! };
  return [{ ...project, folders: [...(project.folders ?? []), folder] }, folder.id];
}

/** Why a scene can't be a prefab. */
export function prefabProblem(project: Project, id: string): string | undefined {
  const scene = findScene(project, id);
  if (!scene || isPrefab(project, scene)) return undefined;
  const word = prefabWord(prefabsFolderNames(project)[0] === COMPONENTS_FOLDER);
  if (isMainScene(project, id))
    return `The main ${sceneWord(sceneKind(scene))} runs on its own, so it can't be a ${word}. Set another as main first.`;
  if (scene.parent)
    return `A ${sceneWord(sceneKind(scene), { sub: true })} runs inside its ${sceneWord(sceneKind(scene))}, so it can't be a ${word}.`;
  return undefined;
}

/** The scenes that run on their own: every one but the prefabs and subscenes. */
export const runnableScenes = (project: Project) => {
  const ids = prefabFolderIds(project);
  return project.scenes.filter(
    (s) => s.id !== QUESTION_SCENE && !s.parent && !(s.folder && ids.has(s.folder)),
  );
};

/** Where `change scene to` can go: each runnable scene, then its subscenes, which start it showing them. */
const sceneTargets = (project: Project) =>
  runnableScenes(project).flatMap((scene) => [
    scene.name,
    ...subscenesOf(project, scene.id).map((s) => s.name),
  ]);

/** A scene's subscenes, in order (ADR 0028). */
export const subscenesOf = (project: Project, id: string) =>
  project.scenes.filter((s) => s.parent === id);

const prefabNames = (project: Project) => {
  const prefabs = prefabsOf(project).map((s) => s.name);
  return { ...(prefabs.length && { prefabs }), ...spawnValues(project) };
};

export function sceneOfNode(project: Project, nodeId: string): Scene | undefined {
  return locateNode(project, nodeId)?.scene;
}

export function locateNode(
  project: Project,
  nodeId: string,
): { scene: Scene; node: SceneNode } | undefined {
  for (const scene of project.scenes) {
    const node = findNode(scene.root, nodeId);
    if (node) return { scene, node };
  }
  const builtIn =
    isBuiltInNodeId(nodeId) && !hasOwnScene(project, QUESTION_SCENE)
      ? builtInScene(QUESTION_SCENE)
      : undefined;
  const node = findNode(builtIn?.root ?? null, nodeId);
  return builtIn && node && { scene: builtIn, node };
}

export function updateScene(
  project: Project,
  id: string,
  update: (scene: Scene) => Scene,
): Project {
  const own = withOwnScene(project, id);
  const next = { ...own, scenes: own.scenes.map((s) => (s.id === id ? update(s) : s)) };
  // A built-in scene stays built in until something in it really changes.
  return own !== project &&
    JSON.stringify(findScene(next, id)) === JSON.stringify(findScene(own, id))
    ? project
    : next;
}

export function sceneNameProblem(project: Project, id: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) return "Needs a name";
  if (project.scenes.some((s) => s.id !== id && s.name === trimmed))
    return `There's already a scene named ${trimmed}`;
  return undefined;
}

export function uniqueSceneName(project: Project, base: string): string {
  const taken = new Set(project.scenes.map((s) => s.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}${n}`)) return `${base}${n}`;
}

/** What can go inside `parent` (or be the scene's root, when it's null). Like Godot, any node
 * fits anywhere: 2D nodes inside controls and controls inside 2D nodes both draw. */
export function canPlace(parent: SceneNode | null, _type: NodeType): boolean {
  if (parent && !nodeSpec(parent.type).canHaveChildren) return false;
  return true;
}

/** Props scripts see as one value with parts (`position.x`, `transition.time`), each part kept as a prop. */
export interface PropGroup {
  /** Each part's name in scripts, and the prop that keeps it. */
  parts: Record<string, string>;
  doc: string;
  /** Scripts can also read it whole, as this record. */
  record?: "Vector2";
}

const vector = (x: string, y: string, doc: string): PropGroup => ({
  parts: { x, y },
  doc,
  record: "Vector2",
});

export const PROP_GROUPS: Record<string, PropGroup> = {
  position: vector("x", "y", "Where it is: x across and y down, in game pixels."),
  scale: vector(
    "scaleX",
    "scaleY",
    "How big it's drawn, across (x) and down (y): 1 is its normal size.",
  ),
  padding: vector(
    "paddingX",
    "paddingY",
    "Space inside it around its content, in pixels: x on the left and right, y above and below. Empty is the node's usual padding.",
  ),
  margin: vector(
    "marginX",
    "marginY",
    "Space outside it, in pixels: x on the left and right, y above and below. Empty is the node's usual spacing.",
  ),
  offset: vector(
    "offsetX",
    "offsetY",
    "How far the view is from the camera: x across and y down, in game pixels.",
  ),
  "physics.velocity": vector(
    "physics.velocity.x",
    "physics.velocity.y",
    "How fast it moves: x across and y down, in game pixels per second.",
  ),
  spawn: vector(
    "spawnX",
    "spawnY",
    "Where the subscene's Spawn node is, from where the Subscenes node sits, plus its position. Set when a subscene starts: move the player here.",
  ),
  transition: {
    parts: { kind: "transition", time: "transitionTime", ease: "transitionEase" },
    doc: "How one subscene turns into the next: its kind, its time in seconds, and its ease.",
  },
};

/** The Vector2 groups, by name, with their kept x and y props. */
export const VECTOR_PROPS: Record<string, { x: string; y: string; doc: string }> =
  Object.fromEntries(
    Object.entries(PROP_GROUPS)
      .filter(([, g]) => g.record === "Vector2")
      .map(([name, g]) => [name, { x: g.parts.x!, y: g.parts.y!, doc: g.doc }]),
  );

const EDITOR_ONLY_PROPS = new Set(["uniformScale"]);

const GROUP_PARTS = new Map(
  Object.entries(PROP_GROUPS).flatMap(([name, g]) =>
    Object.entries(g.parts).map(([part, kept]) => [kept, `${name}.${part}`] as const),
  ),
);

/** The script name of a kept prop: `x` is `position.x`, `transitionTime` is `transition.time`. */
export const scriptPropName = (prop: string): string => GROUP_PARTS.get(prop) ?? prop;

/** The kept prop a script name means: `position.x` is `x`; a whole group is itself. */
export function keptPropName(name: string): string {
  const dot = name.lastIndexOf(".");
  return (dot > 0 && PROP_GROUPS[name.slice(0, dot)]?.parts[name.slice(dot + 1)]) || name;
}

export function propType(prop: PropSpec): Type {
  switch (prop.kind) {
    case "number":
      return types.number;
    case "boolean":
      return types.boolean;
    case "list":
      return types.list(prop.of === "boolean" ? types.boolean : types.text);
    case "scenes":
      return types.list(types.text);
    case "color":
      return types.color;
    case "text":
      return prop.image ? types.image : prop.font ? types.font : types.text;
    default:
      return types.text;
  }
}

export function allNodes(root: SceneNode | null): SceneNode[] {
  return root ? [root, ...root.children.flatMap(allNodes)] : [];
}

/** What a script in `scene` can see: that scene's nodes, and the names of every scene. */
export const sceneInfo = (
  project: Project,
  scene: Scene | undefined,
  self?: SceneNode,
): SceneInfo => ({
  ...ownInfo(project, scene, self),
  ...sharedRecords(project, self),
  ...(project.type === "app" && { app: true }),
  buses: busNames(project.settings),
  ...projectValues(project),
});

const valuesOf = new WeakMap<Project, Pick<SceneInfo, "assets" | "sounds">>();

/** The assets and sound names a script can name. */
function projectValues(project: Project): Pick<SceneInfo, "assets" | "sounds"> {
  let found = valuesOf.get(project);
  if (!found) {
    const kinds: Record<string, AssetKind> = { image: "image", audio: "sound", font: "font" };
    found = {
      assets: (project.assets ?? []).flatMap(({ id, name, type }) => {
        const kind = kinds[type.split("/")[0]!];
        return kind ? [{ id, name, kind }] : [];
      }),
      sounds: [
        ...new Set(
          project.scenes.flatMap((s) =>
            allNodes(s.root).flatMap((n) =>
              modifiersOf(n).includes("Audio") ? soundNames(n.props["audio.sounds"]) : [],
            ),
          ),
        ),
      ],
    };
    valuesOf.set(project, found);
  }
  return found;
}

/** The nodes from the root down to the one with this id. */
function pathTo(root: SceneNode, id: string): SceneNode[] | undefined {
  if (root.id === id) return [root];
  for (const child of root.children) {
    const rest = pathTo(child, id);
    if (rest) return [root, ...rest];
  }
  return undefined;
}

/** Whether every script in the scene sees the node wherever it is: the root and what's right inside it. */
export const seenByAll = (root: SceneNode | null, node: SceneNode) =>
  !!root && (root.id === node.id || root.children.some((c) => c.id === node.id));

/**
 * What a script on `self` sees, nearest first, like the scope of a `let`: what's inside its node, what's
 * beside it or beside a node it's in, and public nodes. `hidden` has the rest, with the node each is in.
 */
export function scopeOf(project: Project, scene: Scene | undefined, self?: SceneNode) {
  const seen = new Map<string, SceneNode>();
  const hidden: Record<string, string> = {};
  let from = self?.id;
  // A subscene runs inside its scene's Subscenes node, so its scripts see what that node sees (ADR 0028).
  for (const { root } of sceneChain(project, scene)) {
    if (!root) continue;
    const nodes = allNodes(root);
    const taken = new Set([...seen.keys(), ...Object.keys(hidden)]);
    const add = (node: SceneNode) => {
      if (!taken.has(node.name) && !seen.has(node.name)) seen.set(node.name, node);
    };
    const path = self && pathTo(root, from ?? nodes.find((n) => n.type === "Subscenes")?.id ?? "");
    from = undefined;
    if (!path) nodes.forEach(add);
    else {
      allNodes(path.at(-1)!).forEach(add);
      for (const node of path.toReversed()) {
        node.children.forEach(add);
        add(node);
      }
      for (const node of nodes) if (node.public) add(node);
      for (const node of nodes)
        for (const child of node.children)
          if (!taken.has(child.name) && !seen.has(child.name)) hidden[child.name] = node.name;
    }
  }
  return { seen: [...seen.values()], hidden };
}

function ownInfo(project: Project, scene: Scene | undefined, self?: SceneNode): SceneInfo {
  if (self && isBaseId(self.id)) return baseInfo(project, self.type);
  if (self && isFileId(self.id)) return fileInfo(project, self);
  const { seen, hidden } = scopeOf(project, scene, self);
  return {
    ...(Object.keys(hidden).length && { hidden }),
    ...(self && { self: self.name }),
    ...(sceneKind(scene) === "2d" && { game: true }),
    scenes: sceneTargets(project),
    subscenes: subscenesOf(project, scene?.parent ?? scene?.id ?? "").map((s) => s.name),
    ...prefabNames(project),
    ...copyInfo(project),
    pages: runnableScenes(project)
      .filter((s) => sceneKind(s) === "ui")
      .map((s) => s.name),
    nodes: autoloadInfo(
      project,
      Object.fromEntries(
        seen.map((node) => [
          node.name,
          withAnimationEvents(
            node,
            withSounds(
              node,
              withScriptFields(project, node, nodeInfo(node.type, specOf(node), project)),
            ),
          ),
        ]),
      ),
    ),
  };
}

const spawnable = new WeakMap<Project, Pick<SceneInfo, "spawnValues">>();

/** What `spawn` can set on each scene's root, for the scenes that have any. */
function spawnValues(project: Project): Pick<SceneInfo, "spawnValues"> {
  let found = spawnable.get(project);
  if (!found) {
    const prefabs = new Set(prefabsOf(project));
    const entries = project.scenes.flatMap((scene) => {
      const fields = (scene.root ? scriptsOf(project, scene.root) : []).flatMap((script) => [
        ...publicFields(script.program).map((f) => [f.name, PUBLIC_TYPES[f.kind]] as const),
        ...publicData(script.program).map((f) => [f.name, f.type] as const),
      ]);
      return fields.length || prefabs.has(scene)
        ? [[scene.name, Object.fromEntries(fields)] as const]
        : [];
    });
    found = entries.length ? { spawnValues: Object.fromEntries(entries) } : {};
    spawnable.set(project, found);
  }
  return found;
}

const copyInfos = new WeakMap<Project, Pick<SceneInfo, "copies">>();

/** How a copy of each scene looks to a script that hears its signals. */
export function copyInfo(project: Project): Pick<SceneInfo, "copies"> {
  let found = copyInfos.get(project);
  if (!found) {
    const entries = project.scenes.flatMap(({ name, root, parent }) =>
      root && !parent
        ? [
            [
              name,
              withAnimationEvents(
                root,
                // `spawn` sets a variable named like a property (right), so reading the copy gives that.
                withScriptFields(project, root, nodeInfo(root.type, specOf(root), project), true),
              ),
            ] as const,
          ]
        : [],
    );
    found = entries.length ? { copies: Object.fromEntries(entries) } : {};
    copyInfos.set(project, found);
  }
  return found;
}

/** The scene, then the scene it's a subscene of, and so on up. */
export function sceneChain(project: Project, scene: Scene | undefined): Scene[] {
  const chain: Scene[] = [];
  for (let at = scene; at && !chain.includes(at); at = findScene(project, at.parent ?? ""))
    chain.push(at);
  return chain;
}

const PUBLIC_TYPES: Record<PublicKind, Type> = {
  number: types.number,
  text: types.text,
  boolean: types.boolean,
  color: types.color,
  image: types.image,
  font: types.font,
  sound: types.sound,
  scene: types.scene,
};

/** Other scripts read a node's public script variables as its properties, and learn which are private. */
function withScriptFields(
  project: Project,
  node: SceneNode,
  info: SceneNodeInfo,
  variablesFirst = false,
): SceneNodeInfo {
  const from = node.instance ? findScene(project, node.instance)?.root : undefined;
  const scripts = [
    ...(from ? scriptsOf(project, from) : []),
    ...scriptsOf(project, node),
    ...baseScriptsFor(project, node.type).map((ref) => ref.script),
  ];
  const props = variablesFirst ? {} : { ...info.props };
  const privateFields: Record<string, string> = {};
  for (const script of scripts) {
    for (const field of publicFields(script.program))
      if (!(field.name in props)) props[field.name] = PUBLIC_TYPES[field.kind];
    for (const field of publicData(script.program))
      if (!(field.name in props)) props[field.name] = field.type;
    // Objects aren't set in the Inspector, but other scripts still read them.
    for (const global of script.program.globals)
      if (global.public && global.type && !(global.name in props)) props[global.name] = global.type;
    for (const global of script.program.globals)
      if (!global.public && !(global.name in props) && !(global.name in info.props))
        privateFields[global.name] ??= script.name;
  }
  return {
    ...info,
    props: { ...info.props, ...props },
    ...(Object.keys(privateFields).length && { privateFields }),
  };
}

function withSounds(node: SceneNode, info: SceneNodeInfo): SceneNodeInfo {
  if (!modifiersOf(node).includes("Audio")) return info;
  return { ...info, sounds: soundNames(node.props["audio.sounds"]) };
}

function withAnimationEvents(node: SceneNode, info: SceneNodeInfo): SceneNodeInfo {
  if (!info.signals.animationEvent) return info;
  return { ...info, signalFilters: { animationEvent: eventNames(node) } };
}

function nodeInfo(type: string, spec: NodeTypeSpec, project: Project): SceneNodeInfo {
  const choices: Record<string, string[]> = {};
  for (const p of spec.props) {
    if (p.kind === "choice") choices[scriptPropName(p.name)] = p.options;
    else if (p.kind === "text" && p.layer)
      choices[scriptPropName(p.name)] = layerChoices(projectLayers(project.settings));
    else if (p.kind === "text" && p.collisionLayer)
      choices[scriptPropName(p.name)] = layerChoices(collisionLayers(project.settings));
  }
  return {
    type,
    props: scriptProps(spec.props),
    signals: Object.fromEntries(spec.signals.map((s) => [s.name, s.params])),
    methods: spec.methods.map((m) => m.name),
    ...(spec.methods.some((m) => m.params) && {
      methodParams: Object.fromEntries(
        spec.methods.flatMap((m) => (m.params ? [[m.name, m.params]] : [])),
      ),
    }),
    ...(Object.keys(choices).length && { choices }),
  };
}

function scriptProps(specs: PropSpec[]): Record<string, Type> {
  const props: Record<string, Type> = {};
  const names = new Set(specs.map((p) => p.name));
  for (const p of specs) {
    if (p.kind === "sounds" || EDITOR_ONLY_PROPS.has(p.name)) continue;
    const part = GROUP_PARTS.get(p.name);
    if (!part) {
      props[p.name] = propType(p);
      continue;
    }
    // A group shows only when the node keeps all of its parts.
    const name = part.slice(0, part.lastIndexOf("."));
    const group = PROP_GROUPS[name]!;
    if (!Object.values(group.parts).every((kept) => names.has(kept))) continue;
    if (group.record && !(name in props)) props[name] = types.record(group.record);
    props[part] = propType(p);
  }
  return props;
}

/** A base's script only sees the node it's running on, named after the class. */
function baseInfo(project: Project, type: NodeClassName): SceneInfo {
  return {
    self: type,
    ...(isA(type, "Node2D") && { game: true }),
    scenes: sceneTargets(project),
    ...prefabNames(project),
    pages: runnableScenes(project)
      .filter((s) => sceneKind(s) === "ui")
      .map((s) => s.name),
    nodes: autoloadInfo(project, { [type]: nodeInfo(type, nodeSpec(type), project) }),
  };
}

/** A script file sees no scene's nodes, only where it can go and the autoloads. */
function fileInfo(project: Project, self: SceneNode): SceneInfo {
  const file = findFile(project, self.id.slice(FILE.length));
  // In a game, a file is a class like any script (ADR 0022), on the node it runs as.
  const game = isGame(project);
  if (file?.server) return serverScene(file.name, game);
  const own = game
    ? {
        [self.name]: withScriptFields(
          project,
          self,
          nodeInfo(self.type, nodeSpec(self.type), project),
        ),
      }
    : {};
  return {
    ...(game && { self: self.name, game: true, singleton: true }),
    scenes: sceneTargets(project),
    ...prefabNames(project),
    pages: runnableScenes(project)
      .filter((s) => sceneKind(s) === "ui")
      .map((s) => s.name),
    nodes: autoloadInfo(project, own, self.id),
  };
}

const isGame = (project: Project) => project.scenes.some((s) => sceneKind(s) === "2d");

/** The scripts a match runs, as the server gets them. */
export const serverFiles = (project: Project): ServerFile[] =>
  (project.files ?? [])
    .filter((file) => file.server)
    .map(({ name, program }) => ({ name, program, ...(isGame(project) && { game: true }) }));

/** The records the autoloads declare, which every other script can use, as a store's Task. */
function sharedRecords(project: Project, self?: SceneNode): Pick<SceneInfo, "records"> {
  const records = autoloads(project)
    .filter((file) => fileNode(file).id !== self?.id)
    .flatMap((file) => file.program.records);
  return records.length ? { records } : {};
}

/** Script files that run beside every scene (not the main file, which already runs). */
export function autoloads(project: Project): ScriptFile[] {
  const main = mainFile(project)?.id;
  return (project.files ?? []).filter((f) => f.autoload && !f.server && f.id !== main);
}

// Autoloads read like nodes named after their file; a scene's own node of that name comes first.
function autoloadInfo(
  project: Project,
  nodes: Record<string, SceneNodeInfo>,
  except?: string,
): Record<string, SceneNodeInfo> {
  const out = { ...nodes };
  for (const file of autoloads(project)) {
    const node = fileNode(file);
    if (node.id === except || file.name in out) continue;
    out[file.name] = {
      ...withScriptFields(project, node, nodeInfo(node.type, nodeSpec(node.type), project)),
      module: `./${file.name}`,
    };
  }
  return out;
}

const FILE = "file:";
export const isFileId = (id: string) => id.startsWith(FILE);

const standIns = new WeakMap<ScriptFile, SceneNode>();

/** The node a script file runs as, so it goes wherever a node's script does. Kept per file, so it's stable. */
export function fileNode(file: ScriptFile): SceneNode {
  let node = standIns.get(file);
  if (!node) {
    node = {
      id: `${FILE}${file.id}`,
      type: file.extends ?? "Node",
      name: file.name,
      props: {},
      children: [],
      scripts: [file.id],
    };
    standIns.set(file, node);
  }
  return node;
}

export const findFile = (project: Pick<Project, "files">, id: string) =>
  project.files?.find((f) => f.id === id);

/** The file Run starts: the one `main` names, or with no scenes and no `main`, the first. */
export function mainFile(project: Project): ScriptFile | undefined {
  if (project.main) return findFile(project, project.main);
  return hasMadeScenes(project) ? undefined : project.files?.[0];
}

const attachments = new WeakMap<Project, Map<string, { scene: Scene; node: SceneNode }[]>>();

/** Where each script file is attached, by file id, in scene order. */
function attachmentsOf(project: Project) {
  let found = attachments.get(project);
  if (!found) {
    found = new Map();
    for (const scene of project.scenes)
      for (const node of allNodes(scene.root))
        for (const id of node.scripts ?? []) {
          const list = found.get(id) ?? [];
          list.push({ scene, node });
          found.set(id, list);
        }
    attachments.set(project, found);
  }
  return found;
}

/** The nodes a script file is attached to. */
export const attachedTo = (project: Project, fileId: string) =>
  attachmentsOf(project).get(fileId) ?? [];

/** Whether a file can attach to a node: to its `extends` type or a subtype, and never the main file or an autoload. */
export const canAttach = (project: Project, file: ScriptFile, type: NodeType) =>
  !file.autoload &&
  !file.server &&
  mainFile(project)?.id !== file.id &&
  (!file.extends || isA(type as NodeClassName, file.extends as NodeClassName));

const fileRef = (project: Project, file: ScriptFile): ScriptRef => {
  const on = attachedTo(project, file.id)[0];
  return on
    ? { scene: on.scene, node: on.node, script: file, file }
    : { scene: NO_SCENE, node: fileNode(file), script: file, file };
};

const BASE = "base:";
export const isBaseId = (id: string) => id.startsWith(BASE);
export const baseId = (type: NodeClassName) => `${BASE}${type}`;

/** Classes a base script can go on: anything with props or signals a node shows. */
export const BASE_CLASSES = (Object.keys(NODE_CLASSES) as NodeClassName[]).filter(
  (name) => name !== "Node",
);

export function findBase(
  project: Pick<Project, "bases">,
  type: NodeClassName,
): BaseNode | undefined {
  return project.bases?.find((b) => b.type === type);
}

/** Every base script that runs on a node of `type`, most general class first. */
export function baseScriptsFor(project: Pick<Project, "bases">, type: NodeClassName): ScriptRef[] {
  return classChain(type).flatMap((name) => {
    const base = findBase(project, name);
    return base ? baseScripts(base).map((script) => baseRef(base, script)) : [];
  });
}

const NO_SCENE: Scene = { id: "", name: "", root: null, settings: {} };

const baseRef = (base: BaseNode, script: NodeScript): ScriptRef => ({
  scene: NO_SCENE,
  node: base as SceneNode,
  script,
  base: base.type,
});

export function updateBase(
  project: Project,
  type: NodeClassName,
  update: (base: BaseNode) => BaseNode,
): Project {
  const found = findBase(project, type);
  const base: BaseNode = found ?? {
    id: baseId(type),
    type,
    name: type,
    props: {},
    children: [],
  };
  const next = update(base);
  const bases = found
    ? (project.bases ?? []).map((b) => (b.type === type ? next : b))
    : [...(project.bases ?? []), next];
  return { ...project, bases: bases.filter((b) => baseScripts(b).length > 0) };
}

export function createNode(type: NodeType, name: string): SceneNode {
  const props: Record<string, PropValue> = {};
  for (const prop of specOf({ type }).props)
    if (!isStyleProp(type, prop.name)) props[prop.name] = copyValue(prop.default);
  return { id: newId(), type, name, props, children: [] };
}

export function addModifier(node: SceneNode, name: ModifierName): SceneNode {
  if (modifiersOf(node).includes(name) || !modifiersFor(node.type).includes(name)) return node;
  const props = { ...node.props };
  for (const prop of modifierProps(node.type, name))
    if (props[prop.name] === undefined) props[prop.name] = copyValue(prop.default);
  return { ...node, props, modifiers: [...(node.modifiers ?? []), name] };
}

export function removeAttribute(node: SceneNode, name: ModifierName): SceneNode {
  if (builtInModifiers(node.type).includes(name)) return node;
  const modifiers = (node.modifiers ?? []).filter((c) => c !== name);
  const props = { ...node.props };
  for (const prop of modifierSpec(name).props) delete props[modifierPropName(name, prop.name)];
  const { modifiers: _, ...rest } = node;
  return { ...rest, props, ...(modifiers.length && { modifiers }) };
}

function moved<T>(items: T[], from: number, to: number): T[] {
  if (from === to || !items[from] || to < 0 || to >= items.length) return items;
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function moveModifier(node: SceneNode, from: number, to: number): SceneNode {
  const fixed = builtInModifiers(node.type).length;
  const added = modifiersOf(node).slice(fixed);
  if (from < fixed || to < fixed) return node;
  const next = moved(added, from - fixed, to - fixed);
  return next === added ? node : { ...node, modifiers: next };
}

export function moveScript(node: SceneNode, from: number, to: number): SceneNode {
  const scripts = node.scripts ?? [];
  const next = moved(scripts, from, to);
  return next === scripts ? node : { ...node, scripts: next };
}

export const copyValue = (value: PropValue): PropValue =>
  Array.isArray(value) ? [...value] : value;

export const copyProps = (props: Record<string, PropValue>) =>
  Object.fromEntries(Object.entries(props).map(([k, v]) => [k, copyValue(v)]));

export function findNode(root: SceneNode | null, id: string): SceneNode | undefined {
  if (!root) return undefined;
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
}

export function findParent(root: SceneNode | null, id: string): SceneNode | undefined {
  if (!root) return undefined;
  for (const child of root.children) {
    if (child.id === id) return root;
    const found = findParent(child, id);
    if (found) return found;
  }
}

export function updateNode(
  root: SceneNode,
  id: string,
  update: (node: SceneNode) => SceneNode,
): SceneNode {
  if (root.id === id) return update(root);
  return { ...root, children: root.children.map((child) => updateNode(child, id, update)) };
}

export function removeNode(root: SceneNode, id: string): SceneNode {
  return {
    ...root,
    children: root.children.filter((c) => c.id !== id).map((c) => removeNode(c, id)),
  };
}

export function shiftNode(root: SceneNode, id: string, by: number): SceneNode {
  const parent = findParent(root, id);
  if (!parent) return root;
  const from = parent.children.findIndex((c) => c.id === id);
  const to = Math.max(0, Math.min(parent.children.length - 1, from + by));
  if (from === to) return root;
  const children = [...parent.children];
  children.splice(to, 0, ...children.splice(from, 1));
  return updateNode(root, parent.id, (p) => ({ ...p, children }));
}

export function reparentNode(
  root: SceneNode,
  id: string,
  parentId: string,
  index?: number,
): SceneNode {
  const node = findNode(root, id);
  if (!node || id === root.id || findNode(node, parentId)) return root;
  const without = removeNode(root, id);
  return updateNode(without, parentId, (p) => {
    const children = [...p.children];
    children.splice(index ?? children.length, 0, node);
    return { ...p, children };
  });
}

/** A copy with new node ids; it stays attached to the same script files. */
export function copyTree(
  node: SceneNode,
  rename: (name: string) => string = (name) => name,
): SceneNode {
  const visit = (n: SceneNode): SceneNode => ({
    ...n,
    id: newId(),
    name: rename(n.name),
    children: n.children.map(visit),
  });
  return visit(node);
}

/** A copy of `node` to put in the same tree, with fresh node names. */
export function copyNode(root: SceneNode | null, node: SceneNode): SceneNode {
  const taken = new Set(allNodes(root).map((n) => n.name));
  const fresh = (name: string) => {
    if (!taken.has(name)) {
      taken.add(name);
      return name;
    }
    const base = name.replace(/\d+$/, "") || name;
    let n = 2;
    while (taken.has(`${base}${n}`)) n++;
    taken.add(`${base}${n}`);
    return `${base}${n}`;
  };
  return copyTree(node, fresh);
}

/** Scripts refer to nodes by name, so a name can only belong to one node. */
export function nameProblem(root: SceneNode | null, id: string, name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return "Needs a name";
  if (allNodes(root).some((n) => n.id !== id && n.name === trimmed))
    return `There's already a node named ${trimmed}`;
  return undefined;
}

export function uniqueName(root: SceneNode | null, base: string): string {
  const taken = new Set(allNodes(root).map((n) => n.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}${n}`)) return `${base}${n}`;
}

const PUBLIC_KINDS = [
  "number",
  "text",
  "boolean",
  "color",
  "image",
  "font",
  "sound",
  "scene",
] as const;
export type PublicKind = (typeof PUBLIC_KINDS)[number];

export interface PublicField {
  name: string;
  kind: PublicKind;
  /** The starting value the script gives it. */
  value: PropValue;
}

/** A script's public variables the Inspector can show: numbers, text, true/false, colors, and picks from the project. */
export function publicFields(program: Program): PublicField[] {
  return program.globals.flatMap((g) => {
    // A static variable has one value for every node, so no node sets it.
    if (!g.public || g.static) return [];
    const literal =
      g.value.kind === "number" || g.value.kind === "text" || g.value.kind === "boolean"
        ? g.value.value
        : undefined;
    const kind: PublicKind | undefined = g.type
      ? PUBLIC_KINDS.find((k) => k === g.type!.kind)
      : g.value.kind === "number" || g.value.kind === "text" || g.value.kind === "boolean"
        ? g.value.kind
        : undefined;
    if (!kind) return [];
    const fallback =
      kind === "number" ? 0 : kind === "boolean" ? false : kind === "color" ? "#000000" : "";
    return [
      { name: g.name, kind, value: typeof literal === typeof fallback ? literal! : fallback },
    ];
  });
}

/** Whether a value of this type can be written out as data, so not an object or a node. */
const isData = (type: Type): boolean =>
  type.kind === "list"
    ? isData(type.element)
    : type.kind === "record" || PUBLIC_KINDS.some((kind) => kind === type.kind);

/** A script's public lists and records, which each node can start with its own values too. */
export function publicData(program: Program): { name: string; type: Type }[] {
  return program.globals.flatMap(({ name, type, value, ...g }) => {
    if (!g.public || g.static) return [];
    const known: Type | undefined =
      type ??
      (value.kind === "list"
        ? types.list(value.elementType)
        : value.kind === "record"
          ? types.record(value.name)
          : undefined);
    if (known?.kind !== "list" && known?.kind !== "record") return [];
    return isData(known) ? [{ name, type: known }] : [];
  });
}

/** Whether a saved value is still one of `type`, as the script or its records may have changed. */
export function fitsType(value: unknown, type: Type, records: readonly RecordDecl[]): boolean {
  switch (type.kind) {
    case "number":
      return typeof value === "number";
    case "boolean":
      return typeof value === "boolean";
    case "list":
      return Array.isArray(value) && value.every((item) => fitsType(item, type.element, records));
    case "record": {
      const record = records.find((r) => r.name === type.name);
      if (!record || typeof value !== "object" || value === null || Array.isArray(value))
        return false;
      const given = value as Record<string, unknown>;
      return (
        Object.keys(given).length === record.fields.length &&
        record.fields.every((f) => fitsType(given[f.name], f.type, records))
      );
    }
    default:
      return typeof value === "string" && isData(type);
  }
}

/** The records a script can use: built in, from the autoloads, and those it declares. */
export const recordsFor = (project: Project, program: Program): RecordDecl[] => [
  ...BUILTIN_RECORDS,
  ...(sharedRecords(project).records ?? []),
  ...program.records,
];

/** This node's values for a script's public variables, leaving out any that no longer fit. */
export function publicValues(
  node: Pick<SceneNode, "fields">,
  scriptId: string,
  program: Program,
  records: readonly RecordDecl[] = [...BUILTIN_RECORDS, ...program.records],
): Record<string, FieldValue> {
  const saved = node.fields?.[scriptId];
  if (!saved) return {};
  const out: Record<string, FieldValue> = {};
  // Copied, so a node that changes its list doesn't change another's, or the project's.
  for (const { name, type } of publicData(program))
    if (fitsType(saved[name], type, records)) out[name] = structuredClone(saved[name]!);
  for (const field of publicFields(program)) {
    const value = saved[field.name];
    if (value !== undefined && typeof value === typeof field.value) out[field.name] = value;
  }
  return out;
}

/** The script files attached to a node, in order; ids with no file are skipped. */
export function scriptsOf(
  project: Pick<Project, "files">,
  node: Pick<SceneNode, "scripts">,
): ScriptFile[] {
  if (!node.scripts?.length) return [];
  return node.scripts.flatMap((id) => findFile(project, id) ?? []);
}

export const baseScripts = (base: Pick<BaseNode, "scripts">): NodeScript[] => base.scripts ?? [];

/** The scripts on a node, a file's stand-in, or a base's. */
export const scriptsOn = (project: Project, node: SceneNode): NodeScript[] =>
  isBaseId(node.id) ? baseScripts(node as unknown as BaseNode) : scriptsOf(project, node);

export function treeScripts(
  project: Pick<Project, "files">,
  root: SceneNode | null,
): { node: SceneNode; script: ScriptFile }[] {
  return allNodes(root).flatMap((node) =>
    scriptsOf(project, node).map((script) => ({ node, script })),
  );
}

export function allScripts(project: Project): ScriptRef[] {
  return [
    ...(project.bases ?? []).flatMap((base) =>
      baseScripts(base).map((script) => baseRef(base, script)),
    ),
    ...(project.files ?? []).map((file) => fileRef(project, file)),
  ];
}

export function findScript(project: Project, id: string): ScriptRef | undefined {
  return allScripts(project).find((ref) => ref.script.id === id);
}

export function updateScript(
  project: Project,
  id: string,
  update: (script: NodeScript) => NodeScript,
): Project {
  const ref = findScript(project, id);
  if (!ref) return project;
  if (ref.base)
    return updateBase(project, ref.base, (base) => ({
      ...base,
      scripts: baseScripts(base).map((s) => (s.id === id ? update(s) : s)),
    }));
  return {
    ...project,
    // `update` gets the whole file and returns it whole, so it can drop keys like `draft`.
    files: project.files?.map((f) => (f.id === id ? (update(f) as ScriptFile) : f)),
  };
}

/** The project with `update` applied to the script files whose ids are in `ids`. */
export function mapFiles(
  project: Project,
  ids: Set<string>,
  update: (file: ScriptFile) => ScriptFile,
): Project {
  if (!ids.size || !project.files?.some((f) => ids.has(f.id))) return project;
  return { ...project, files: project.files.map((f) => (ids.has(f.id) ? update(f) : f)) };
}

/** Every script file attached anywhere in this tree. */
export const filesInTree = (project: Project, root: SceneNode | null) =>
  new Set(allNodes(root).flatMap((n) => scriptsOf(project, n).map((f) => f.id)));

export function attachScript(node: SceneNode, fileId: string): SceneNode {
  if (node.scripts?.includes(fileId)) return node;
  return { ...node, scripts: [...(node.scripts ?? []), fileId] };
}

/** Takes the file off the node, with the node's values for its public variables. */
export function detachScript(node: SceneNode, fileId: string): SceneNode {
  if (!node.scripts?.includes(fileId)) return node;
  const { scripts: _, fields, ...rest } = node;
  const scripts = node.scripts.filter((id) => id !== fileId);
  const { [fileId]: __, ...others } = fields ?? {};
  return {
    ...rest,
    ...(scripts.length && { scripts }),
    ...(Object.keys(others).length && { fields: others }),
  };
}

/** The project without the file, which comes off every node it was on. */
export function removeFile(project: Project, id: string): Project {
  const on = new Set(attachedTo(project, id).map((a) => a.scene.id));
  const detach = (n: SceneNode): SceneNode => {
    const node = detachScript(n, id);
    return { ...node, children: node.children.map(detach) };
  };
  return {
    ...project,
    ...(project.main === id && { main: undefined }),
    files: project.files?.filter((f) => f.id !== id),
    scenes: project.scenes.map((s) =>
      on.has(s.id) && s.root ? { ...s, root: detach(s.root) } : s,
    ),
  };
}

export function emptyProgram(): Program {
  return { records: [], globals: [], functions: [], scripts: [] };
}

/** Script names are file names, so they're unique across the project. */
export function freshScriptName(project: Project, base: string): string {
  const taken = new Set(allScripts(project).map((ref) => ref.script.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}${n}`)) return `${base}${n}`;
}

export function scriptNameProblem(project: Project, id: string, name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a name";
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(trimmed))
    return "Use letters, digits, and _, not starting with a digit";
  if (allScripts(project).some((ref) => ref.script.id !== id && ref.script.name === trimmed))
    return `“${trimmed}” already exists`;
  return undefined;
}

/** For a script named after a node, what follows the node's name in it: "" or a number. */
export function numberAfter(script: string, node: string): string | undefined {
  const name = codeName(node);
  const rest = script.startsWith(name) ? script.slice(name.length) : undefined;
  return rest !== undefined && /^\d*$/.test(rest) ? rest : undefined;
}

/** A renamed node's script follows it while it's named after the node and on no other node. */
export function renameOwnScripts(project: Project, node: SceneNode, from: string): Project {
  const renames = new Map<string, string>();
  for (const file of scriptsOf(project, node)) {
    const number = numberAfter(file.name, from);
    if (number === undefined || attachedTo(project, file.id).length > 1) continue;
    const name = `${codeName(node.name)}${number}`;
    if (!scriptNameProblem(project, file.id, name)) renames.set(file.id, name);
  }
  if (!renames.size) return project;
  return {
    ...project,
    files: project.files?.map((f) => (renames.has(f.id) ? { ...f, name: renames.get(f.id)! } : f)),
  };
}
