import {
  BUILTIN_RECORDS,
  builtins,
  codeName,
  descriptionOf,
  identifierOf,
  printType,
  types,
  type Param,
  type Program,
  type SceneInfo,
  type Type,
} from "@sprocket/lang";
import { stringValues, type StringValues } from "./stringValues.ts";
import {
  MODIFIERS,
  modifierField,
  modifierPropName,
  findScript,
  PROP_GROUPS,
  propType,
  type ModifierName,
  type Project,
  type ModifierSpec,
  type NodeClass,
  NODE_CLASSES,
  nodeSpec,
  sceneInfo,
  type NodeClassName,
  type NodeTypeSpec,
} from "../../project/model.ts";
import type { Analysis } from "../../project/store.ts";
import type { CodeSymbol, CodeSymbols } from "./intellisense.ts";

const LIST = "[]";
const TEXT = "string";
const SELF = "self";

const KEYWORDS: Record<string, string> = {
  if: "Runs code only when a condition is true.",
  else: "Runs code when the `if` before it was false.",
  while: "Repeats code as long as a condition is true.",
  for: "Repeats code, like once for each item of a list with `for (const item of list)`.",
  of: "In `for (const item of list)`: the list to go through.",
  return: "Ends the function, giving back a value.",
  await: "Waits for something that takes time, like `wait(1)`, before going on.",
  async: "Marks a function that can wait, so it can use `await`.",
  function: "Declares a function: code with a name that runs when it's called.",
  const: "Declares a name whose value never changes.",
  let: "Declares a variable: a name for a value that can change.",
  class: "Declares a class: a kind of object with fields and methods.",
  new: "Makes a new object of a class.",
  this: "The object the code is running on.",
  extends: "Makes a class build on another one.",
  type: "Declares a record type: a shape of values with named fields.",
  true: "The boolean value yes.",
  false: "The boolean value no.",
  break: "Leaves the loop it's in.",
  continue: "Skips to the next turn of the loop it's in.",
  public: "Others can see it: a public script variable shows in the Inspector.",
  private: "Only this class can see it.",
  static: "Belongs to the class itself, not to each object made from it.",
};

const TYPE_DOCS: Record<string, string> = {
  number: "A number, like `3` or `0.5`.",
  string: 'Text, like `"hello"`.',
  boolean: "`true` or `false`.",
  void: "No value: a function that gives nothing back.",
  ImageAsset: "One of the project's images, or where one is on the web. It's text underneath.",
  FontAsset: "One of the project's fonts. It's text underneath.",
  SoundName: "The name of a sound on a node's Audio modifier. It's text underneath.",
  SceneName: "The name of one of the project's scenes. It's text underneath.",
};

// What the runtime gives a script beyond the built-in blocks.
const RUNTIME: CodeSymbol[] = [
  {
    name: "onStart",
    kind: "event",
    detail: "(run: () => void)",
    doc: "Runs code when the game starts.",
  },
  {
    name: "onClone",
    kind: "event",
    detail: "(run: () => void)",
    doc: "Runs code on a clone when it's made.",
  },
  {
    name: "onFrame",
    kind: "event",
    detail: "(run: (delta: number) => void)",
    doc: "Runs code every frame, given `delta`: the seconds since the last frame.",
  },
  {
    name: "onKey",
    kind: "event",
    detail: "(key: string, run: () => void)",
    doc: 'Runs code when a key is pressed, like `"Space"` or `"ArrowLeft"`.',
  },
  {
    name: "onKeyUp",
    kind: "event",
    detail: "(key: string, run: () => void)",
    doc: 'Runs code when a key is let go, like `"Space"` or `"Alt"`.',
  },
  {
    name: "tween",
    kind: "function",
    detail: "(target, to, seconds: number, ease: string)",
    doc: "Smoothly changes a node's property to a value over some seconds.",
  },
  {
    name: "spawn",
    kind: "function",
    detail: "(prefab, x: number, y: number, values?) or (prefab, node, values?)",
    doc: "Places a copy of a prefab at x, y, or inside a node, with starting values for its public variables.",
  },
  {
    name: "loadScene",
    kind: "function",
    detail: "(scene: string)",
    doc: "Goes to another scene.",
  },
  { name: "openPage", kind: "function", detail: "(page: string)", doc: "Shows a UI page." },
  {
    name: "isPrefabOf",
    kind: "function",
    detail: "(node, prefab): boolean",
    doc: "Whether a node was made from a prefab.",
  },
].map((s) => ({ ...s, origin: "Intrinsic" }) as CodeSymbol);

