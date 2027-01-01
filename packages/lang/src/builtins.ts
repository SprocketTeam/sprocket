import { codeName } from "./names.ts";
import { plural } from "./plural.ts";
import { assignable, describeOne, isTextLike, onlyKinds, types, type Type } from "./ast.ts";
import type { ValueSet } from "./values.ts";

export type Value =
  | number
  | string
  | boolean
  | Value[]
  | RecordValue
  | StoreHandle
  | ObjectValue
  | undefined;

// The checker has typed every call, so an argument is what its parameter says it is.
export const asNumber = (value: Value) => value as number;
export const asText = (value: Value) => value as string;
export const asList = (value: Value) => value as Value[];
export const asSequence = (value: Value) => value as Value[] | string;
const asNumberOrBoolean = (value: Value) => value as number | boolean;

export class ObjectValue {
  constructor(
    readonly className: string,
    readonly fields: RecordValue = {},
  ) {}
}

export interface CopyHost {
  /** The names of its properties and its scripts' public variables. */
  names: readonly string[];
  get(name: string): Value;
  set(name: string, value: Value): void;
  gone(): boolean;
}

/** The copy of a prefab that sent a signal. Its fields are the node's own properties, not a snapshot. */
export class CopyValue extends ObjectValue {
  constructor(
    className: string,
    readonly host: CopyHost,
  ) {
    const fields: RecordValue = {};
    for (const name of host.names)
      Object.defineProperty(fields, name, {
        // The whole of a group shows in the debugger, not each part again.
        enumerable: !name.includes("."),
        get: () => host.get(name),
        set: (value: Value) => {
          host.set(name, value);
        },
      });
    super(className, fields);
  }
}

export class StoreHandle {
  constructor(readonly name: string) {}
}

// Not a name a store can have, so the two never mix.
export const SAVED_STORE = "$saved";

/** An extension variable kind's id, like `cloud`: its variables are kept under `$cloud:`. */
export const STORAGE_ID = /^[a-z][a-z0-9]{1,20}$/;

/** What a saved variable's key starts with: `$saved`, or `$` and the kind that keeps it. */
export const savedStore = (storage?: string) => (storage ? `$${storage}` : SAVED_STORE);

/** Where a saved variable is kept, beside the stores' `store:key` entries. */
export function savedKey(name: string, scriptName?: string, storage?: string): string {
  return `${savedStore(storage)}:${scriptName ? `${scriptName}.` : ""}${codeName(name)}`;
}

/** What every key of a store starts with. */
/** The runtime's type for a store, `Storage<Goal>`: the text its keys start with. */
export const STORE_TYPE = "Storage";
export const storeKeyPrefix = (store: string) => `${codeName(store)}:`;

/**
 * Where saved data goes: one project's own localStorage, as if it were its own site, so the keys
 * the TypeScript view prints are the keys kept. Stores keep `store:key` entries.
 */
export interface StorageHost {
  get(key: string): Value;
  set(key: string, value: Value): void;
  delete(key: string): void;
  keys(prefix: string): string[];
}

export function memoryStorage(): StorageHost {
  const data = new Map<string, string>();
  return {
    get: (key) => (data.has(key) ? (JSON.parse(data.get(key)!) as Value) : undefined),
    set: (key, value) => data.set(key, JSON.stringify(value)),
    delete: (key) => data.delete(key),
    keys: (prefix) => [...data.keys()].filter((k) => k.startsWith(prefix)),
  };
}
export interface RecordValue {
  [field: string]: Value;
}

export interface UrlParams {
  get(name: string): string | undefined;
  /** No value takes it out. */
  set(name: string, value: string | undefined): void;
  keys(): string[];
}

/** A question on the screen: its answer once there is one. Cancelling takes it away. */
export interface Asked<T extends boolean | string = boolean | string> {
  answer(): T | undefined;
  cancel(): void;
}

/** What shows a script's questions on the screen. */
export interface Questions {
  /** Asks yes or no. Without one, the answer is no. */
  confirm?(question: string): Asked<boolean>;
  /** Asks for some text. Without one, the answer is empty. */
  ask?(question: string): Asked<string>;
}