const NAMESPACES: Record<string, string> = {
  console: "Where `console.log` shows text.",
  Math: "Rounding and other number helpers.",
  game: "The running game: whether it's paused, and the mouse cursor.",
  subscenes: "The showing scene's subscenes.",
};

const SIGNAL_MEMBERS: CodeSymbol[] = [
  {
    name: "listen",
    kind: "method",
    detail: "(run: (...) => void)",
    doc: "Runs code each time the signal is sent.",
    origin: "Signal",
  },
];

/** The value a type's `.` leads to: its members' owner. */
function ownerOf(type: Type | undefined): string | undefined {
  switch (type?.kind) {
    case "list":
      return LIST;
    case "text":
    case "color":
    case "image":
    case "font":
    case "sound":
    case "scene":
      return TEXT;
    case "record":
    case "instance":
      return type.name;
  }
}

const params = (list: readonly Param[]) =>
  list.map((p) => `${codeName(p.name)}: ${printType(p.type)}`).join(", ");

const IDENT = /^(?:await )?((?:[A-Za-z_$][\w$]*\.)*)([A-Za-z_$][\w$]*)(.*)$/s;

function returnType(name: string, args: Type[]): Type | undefined {
  try {
    const result = builtins[name]!.check(args);
    return typeof result === "string" ? undefined : result;
  } catch {
    return undefined;
  }
}

/** Every built-in as it reads in TypeScript, so names match what the view prints. */
function builtinSymbols() {
  const global: CodeSymbol[] = [];
  const members = new Map<string, CodeSymbol[]>();
  const add = (owner: string, symbol: CodeSymbol) => {
    const list = members.get(owner) ?? [];
    const old = list.findIndex((s) => s.name === symbol.name);
    // `game.paused` is read and set by different blocks; the read's doc describes it best.
    if (old < 0) list.push(symbol);
    else if (symbol.kind === "property" && !symbol.detail?.includes("=")) list[old] = symbol;
    members.set(owner, list);
  };
  for (const [key, b] of Object.entries(builtins)) {
    if (key.startsWith("storage")) continue;
    const printed = b.print((i) => b.params[i] ?? "");
    const [, path = "", name = "", rest = ""] = IDENT.exec(printed) ?? [];
    if (!name) continue;
    const receiver = path.slice(0, -1);
    const onValue = receiver === b.params[0];
    const shown = onValue ? b.params.slice(1) : b.params;
    const call = rest.startsWith("(");
    const anyArgs = b.params.map(() => types.any);
    const symbol: CodeSymbol = {
      name,
      kind: call ? (receiver ? "method" : "function") : "property",
      detail: call ? `(${shown.join(", ")})` : undefined,
      doc: b.doc,
      origin: "Intrinsic",
    };
    if (call) {
      const returns = returnType(key, anyArgs);
      if (returns) symbol.detail += `: ${printType(returns)}`;
    } else if (/^\s*=/.test(rest)) symbol.detail = undefined;
    if (!receiver) global.push(symbol);
    else if (onValue) {
      // The same block may take lists and text, like `length`.
      for (const [owner, type] of [
        [LIST, types.list(types.any)],
        [TEXT, types.text],
      ] as const)
        if (returnType(key, [type, ...anyArgs.slice(1)])) add(owner, symbol);
    } else add(receiver, symbol);
  }
  for (const [name, doc] of Object.entries(NAMESPACES))
    global.push({ name, kind: "namespace", doc, origin: "Intrinsic", of: name });
  return { global: [...global, ...RUNTIME], members };
}

let builtinCache: ReturnType<typeof builtinSymbols> | undefined;

// Docs for what a node can get from any class or modifier, for props a modifier adds.
let allDocs: Map<string, { doc: string; from: string }> | undefined;

function docsAnywhere() {
  if (allDocs) return allDocs;
  allDocs = new Map();
  const add = (name: string, doc: string, from: string) => {
    if (!allDocs!.has(name)) allDocs!.set(name, { doc, from });
  };
  for (const [name, g] of Object.entries(PROP_GROUPS)) add(name, g.doc, "Node");
  for (const [from, spec] of Object.entries(NODE_CLASSES as Record<string, NodeClass>))
    for (const item of [...(spec.props ?? []), ...(spec.methods ?? []), ...(spec.signals ?? [])])
      add(item.name, item.doc, from);
  for (const [from, spec] of Object.entries(MODIFIERS as Record<string, ModifierSpec>)) {
    add(modifierField(from), spec.doc, from);
    for (const p of spec.props) add(modifierPropName(from as ModifierName, p.name), p.doc, from);
    for (const item of [...(spec.methods ?? []), ...(spec.signals ?? [])])
      add(item.name, item.doc, from);
  }
  return allDocs;
}

const AUDIO_MEMBERS: CodeSymbol[] = [
  ["play", "Start playing one of its sounds and go on right away."],
  ["playUntilDone", "Play one of its sounds and wait until it ends. Use it with `await`."],
  ["stop", "Stop one of its sounds."],
].map(([name, doc]) => ({
  name: name!,
  kind: "method",
  detail: "(sound: string)",
  doc,
  origin: "Audio modifier",
}));

function nodeMembers(type: string, info?: SceneInfo["nodes"][string]): CodeSymbol[] {
  const spec = specFor(type);
  const docs = docsAnywhere();
  const out: CodeSymbol[] = [];
  const own = new Map<string, string>();
  for (const item of [...(spec?.props ?? []), ...(spec?.methods ?? []), ...(spec?.signals ?? [])])
    own.set(item.name, item.doc);
  const describe = (name: string, what: string) => {
    const doc = own.get(name) ?? docs.get(name)?.doc;
    return {
      doc,
      origin: doc ? `${own.has(name) ? type : (docs.get(name)?.from ?? type)} ${what}` : undefined,
    };
  };
  const props =
    info?.props ?? Object.fromEntries((spec?.props ?? []).map((p) => [p.name, undefined]));
  for (const [name, propType] of Object.entries(props)) {
    // A group's parts are reached through it: `position.x`, `transition.time`.
    if (name.includes(".")) {
      const group = name.slice(0, name.indexOf("."));
      if (group in props || out.some((s) => s.name === group)) continue;
      out.push({
        name: group,
        kind: "property",
        ...describe(group, "property"),
        of: `group:${group}`,
      });
      continue;
    }
    const { doc, origin } = describe(name, "property");
    out.push({
      name,
      kind: "property",
      detail: propType && printType(propType),
      doc,
      origin: origin ?? "Script variable",
      of: ownerOf(propType),
    });
  }
  for (const name of info?.methods ?? spec?.methods.map((m) => m.name) ?? [])
    out.push({
      name,
      kind: "method",
      detail: `(${params(info?.methodParams?.[name] ?? [])})`,
      ...describe(name, "method"),
    });
  const signals =
    info?.signals ?? Object.fromEntries(spec?.signals.map((s) => [s.name, s.params]) ?? []);
  for (const [name, list] of Object.entries(signals))
    out.push({
      name,
      kind: "signal",
      detail: `Signal(${params(list)})`,
      ...describe(name, "signal"),
      of: "signal",
    });
  if (info?.sounds)
    out.push({
      name: "audio",
      kind: "property",
      detail: info.sounds.length
        ? info.sounds.map((s) => JSON.stringify(s)).join(" | ")
        : undefined,
      doc: "Its sounds, from its Audio modifier.",
      origin: "Audio modifier",
      of: "audio",
    });
  return out;
}