export interface Host extends Questions {
  print(text: string): void;
  random(): number;
  storage: StorageHost;
  /** Whether a key ("Space", "ArrowLeft", "A") is held down now. */
  keyDown(key: string): boolean;
  /** When a key was last pressed, on the same clock as `clock`; 0 before it is. */
  keyPressTime?(key: string): number;
  /** The game screen's size, in pixels. */
  screen(): { width: number; height: number };
  /** The name of the page or scene showing now. */
  sceneName(): string;
  /** The showing scene's Subscenes node: which subscene is showing (from 1), how many there are, and its name. */
  subscene(): { number: number; count: number; name: string };
  /** Pauses or resumes the game: only nodes that run while paused go on. */
  setPaused(paused: boolean): void;
  paused(): boolean;
  /** Hides the mouse cursor over the game until the mouse moves, or shows it again. */
  setCursorHidden?(hidden: boolean): void;
  /** A standard CSS cursor, like pointer. */
  setCursor?(cursor: string): void;
  /** One of the project's images, as `asset:<id>`. */
  setCursorImage?(image: string): void;
  /** Puts text on the clipboard. */
  copyText?(text: string): void;
  /** The parameters of the project's address, like `room` in `?room=ABCDE`. */
  urlParams?: UrlParams;
  /** The address that opens this project, with values added to it; empty where it has none. */
  projectLink?(values: Record<string, string>): string;
  /** How big a node is drawn, with everything inside it, in game pixels. */
  measure(node: string): { width: number; height: number };
  /** Moves the world around on the screen, less and less, for some seconds. */
  /** Holds everything still for some seconds. */
  hitStop?(seconds: number): void;
  stopAllSounds(): void;
  /** How far one of this node's sounds has played, in seconds; 0 when it isn't playing. */
  soundTime?(name: string): number;
  /** Sets an audio bus's volume, in percent, while the game runs. */
  setVolume(bus: string, percent: number): void;
  /** An audio bus's volume, in percent. */
  volumeOf(bus: string): number;
  setBusMuted(bus: string, muted: boolean): void;
  busMuted(bus: string): boolean;
}

export interface Builtin {
  doc: string;
  params: string[];
  switches?: string[];
  async?: boolean;
  runtimeImport?: string;
  /** The known set each text input takes its value from, by position. */
  takes?: (ValueSet | undefined)[];
  /** The known set its result is from. */
  gives?: ValueSet;
  check(args: Type[]): Type | string;
  run(args: Value[], host: Host): Value;
}

function arity(args: Type[], count: number, usage: string): string | undefined {
  if (args.length !== count) return `\`${usage}\` takes ${plural(count, "input")}.`;
}

function expectArg(args: Type[], index: number, expected: Type, usage: string): string | undefined {
  if (!assignable(expected, args[index]!)) {
    return `\`${usage}\` expects ${describeOne(expected)} here, but got ${describeOne(args[index]!)}.`;
  }
}

function expectList(type: Type, usage: string): Type | string {
  if (type.kind === "any") return types.any;
  if (type.kind !== "list") return `\`${usage}\` works on a list, but got ${describeOne(type)}.`;
  return type.element;
}

/** A function of JavaScript's Math that takes and gives numbers. */
function mathBuiltin(
  name: "abs" | "min" | "max" | "sqrt" | "sin" | "cos",
  params: string[],
  doc: string,
): Builtin {
  const usage = `Math.${name}(${params.join(", ")})`;
  return {
    doc,
    params,
    check: (args) =>
      arity(args, params.length, usage) ??
      params.map((_, i) => expectArg(args, i, types.number, usage)).find((e) => e !== undefined) ??
      types.number,
    run: ([a, b]) => (Math[name] as (a: number, b: number) => number)(asNumber(a), asNumber(b)),
  };
}

/** A method of JavaScript's strings. */
function textBuiltin(
  method: string,
  params: string[],
  inputs: Type[],
  result: Type,
): Pick<Builtin, "params" | "check"> {
  const usage = `text.${method}(${params.slice(1).join(", ")})`;
  return {
    params,
    check: (args) =>
      arity(args, params.length, usage) ??
      [types.text, ...inputs]
        .map((type, i) => expectArg(args, i, type, usage))
        .find((e) => e !== undefined) ??
      result,
  };
}