function specFor(type: string): NodeTypeSpec | undefined {
  return type in NODE_CLASSES ? nodeSpec(type as NodeClassName) : undefined;
}

function programSymbols(program: Program, scene: SceneInfo, scriptName: string, asClass: boolean) {
  const global: CodeSymbol[] = [];
  const own: CodeSymbol[] = [];
  const members = new Map<string, CodeSymbol[]>();
  const here = `${scriptName}.ts`;
  const viaThis = (s: CodeSymbol): CodeSymbol => ({ ...s, insert: `this.${s.name}` });

  for (const g of program.globals) {
    const type =
      g.type ??
      (g.value.kind === "number"
        ? types.number
        : g.value.kind === "text"
          ? types.text
          : g.value.kind === "boolean"
            ? types.boolean
            : undefined);
    const symbol: CodeSymbol = {
      name: codeName(g.name),
      kind: "variable",
      detail: type && printType(type),
      doc: program.notes?.[g.id],
      origin: g.saved
        ? `Saved variable in ${here}`
        : g.public
          ? `Public variable in ${here}`
          : `Variable in ${here}`,
      of: ownerOf(type),
      declared: true,
    };
    own.push(symbol);
  }
  for (const fn of program.functions) {
    own.push({
      name: codeName(fn.name),
      kind: asClass ? "method" : "function",
      detail: `(${params(fn.params)}): ${printType(fn.returns)}`,
      doc: descriptionOf(fn.body) ?? program.notes?.[fn.id],
      origin: `Function in ${here}`,
      of: ownerOf(fn.returns),
      declared: true,
    });
  }
  global.push(...(asClass ? own.map(viaThis) : own));

  for (const decl of [...BUILTIN_RECORDS, ...program.records]) {
    const builtin = !decl.id;
    global.push({
      name: decl.name,
      kind: "type",
      detail: `{ ${params(decl.fields)} }`,
      doc: builtin ? "A position or size: x across and y down." : program.notes?.[decl.id],
      origin: builtin ? "Intrinsic" : `Type in ${here}`,
      declared: !builtin,
    });
    members.set(
      decl.name,
      decl.fields.map((f) => ({
        name: codeName(f.name),
        kind: "property",
        detail: printType(f.type),
        origin: `Field of ${decl.name}`,
        of: ownerOf(f.type),
      })),
    );
  }

  const classes = new Map((program.classes ?? []).map((c) => [c.name, c]));
  const constructorParams = (name: string) => {
    const seen = new Set<string>();
    for (let c = classes.get(name); c && !seen.has(c.name); c = classes.get(c.extends ?? "")) {
      seen.add(c.name);
      const made = c.members.find((m) => m.kind === "constructor");
      if (made) return made.params;
    }
    return [];
  };
  for (const decl of program.classes ?? []) {
    global.push({
      name: decl.name,
      kind: "class",
      detail: decl.extends ? `extends ${decl.extends}` : undefined,
      init: `(${params(constructorParams(decl.name))})`,
      doc: program.notes?.[decl.id],
      origin: `Class in ${here}`,
      of: `static:${decl.name}`,
      declared: true,
    });
    const instance: CodeSymbol[] = [];
    const statics: CodeSymbol[] = [];
    for (const m of decl.members) {
      if (m.kind === "constructor") continue;
      const symbol: CodeSymbol =
        m.kind === "field"
          ? {
              name: codeName(m.name),
              kind: "property",
              detail: printType(m.type),
              origin: `Field of ${decl.name}`,
              of: ownerOf(m.type),
              declared: true,
            }
          : {
              name: codeName(m.name),
              kind: "method",
              detail: `(${params(m.params)}): ${printType(m.returns)}`,
              doc: descriptionOf(m.body),
              origin: `Method of ${decl.name}`,
              of: ownerOf(m.returns),
              declared: true,
            };
      (m.static ? statics : instance).push(symbol);
    }
    members.set(decl.name, instance);
    members.set(`static:${decl.name}`, statics);
  }

  for (const store of program.stores ?? [])
    global.push({
      name: codeName(store.name),
      kind: "constant",
      detail: `Store<${printType(store.value)}>`,
      doc: "Saved data: values kept under text keys.",
      origin: `Store in ${here}`,
      declared: true,
    });

  for (const [name, info] of Object.entries(scene.nodes)) {
    global.push({
      name,
      kind: "node",
      detail: info.type,
      doc: specFor(info.type)?.doc,
      origin: name === scene.self ? "This node" : "Node in this scene",
      of: `node:${name}`,
    });
    members.set(`node:${name}`, nodeMembers(info.type, info));
  }
  for (const name of scene.prefabs ?? [])
    global.push({
      name,
      kind: "class",
      doc: "A prefab: a scene made to be placed in others, with `spawn`.",
      origin: "Prefab",
      ...(!(name in scene.nodes) && scene.copies?.[name] && { of: `copies:${name}` }),
    });
  // A prefab sends its copies' signals, and a handler gets a copy typed by the prefab's name.
  for (const [name, info] of Object.entries(scene.copies ?? {})) {
    const all = nodeMembers(info.type, info);
    members.set(
      `copies:${name}`,
      all.filter((s) => s.kind === "signal"),
    );
    const type = identifierOf(name);
    if (!members.has(type))
      members.set(
        type,
        all.filter((s) => s.kind === "property"),
      );
  }
  if (scene.self) {
    const self = scene.nodes[scene.self];
    members.set(SELF, [...own, ...(self ? nodeMembers(self.type, self) : [])]);
    if (!asClass)
      global.push({
        name: "self",
        kind: "constant",
        detail: self?.type,
        doc: "The node this script is on.",
        origin: "Intrinsic",
        of: `node:${scene.self}`,
      });
  }
  return { global, members };
}

/** What's after a modifier's name: `collider.width`, `physics.velocity`. */
function modifierMembers(): Map<string, CodeSymbol[]> {
  const out = new Map<string, CodeSymbol[]>();
  for (const [name, spec] of Object.entries(MODIFIERS as Record<string, ModifierSpec>)) {
    const field = modifierField(name);
    const items: CodeSymbol[] = [];
    for (const p of spec.props) {
      if (p.kind === "sounds") continue;
      const top = p.name.split(".")[0]!;
      if (items.some((s) => s.name === top)) continue;
      const group = PROP_GROUPS[`${field}.${top}`];
      const type = group?.record ? types.record(group.record) : propType(p);
      items.push({
        name: top,
        kind: "property",
        detail: printType(type),
        doc: group?.doc ?? p.doc,
        origin: `${name} property`,
        of: ownerOf(type),
      });
    }
    if (items.length) out.set(field, items);
  }
  return out;
}

/** Variables the checker saw in scope anywhere: parameters and local lets. */
function localSymbols(analysis: Analysis, taken: Set<string>): CodeSymbol[] {
  const out = new Map<string, CodeSymbol>();
  for (const visible of analysis.checked.scopes.values())
    for (const v of visible) {
      const name = codeName(v.name);
      if (taken.has(name) || out.has(name)) continue;
      out.set(name, {
        name,
        kind: v.constant ? "constant" : "variable",
        detail: printType(v.type),
        origin: "Local variable",
        of: ownerOf(v.type),
        declared: true,
        local: true,
      });
    }
  return [...out.values()];
}

const cache = new WeakMap<Analysis, CodeSymbols>();

/** What a script's TypeScript view can complete and explain. */
const valueCache = new WeakMap<Project, Map<string, StringValues>>();