export const builtins: Record<string, Builtin> = {
  print: {
    doc: "Show a line of text in the console.",
    params: ["text"],
    check: (args) =>
      arity(args, 1, "print(text)") ?? expectArg(args, 0, types.text, "print(text)") ?? types.void,
    run: ([text], host) => {
      host.print(asText(text));
      return undefined;
    },
  },
  toText: {
    doc: "Turn a number or true/false into text.",
    params: ["value"],
    switches: ["toNumber", "toBoolean"],
    check: (args) => {
      const error = arity(args, 1, "toText(value)");
      if (error) return error;
      if (!onlyKinds(args[0]!, ["number", "boolean"])) {
        return `\`toText\` converts a number or boolean, but got ${describeOne(args[0]!)}.`;
      }
      return types.text;
    },
    run: ([value]) => String(asNumberOrBoolean(value)),
  },
  toNumber: {
    doc: 'Turn text like "42" into the number 42, or true/false into 1 or 0.',
    params: ["text"],
    switches: ["toText", "toBoolean"],
    check: (args) => {
      const error = arity(args, 1, "toNumber(text)");
      if (error) return error;
      if (!onlyKinds(args[0]!, ["text", "boolean"])) {
        return `\`toNumber\` converts text or a boolean, but got ${describeOne(args[0]!)}.`;
      }
      return types.number;
    },
    run: ([value]) => {
      if (typeof value === "boolean") return value ? 1 : 0;
      const text = asText(value).trim();
      const number = Number(text);
      if (text === "" || Number.isNaN(number))
        throw new RangeError(`Can't turn ${JSON.stringify(value)} into a number.`);
      return number;
    },
  },
  toBoolean: {
    doc: 'Turn a value into true or false. 0 and empty text are false. Everything else is true, even the text "false".',
    params: ["value"],
    switches: ["toText", "toNumber"],
    check: (args) => {
      const error = arity(args, 1, "toBoolean(value)");
      if (error) return error;
      if (!onlyKinds(args[0]!, ["number", "text", "boolean"])) {
        return `\`toBoolean\` converts a number or text, but got ${describeOne(args[0]!)}.`;
      }
      return types.boolean;
    },
    run: ([value]) => Boolean(value),
  },
  length: {
    doc: "How many items are in a list, or characters in a text.",
    params: ["list"],
    check: (args) => {
      const error = arity(args, 1, "length(list)");
      if (error) return error;
      if (!onlyKinds(args[0]!, ["list", "text"])) {
        return `\`length\` works on a list or text, but got ${describeOne(args[0]!)}.`;
      }
      return types.number;
    },
    run: ([value]) => asSequence(value).length,
  },
  push: {
    doc: "Add an item to the end of a list.",
    params: ["list", "item"],
    check: (args) => {
      const error = arity(args, 2, "push(list, item)");
      if (error) return error;
      const element = expectList(args[0]!, "push");
      if (typeof element === "string") return element;
      return expectArg(args, 1, element, "push(list, item)") ?? types.void;
    },
    run: ([list, item]) => {
      asList(list).push(item);
      return undefined;
    },
  },
  removeAt: {
    doc: "Remove the item at a position (the first item is at 0).",
    params: ["list", "index"],
    check: (args) => {
      const error = arity(args, 2, "removeAt(list, index)");
      if (error) return error;
      const element = expectList(args[0]!, "removeAt");
      if (typeof element === "string") return element;
      return expectArg(args, 1, types.number, "removeAt(list, index)") ?? types.void;
    },
    run: ([list, index]) => {
      const items = asList(list);
      const i = asNumber(index);
      if (!Number.isInteger(i) || i < 0 || i >= items.length) {
        throw new RangeError(outOfRange(i, items.length));
      }
      items.splice(i, 1);
      return undefined;
    },
  },
  contains: {
    doc: "Whether a list has an item, or a text has another text in it.",
    params: ["list", "item"],
    check: (args) => {
      const error = arity(args, 2, "contains(list, item)");
      if (error) return error;
      const element = isTextLike(args[0]!) ? types.text : expectList(args[0]!, "contains");
      if (typeof element === "string") return element;
      return expectArg(args, 1, element, "contains(list, item)") ?? types.boolean;
    },
    run: ([list, item]) =>
      typeof list === "string" ? list.includes(asText(item)) : asList(list).includes(item),
  },
  indexOf: {
    doc: "The position of an item in a list or of a text inside another, from 0. It's -1 when it isn't there.",
    params: ["list", "item"],
    check: (args) => {
      const error = arity(args, 2, "indexOf(list, item)");
      if (error) return error;
      const element = isTextLike(args[0]!) ? types.text : expectList(args[0]!, "indexOf");
      if (typeof element === "string") return element;
      return expectArg(args, 1, element, "indexOf(list, item)") ?? types.number;
    },
    run: ([list, item]) =>
      typeof list === "string" ? list.indexOf(asText(item)) : asList(list).indexOf(item),
  },
  joinItems: {
    doc: "A list of text as one text, with something between the items.",
    params: ["list", "between"],
    check: (args) => {
      const error = arity(args, 2, "joinItems(list, between)");
      if (error) return error;
      const element = expectList(args[0]!, "joinItems");
      if (typeof element === "string") return element;
      if (!assignable(types.text, element))
        return `\`joinItems\` joins a list of text, but got ${describeOne(args[0]!)}.`;
      return expectArg(args, 1, types.text, "joinItems(list, between)") ?? types.text;
    },
    run: ([list, between]) => asList(list).map(asText).join(asText(between)),
  },
  splitText: {
    ...textBuiltin("split", ["text", "at"], [types.text], types.list(types.text)),
    doc: 'The parts of a text between a separator, as a list: "a,b" split at "," is a and b.',
    run: ([text, at]) => asText(text).split(asText(at)),
  },
  upperCase: {
    ...textBuiltin("toUpperCase", ["text"], [], types.text),
    doc: "A text in capital letters.",
    run: ([text]) => asText(text).toUpperCase(),
  },
  lowerCase: {
    ...textBuiltin("toLowerCase", ["text"], [], types.text),
    doc: "A text in small letters.",
    run: ([text]) => asText(text).toLowerCase(),
  },
  trimText: {
    ...textBuiltin("trim", ["text"], [], types.text),
    doc: "A text without the spaces at its start and end.",
    run: ([text]) => asText(text).trim(),
  },
  sliceText: {
    ...textBuiltin("slice", ["text", "from", "to"], [types.number, types.number], types.text),
    doc: "The part of a text from one position up to, but not including, another. The first character is at 0.",
    run: ([text, from, to]) => asText(text).slice(asNumber(from), asNumber(to)),
  },
  replaceText: {
    ...textBuiltin("replaceAll", ["text", "find", "with"], [types.text, types.text], types.text),
    doc: "A text with every match of another text replaced.",
    run: ([text, find, replacement]) =>
      asText(text).replaceAll(asText(find), () => asText(replacement)),
  },
  round: {
    doc: "Round a number to the nearest whole number.",
    params: ["n"],
    check: (args) =>
      arity(args, 1, "round(n)") ?? expectArg(args, 0, types.number, "round(n)") ?? types.number,
    run: ([n]) => Math.round(asNumber(n)),
  },
  floor: {
    doc: "Round a number down to the whole number at or below it.",
    params: ["n"],
    check: (args) =>
      arity(args, 1, "floor(n)") ?? expectArg(args, 0, types.number, "floor(n)") ?? types.number,
    run: ([n]) => Math.floor(asNumber(n)),
  },
  mathAbs: mathBuiltin("abs", ["n"], "A number without its minus sign: how far it is from 0."),
  mathMin: mathBuiltin("min", ["a", "b"], "The smaller of two numbers."),
  mathMax: mathBuiltin("max", ["a", "b"], "The larger of two numbers."),
  mathSqrt: {
    ...mathBuiltin("sqrt", ["n"], "The square root of a number."),
    run: ([n]) => {
      if (asNumber(n) < 0) throw new RangeError("A number below 0 has no square root.");
      return Math.sqrt(asNumber(n));
    },
  },
  mathSin: mathBuiltin(
    "sin",
    ["n"],
    "The sine of an angle in radians. It goes smoothly between -1 and 1 as the angle grows.",
  ),
  mathCos: mathBuiltin(
    "cos",
    ["n"],
    "The cosine of an angle in radians. It goes smoothly between 1 and -1 as the angle grows.",
  ),
  random: {
    doc: "A random whole number from min to max, including both.",
    params: ["min", "max"],
    runtimeImport: "randomInt",
    check: (args) =>
      arity(args, 2, "random(min, max)") ??
      expectArg(args, 0, types.number, "random(min, max)") ??
      expectArg(args, 1, types.number, "random(min, max)") ??
      types.number,
    run: ([min, max], host) => {
      const lo = Math.ceil(asNumber(min));
      const hi = Math.floor(asNumber(max));
      return lo + Math.floor(host.random() * (hi - lo + 1));
    },
  },
  keyDown: {
    doc: "Whether a key is held down now.",
    params: ["key"],
    runtimeImport: "isKeyDown",
    takes: [{ kind: "key" }],
    check: (args) =>
      arity(args, 1, "keyDown(key)") ??
      expectArg(args, 0, types.text, "keyDown(key)") ??
      types.boolean,
    run: ([key], host) => host.keyDown(asText(key)),
  },
  keyPressTime: {
    doc: "When a key was last pressed, in seconds since 1970, or 0 before it's pressed.",
    params: ["key"],
    runtimeImport: "keyPressTime",
    takes: [{ kind: "key" }],
    check: (args) =>
      arity(args, 1, "keyPressTime(key)") ??
      expectArg(args, 0, types.text, "keyPressTime(key)") ??
      types.number,
    run: ([key], host) => host.keyPressTime?.(asText(key)) ?? 0,
  },
  screenWidth: {
    doc: "The width of the game's screen, in pixels.",
    params: [],
    runtimeImport: "screenWidth",
    check: (args) => arity(args, 0, "screenWidth()") ?? types.number,
    run: (_, host) => host.screen().width,
  },
  screenHeight: {
    doc: "The height of the game's screen, in pixels.",
    params: [],
    runtimeImport: "screenHeight",
    check: (args) => arity(args, 0, "screenHeight()") ?? types.number,
    run: (_, host) => host.screen().height,
  },
  sceneName: {
    doc: "The name of the page or scene showing now.",
    params: [],
    runtimeImport: "sceneName",
    gives: { kind: "scene" },
    check: (args) => arity(args, 0, "sceneName()") ?? types.text,
    run: (_, host) => host.sceneName(),
  },
  pauseGame: {
    doc: "Pause the game's scripts, timers, physics, animations, and sounds, except on nodes set to run while paused.",
    params: [],
    runtimeImport: "game",
    check: (args) => arity(args, 0, "pauseGame()") ?? types.void,
    run: (_, host) => {
      host.setPaused(true);
      return undefined;
    },
  },
  resumeGame: {
    doc: "Let the paused game go on.",
    params: [],
    runtimeImport: "game",
    check: (args) => arity(args, 0, "resumeGame()") ?? types.void,
    run: (_, host) => {
      host.setPaused(false);
      return undefined;
    },
  },
  hideCursor: {
    doc: "Hide the mouse cursor over the game until the mouse moves again.",
    params: [],
    runtimeImport: "game",
    check: (args) => arity(args, 0, "hideCursor()") ?? types.void,
    run: (_, host) => {
      host.setCursorHidden?.(true);
      return undefined;
    },
  },
  showCursor: {
    doc: "Show the mouse cursor over the game again.",
    params: [],
    runtimeImport: "game",
    check: (args) => arity(args, 0, "showCursor()") ?? types.void,
    run: (_, host) => {
      host.setCursorHidden?.(false);
      return undefined;
    },
  },
  setCursor: {
    doc: "Change the mouse cursor over the game to a standard one, until the game stops.",
    params: ["cursor"],
    takes: [{ kind: "cursor" }],
    runtimeImport: "game",
    check: (args) =>
      arity(args, 1, "setCursor(cursor)") ??
      expectArg(args, 0, types.text, "setCursor(cursor)") ??
      types.void,
    run: ([cursor], host) => {
      host.setCursor?.(asText(cursor));
      return undefined;
    },
  },
  setCursorImage: {
    doc: "Change the mouse cursor over the game to an image, until the game stops. It points from the image's top-left corner.",
    params: ["image"],
    takes: [{ kind: "image" }],
    runtimeImport: "game",
    check: (args) =>
      arity(args, 1, "setCursorImage(image)") ??
      expectArg(args, 0, types.image, "setCursorImage(image)") ??
      types.void,
    run: ([image], host) => {
      host.setCursorImage?.(asText(image));
      return undefined;
    },
  },
  copyText: {
    doc: "Copy text to the clipboard. Browsers only allow it just after a press or a key.",
    params: ["text"],
    runtimeImport: "copyText",
    check: (args) =>
      arity(args, 1, "copyText(text)") ??
      expectArg(args, 0, types.text, "copyText(text)") ??
      types.void,
    run: ([text], host) => {
      host.copyText?.(asText(text));
      return undefined;
    },
  },
  confirm: {
    doc: "Ask a yes or no question on the screen, and wait for the answer: true for Yes, false for No.",
    params: ["question"],
    async: true,
    runtimeImport: "confirm",
    check: (args) =>
      arity(args, 1, "confirm(question)") ??
      expectArg(args, 0, types.text, "confirm(question)") ??
      types.boolean,
    // The interpreter suspends the script itself; see `Interpreter`.
    run: () => undefined,
  },
  ask: {
    doc: "Ask a question on the screen, and wait for the typed answer. Cancel gives empty text.",
    params: ["question"],
    async: true,
    runtimeImport: "ask",
    check: (args) =>
      arity(args, 1, "ask(question)") ??
      expectArg(args, 0, types.text, "ask(question)") ??
      types.text,
    run: () => undefined,
  },
  linkValue: {
    doc: "A parameter of the project's URL, or empty when it isn't there. Anyone can change a URL.",
    params: ["name"],
    runtimeImport: "urlParams",
    check: (args) =>
      arity(args, 1, "urlParams.get(name)") ??
      expectArg(args, 0, types.text, "urlParams.get(name)") ??
      types.text,
    run: ([name], host) => host.urlParams?.get(asText(name)) ?? "",
  },
  hasUrlParam: {
    doc: "Whether the project's URL has a parameter, even an empty one.",
    params: ["name"],
    runtimeImport: "urlParams",
    check: (args) =>
      arity(args, 1, "urlParams.has(name)") ??
      expectArg(args, 0, types.text, "urlParams.has(name)") ??
      types.boolean,
    run: ([name], host) => host.urlParams?.get(asText(name)) !== undefined,
  },
  urlParamNames: {
    doc: "The names of every parameter in the project's URL, as a list.",
    params: [],
    runtimeImport: "urlParams",
    check: (args) => arity(args, 0, "urlParams.keys()") ?? types.list(types.text),
    run: (_, host) => host.urlParams?.keys() ?? [],
  },
  setUrlParam: {
    doc: "Set a parameter of the project's URL, without loading the page again.",
    params: ["name", "value"],
    runtimeImport: "urlParams",
    check: (args) =>
      arity(args, 2, "urlParams.set(name, value)") ??
      expectArg(args, 0, types.text, "urlParams.set(name, value)") ??
      expectArg(args, 1, types.text, "urlParams.set(name, value)") ??
      types.void,
    run: ([name, value], host) => {
      host.urlParams?.set(asText(name), asText(value));
      return undefined;
    },
  },
  deleteUrlParam: {
    doc: "Take a parameter out of the project's URL.",
    params: ["name"],
    runtimeImport: "urlParams",
    check: (args) =>
      arity(args, 1, "urlParams.delete(name)") ??
      expectArg(args, 0, types.text, "urlParams.delete(name)") ??
      types.void,
    run: ([name], host) => {
      host.urlParams?.set(asText(name), undefined);
      return undefined;
    },
  },
  projectLink: {
    doc: "The URL that opens this project, without parameters. Empty in the studio and desktop apps.",
    params: [],
    runtimeImport: "projectLink",
    check: (args) => arity(args, 0, "projectLink()") ?? types.text,
    run: (_, host) => host.projectLink?.({}) ?? "",
  },
  linkWith: {
    doc: "The URL that opens this project with a parameter in it. Empty in the studio and desktop apps.",
    params: ["name", "value"],
    runtimeImport: "linkWith",
    check: (args) =>
      arity(args, 2, "linkWith(name, value)") ??
      expectArg(args, 0, types.text, "linkWith(name, value)") ??
      expectArg(args, 1, types.text, "linkWith(name, value)") ??
      types.text,
    run: ([name, value], host) => host.projectLink?.({ [asText(name)]: asText(value) }) ?? "",
  },
  gamePaused: {
    doc: "Whether the game is paused.",
    params: [],
    runtimeImport: "game",
    check: (args) => arity(args, 0, "gamePaused()") ?? types.boolean,
    run: (_, host) => host.paused(),
  },
  hitStop: {
    doc: "Hold the whole game still for some seconds. Sounds keep playing.",
    params: ["seconds"],
    runtimeImport: "hitStop",
    check: (args) =>
      arity(args, 1, "hitStop(seconds)") ??
      expectArg(args, 0, types.number, "hitStop(seconds)") ??
      types.void,
    run: ([seconds], host) => {
      host.hitStop?.(asNumber(seconds));
      return undefined;
    },
  },
  soundTime: {
    doc: "How many seconds one of this node's sounds has played, counting on when it loops. It's 0 when the sound isn't playing.",
    params: ["sound"],
    takes: [{ kind: "sound", own: true }],
    runtimeImport: "soundTime",
    check: (args) =>
      arity(args, 1, "soundTime(sound)") ??
      expectArg(args, 0, types.text, "soundTime(sound)") ??
      types.number,
    run: ([sound], host) => host.soundTime?.(asText(sound)) ?? 0,
  },
  stopAllSounds: {
    doc: "Stop every sound that's playing: sounds started from blocks and Audio modifiers.",
    params: [],
    runtimeImport: "stopAllSounds",
    check: (args) => arity(args, 0, "stopAllSounds()") ?? types.void,
    run: (_, host) => {
      host.stopAllSounds();
      return undefined;
    },
  },
  setVolume: {
    doc: "Set an audio bus's volume, in percent, until the game stops: 100 is as mixed, 0 is silent.",
    params: ["bus", "percent"],
    takes: [{ kind: "bus" }],
    runtimeImport: "setVolume",
    check: (args) =>
      arity(args, 2, "setVolume(bus, percent)") ??
      expectArg(args, 0, types.text, "setVolume(bus, percent)") ??
      expectArg(args, 1, types.number, "setVolume(bus, percent)") ??
      types.void,
    run: (args, host) => {
      host.setVolume(asText(args[0]), Number(args[1]));
      return undefined;
    },
  },
  changeVolume: {
    doc: "Change an audio bus's volume by some percent, until the game stops.",
    params: ["bus", "by"],
    takes: [{ kind: "bus" }],
    runtimeImport: "changeVolume",
    check: (args) =>
      arity(args, 2, "changeVolume(bus, by)") ??
      expectArg(args, 0, types.text, "changeVolume(bus, by)") ??
      expectArg(args, 1, types.number, "changeVolume(bus, by)") ??
      types.void,
    run: (args, host) => {
      const bus = asText(args[0]);
      host.setVolume(bus, host.volumeOf(bus) + Number(args[1]));
      return undefined;
    },
  },
  volumeOf: {
    doc: "An audio bus's volume, in percent, with what scripts set.",
    params: ["bus"],
    takes: [{ kind: "bus" }],
    runtimeImport: "volumeOf",
    check: (args) =>
      arity(args, 1, "volumeOf(bus)") ??
      expectArg(args, 0, types.text, "volumeOf(bus)") ??
      types.number,
    run: (args, host) => host.volumeOf(asText(args[0])),
  },
  muteBus: {
    doc: "Silence an audio bus, and every bus that plays into it, until the game stops or it's unmuted.",
    params: ["bus"],
    takes: [{ kind: "bus" }],
    runtimeImport: "muteBus",
    check: (args) =>
      arity(args, 1, "muteBus(bus)") ??
      expectArg(args, 0, types.text, "muteBus(bus)") ??
      types.void,
    run: (args, host) => {
      host.setBusMuted(asText(args[0]), true);
      return undefined;
    },
  },
  unmuteBus: {
    doc: "Let a muted audio bus be heard again.",
    params: ["bus"],
    takes: [{ kind: "bus" }],
    runtimeImport: "unmuteBus",
    check: (args) =>
      arity(args, 1, "unmuteBus(bus)") ??
      expectArg(args, 0, types.text, "unmuteBus(bus)") ??
      types.void,
    run: (args, host) => {
      host.setBusMuted(asText(args[0]), false);
      return undefined;
    },
  },
  busMuted: {
    doc: "Whether an audio bus is muted.",
    params: ["bus"],
    takes: [{ kind: "bus" }],
    runtimeImport: "busMuted",
    check: (args) =>
      arity(args, 1, "busMuted(bus)") ??
      expectArg(args, 0, types.text, "busMuted(bus)") ??
      types.boolean,
    run: (args, host) => host.busMuted(asText(args[0])),
  },
  widthOf: {
    doc: "How wide a node and everything inside it is drawn, in game pixels.",
    params: ["node"],
    takes: [{ kind: "node" }],
    runtimeImport: "widthOf",
    check: (args) =>
      arity(args, 1, "widthOf(node)") ??
      expectArg(args, 0, types.text, "widthOf(node)") ??
      types.number,
    run: ([node], host) => host.measure(asText(node)).width,
  },
  heightOf: {
    doc: "How tall a node is drawn, with everything inside it, in game pixels.",
    params: ["node"],
    takes: [{ kind: "node" }],
    runtimeImport: "heightOf",
    check: (args) =>
      arity(args, 1, "heightOf(node)") ??
      expectArg(args, 0, types.text, "heightOf(node)") ??
      types.number,
    run: ([node], host) => host.measure(asText(node)).height,
  },
  subsceneNumber: {
    doc: "Which subscene is showing, counting from 1.",
    params: [],
    runtimeImport: "subscenes",
    check: (args) => arity(args, 0, "subsceneNumber()") ?? types.number,
    run: (_, host) => host.subscene().number,
  },
  subsceneCount: {
    doc: "How many subscenes the showing scene has.",
    params: [],
    runtimeImport: "subscenes",
    check: (args) => arity(args, 0, "subsceneCount()") ?? types.number,
    run: (_, host) => host.subscene().count,
  },
  subsceneName: {
    doc: "The name of the subscene showing now.",
    params: [],
    gives: { kind: "subscene" },
    runtimeImport: "subscenes",
    check: (args) => arity(args, 0, "subsceneName()") ?? types.text,
    run: (_, host) => host.subscene().name,
  },
  clock: {
    doc: "The time now, in seconds. It goes on while the page is in a hidden tab.",
    params: [],
    check: (args) => arity(args, 0, "clock()") ?? types.number,
    run: () => Date.now() / 1000,
  },
  nextFrame: {
    doc: "Pause until the next frame, about a sixtieth of a second.",
    params: [],
    async: true,
    runtimeImport: "nextFrame",
    check: (args) => arity(args, 0, "nextFrame()") ?? types.void,
    // The interpreter suspends the script itself; see `Interpreter`.
    run: () => undefined,
  },
  wait: {
    doc: "Pause for some seconds.",
    params: ["seconds"],
    async: true,
    runtimeImport: "wait",
    check: (args) =>
      arity(args, 1, "wait(seconds)") ??
      expectArg(args, 0, types.number, "wait(seconds)") ??
      types.void,
    // The interpreter suspends the script itself; see `Interpreter`.
    run: () => undefined,
  },
};

function expectStore(type: Type, usage: string): Type | string {
  if (type.kind === "any") return types.any;
  if (type.kind !== "store")
    return `\`${usage}\` works on saved data, but got ${describeOne(type)}.`;
  return type.value;
}

const storeOf = (value: Value) => value as StoreHandle;
const keyOf = (store: Value, key: Value) => storeKeyPrefix(storeOf(store).name) + asText(key);
function storageBuiltin(
  usage: string,
  params: string[],
  rest: (value: Type, args: Type[]) => Type | string | undefined,
): Pick<Builtin, "params" | "check"> {
  return {
    params,
    check: (args) => {
      const error = arity(args, params.length, usage);
      if (error) return error;
      const value = expectStore(args[0]!, usage);
      if (typeof value === "string") return value;
      const key = params[1] === "key" ? expectArg(args, 1, types.text, usage) : undefined;
      return key ?? rest(value, args) ?? types.void;
    },
  };
}

Object.assign(builtins, {
  storageGet: {
    ...storageBuiltin(
      "storageGet(store, key, fallback)",
      ["store", "key", "fallback"],
      (value, args) => expectArg(args, 2, value, "storageGet(store, key, fallback)") ?? value,
    ),
    doc: "The value saved under a key, or the fallback when nothing is.",
    run: ([store, key, fallback], host) => host.storage.get(keyOf(store, key)) ?? fallback,
  },
  storagePut: {
    ...storageBuiltin("storagePut(store, key, value)", ["store", "key", "value"], (value, args) =>
      expectArg(args, 2, value, "storagePut(store, key, value)"),
    ),
    doc: "Save a value under a key, replacing what was there.",
    run: ([store, key, value], host) => {
      host.storage.set(keyOf(store, key), value);
      return undefined;
    },
  },
  storageDelete: {
    ...storageBuiltin("storageDelete(store, key)", ["store", "key"], () => undefined),
    doc: "Remove the value saved under a key.",
    run: ([store, key], host) => {
      host.storage.delete(keyOf(store, key));
      return undefined;
    },
  },
  storageHas: {
    ...storageBuiltin("storageHas(store, key)", ["store", "key"], () => types.boolean),
    doc: "Whether something is saved under a key.",
    run: ([store, key], host) => host.storage.get(keyOf(store, key)) !== undefined,
  },
  storageKeys: {
    ...storageBuiltin("storageKeys(store)", ["store"], () => types.list(types.text)),
    doc: "Every key with something saved under it.",
    run: ([store], host) => {
      const prefix = storeKeyPrefix(storeOf(store).name);
      return host.storage
        .keys(prefix)
        .map((k) => k.slice(prefix.length))
        .sort();
    },
  },
} satisfies Record<string, Builtin>);

export function outOfRange(index: number, length: number): string {
  if (length === 0) return `Tried to use item ${index}, but the list is empty.`;
  return `Tried to use item ${index}, but the list only has positions 0 to ${length - 1}.`;
}

/** Builtins that only read or work something out, and give the same answer until something changes. */
export const READS: ReadonlySet<string> = new Set([
  "toText",
  "toNumber",
  "toBoolean",
  "length",
  "contains",
  "indexOf",
  "joinItems",
  "splitText",
  "upperCase",
  "lowerCase",
  "trimText",
  "sliceText",
  "replaceText",
  "round",
  "floor",
  "mathSqrt",
  "mathAbs",
  "mathMin",
  "mathMax",
  "mathSin",
  "mathCos",
  "keyDown",
  "keyPressTime",
  "screenWidth",
  "screenHeight",
  "sceneName",
  "linkValue",
  "hasUrlParam",
  "urlParamNames",
  "gamePaused",
  "soundTime",
  "volumeOf",
  "busMuted",
  "widthOf",
  "heightOf",
  "subsceneNumber",
  "subsceneCount",
  "subsceneName",
  "clock",
  "storageGet",
  "storageHas",
  "storageKeys",
]);