/** What the script's quoted text can name: images, keys, scenes, and so on. */
function valuesFor(project: Project, scriptId: string): StringValues | undefined {
  let byScript = valueCache.get(project);
  if (!byScript) valueCache.set(project, (byScript = new Map()));
  let found = byScript.get(scriptId);
  const ref = found ? undefined : findScript(project, scriptId);
  if (ref) {
    const scene = sceneInfo(project, ref.scene, ref.node);
    found = stringValues(scene, ref.script.program, ref.script.name);
    byScript.set(scriptId, found);
  }
  return found;
}

export function scriptSymbols(
  project: Project,
  scriptId: string,
  analysis: Analysis | undefined,
): CodeSymbols | undefined {
  const symbols = namedSymbols(project, scriptId, analysis);
  return symbols && { ...symbols, values: valuesFor(project, scriptId) };
}

function namedSymbols(project: Project, scriptId: string, analysis: Analysis | undefined) {
  if (analysis && cache.has(analysis)) return cache.get(analysis)!;
  const ref = findScript(project, scriptId);
  if (!ref) return undefined;
  const scene = sceneInfo(project, ref.scene, ref.node);
  const selfType = scene.self ? (scene.nodes[scene.self]?.type ?? "Node") : undefined;
  const asClass = !!(scene.self && scene.game);
  const scriptClass =
    asClass && selfType === ref.script.name ? `${ref.script.name}Script` : ref.script.name;

  builtinCache ??= builtinSymbols();
  const builtin = builtinCache;
  const prog = programSymbols(ref.script.program, scene, ref.script.name, asClass);
  const members = new Map(builtin.members);
  members.set("signal", SIGNAL_MEMBERS);
  members.set("audio", AUDIO_MEMBERS);
  members.set("subscenes", [
    ...(members.get("subscenes") ?? []),
    {
      name: "switchTo",
      kind: "method",
      detail: "(subscene: string, options?: { transition: string })",
      doc: "Show another of the scene's subscenes.",
      origin: "Intrinsic",
    },
  ]);
  for (const [name, group] of Object.entries(PROP_GROUPS))
    if (!group.record)
      members.set(
        `group:${name}`,
        Object.keys(group.parts).map((part) => ({
          name: part,
          kind: "property",
          origin: `${name} property`,
        })),
      );
  for (const [name, items] of modifierMembers()) members.set(`group:${name}`, items);
  for (const name of Object.keys(NODE_CLASSES)) members.set(name, nodeMembers(name));
  for (const [k, v] of prog.members) members.set(k, v);

  const keywords: CodeSymbol[] = Object.entries(KEYWORDS).map(([name, doc]) => ({
    name,
    kind: "keyword",
    doc,
  }));
  const named = [...prog.global, ...builtin.global];
  const taken = new Set(named.map((s) => s.name));
  const global = [
    ...prog.global,
    ...(analysis ? localSymbols(analysis, taken) : []),
    ...builtin.global,
    ...keywords,
  ];

  const typeNames: CodeSymbol[] = [
    ...Object.entries(TYPE_DOCS).map(([name, doc]) => ({
      name,
      kind: "type" as const,
      doc,
      origin: "Intrinsic",
    })),
    ...global.filter((s) => s.kind === "type" || s.kind === "class"),
    ...Object.keys(NODE_CLASSES).map((name) => ({
      name,
      kind: "class" as const,
      doc: specFor(name)?.doc,
      origin: "Node type",
    })),
  ];

  const byName = new Map<string, CodeSymbol>();
  for (const s of global) if (!byName.has(s.name)) byName.set(s.name, s);
  const symbols: CodeSymbols = {
    global,
    types: typeNames,
    members,
    ownerOf: (name, enclosingClass) => {
      if (name === "this") {
        if (!enclosingClass) return undefined;
        if (enclosingClass === scriptClass) return SELF;
        return members.has(enclosingClass) ? enclosingClass : undefined;
      }
      return byName.get(name)?.of;
    },
  };
  if (analysis) cache.set(analysis, symbols);
  return symbols;
}
