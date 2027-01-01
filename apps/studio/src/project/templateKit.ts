import { type b, parseTypeScript } from "@sprocket/lang";
import {
  addModifier,
  allNodes,
  createNode,
  defaultsFor,
  emptyProgram,
  fileNode,
  type Folder,
  type ModifierName,
  type NodeType,
  PROJECT_SETTINGS,
  type Project,
  type ProjectType,
  type PropValue,
  type Scene,
  type SceneNode,
  sceneInfo,
  SCHEMA,
  type ScriptFile,
  type StyleFile,
  sceneKind,
} from "./model.ts";
import { soundItem, type SoundItem } from "./sounds.ts";
import { newId } from "../id";

// Small helpers the templates build their projects with.

export function node(
  type: NodeType,
  name: string,
  props: Record<string, PropValue> = {},
  children: SceneNode[] = [],
): SceneNode {
  const made = createNode(type, name);
  // A template's empty text is filled in by a script, which mustn't move the page.
  const waits = "reserve" in made.props && props.text === "";
  return {
    ...made,
    props: { ...made.props, ...(waits && { reserve: true }), ...props },
    children,
  };
}

/** Lets every script in the scene use the node. */
export const shared = (target: SceneNode): SceneNode => ({ ...target, public: true });

// Scripts written while a template builds its nodes; `organize` files the ones its scenes use.
const written = new Map<string, ScriptFile>();

/** The node with a new script file named after it, which `organize` adds to the project. */
export function withScript(target: SceneNode, program: ReturnType<typeof b.program>): SceneNode {
  const file: ScriptFile = {
    id: newId(),
    name: target.name,
    program,
    layout: {},
    extends: target.type,
  };
  written.set(file.id, file);
  return { ...target, scripts: [...(target.scripts ?? []), file.id] };
}

const codes = new WeakMap<object, string>();

const coded = (name: string, code: string, rest: Partial<ScriptFile> = {}): ScriptFile => {
  const layout = {};
  codes.set(layout, code);
  return { id: newId(), name, program: emptyProgram(), layout, ...rest };
};

/** The node with a script written as the TypeScript view shows it, named after the node unless `name` says. */
export function withCode(
  target: SceneNode,
  code: string,
  name = target.name,
  saved: Record<string, string> = {},
): SceneNode {
  const file = coded(name, code, { extends: target.type });
  keeps.set(file.layout!, saved);
  written.set(file.id, file);
  return { ...target, scripts: [...(target.scripts ?? []), file.id] };
}

/**
 * A script that runs beside every scene. In an app its variables are written as plain `let`s, all
 * public; `saved` names the ones kept between runs, with the kind that keeps them ("" is this device).
 */
export const autoload = (
  name: string,
  code: string,
  saved: Record<string, string> = {},
): ScriptFile => {
  const file = coded(name, code, { autoload: true });
  if (Object.keys(saved).length) keeps.set(file.layout!, saved);
  return file;
};
const keeps = new WeakMap<object, Record<string, string>>();

const extensionCalls = new Map<string, { extension: string; order?: number[] }>();

/**
 * Lets the scripts written here call an extension's blocks by name, which the TypeScript view can't
 * read yet. `order` is where each of the block's values is among the call's.
 */
export function useCalls(extension: string, calls: Record<string, number[] | undefined>) {
  for (const [name, order] of Object.entries(calls)) extensionCalls.set(name, { extension, order });
}

/** The program with calls to those names turned into the extensions' blocks. */
function withExtensionBlocks<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withExtensionBlocks) as T;
  if (!value || typeof value !== "object") return value;
  const at = value as Record<string, unknown>;
  const call = (at.kind === "expr" ? at.expr : at) as { kind?: string; name?: string; args?: [] };
  const found = call?.kind === "call" ? extensionCalls.get(call.name!) : undefined;
  if (found) {
    const args = found.order ? found.order.map((i) => call.args![i]!) : call.args!;
    return {
      kind: "extension",
      id: at.id,
      extension: found.extension,
      block: call.name,
      fields: {},
      args: args.map(withExtensionBlocks),
      ...(at.kind === "expr" && { body: [] }),
    } as T;
  }
  return Object.fromEntries(Object.entries(at).map(([k, v]) => [k, withExtensionBlocks(v)])) as T;
}

// A script can use another's public variables and functions, so scripts are read again once those are known.
const PASSES = 3;

/** Reads the scripts written as TypeScript into blocks. */
function readCode(built: Project): Project {
  let project = built;
  for (let pass = 1; pass <= PASSES; pass++) {
    const files = (project.files ?? []).map((file) => {
      const code = codes.get(file.layout ?? file);
      if (code === undefined) return file;
      const scene = project.scenes.find((s) =>
        allNodes(s.root).some((n) => n.scripts?.includes(file.id)),
      );
      const owner =
        allNodes(scene?.root ?? null).find((n) => n.scripts?.includes(file.id)) ?? fileNode(file);
      const read = parseTypeScript(code, {
        scene: sceneInfo(project, scene, owner),
        className: file.name,
      });
      if (read.problem) {
        if (pass < PASSES) return file;
        const line = code.slice(0, read.problem.from).split("\n").length;
        throw new Error(`${file.name}.ts:${line}: ${read.problem.message}`);
      }
      const program = extensionCalls.size ? withExtensionBlocks(read.program) : read.program;
      const saved = keeps.get(file.layout ?? file) ?? {};
      for (const g of program.globals) {
        if (file.autoload && project.type === "app") g.public = true;
        if (!(g.name in saved)) continue;
        g.saved = true;
        if (saved[g.name]) g.storage = saved[g.name];
      }
      return { ...file, program };
    });
    project = { ...project, files };
  }
  return project;
}

/** The node with modifiers turned on. */
export const withModifiers = (target: SceneNode, ...names: ModifierName[]): SceneNode =>
  names.reduce(addModifier, target);

type Sound = [name: string, sound: string, rest?: Partial<SoundItem>];

/** The node with sounds its scripts can play. */
export const withSounds = (target: SceneNode, ...sounds: Sound[]): SceneNode => {
  const made = addModifier(target, "Audio");
  const items = sounds.map(([name, sound, rest]) =>
    // A button's click is heard to its end in the scene it opens. Music and loops end with theirs.
    soundItem({ name, sound, sceneOnly: !!rest?.loop || rest?.bus === "Music", ...rest }),
  );
  return { ...made, props: { ...made.props, "audio.sounds": items } };
};

/** A placed copy of a prefab, with the props it doesn't take from it. */
export const place = (
  from: Scene,
  name: string,
  props: Record<string, PropValue> = {},
): SceneNode => ({
  id: newId(),
  type: from.root!.type,
  name,
  props: { ...from.root!.props, ...props },
  ...(from.root!.modifiers && { modifiers: from.root!.modifiers }),
  instance: from.id,
  overrides: Object.keys(props),
  children: [],
});

/** A new project of this type, before `organize`. */
export const projectOf = (
  type: ProjectType,
  settings: Record<string, PropValue>,
  rest: Pick<Project, "scenes"> & Partial<Project>,
): Project => ({
  schema: SCHEMA,
  name: "Untitled",
  type,
  settings: { ...defaultsFor(PROJECT_SETTINGS), ...settings },
  ...rest,
});

function withWritten(project: Project): Project {
  const ids = new Set(
    project.scenes.flatMap((s) => allNodes(s.root).flatMap((n) => n.scripts ?? [])),
  );
  const used = [...ids].flatMap((id) => written.get(id) ?? []);
  for (const file of used) written.delete(file.id);
  return used.length ? { ...project, files: [...(project.files ?? []), ...used] } : project;
}

/** The node with styles attached by name; `addStyles` swaps the names for the files' ids. */
export const withStyle = (target: SceneNode, ...names: string[]): SceneNode => ({
  ...target,
  styles: [...(target.styles ?? []), ...names],
});

/** Adds a template's styles and attaches them where its nodes name them. */
export function addStyles(project: Project, defs: Omit<StyleFile, "id">[]): Project {
  const made = defs.map((d): StyleFile => ({ id: newId(), ...d }));
  const ids = new Map(made.map((s) => [s.name, s.id]));
  const visit = (n: SceneNode): SceneNode => ({
    ...n,
    ...(n.styles && { styles: n.styles.map((name) => ids.get(name) ?? name) }),
    children: n.children.map(visit),
  });
  return {
    ...project,
    scenes: project.scenes.map((s) => (s.root ? { ...s, root: visit(s.root) } : s)),
    styles: [...(project.styles ?? []), ...made],
  };
}

export function scene(
  name: string,
  root: SceneNode,
  settings: Record<string, PropValue> = {},
): Scene {
  return { id: newId(), name, root, settings };
}

/**
 * Keeps scenes in a Scenes folder (Pages in an app, whose scenes are pages), script files in a
 * Scripts folder and styles in a Styles folder, as a new project does (ADR 0023).
 * A subscene stays with its scene, a Backpack scene stays in the Backpack, and anything already in
 * a folder stays there.
 */
export function organize(built: Project): Project {
  const project = readCode(withWritten(built));
  const made: Folder[] = [];
  const folder = (name: string) => {
    let found = [...made, ...(project.folders ?? [])].find(
      (f) => f.name === name && f.parent === undefined,
    );
    if (!found) made.push((found = { id: newId(), name }));
    return found.id;
  };
  const scenesName = project.scenes.some((s) => sceneKind(s) === "2d") ? "Scenes" : "Pages";
  const scenes = project.scenes.map((s) =>
    s.folder || s.parent ? s : { ...s, folder: folder(scenesName) },
  );
  const files = project.files?.map((f) => (f.folder ? f : { ...f, folder: folder("Scripts") }));
  const styles = project.styles?.map((f) => (f.folder ? f : { ...f, folder: folder("Styles") }));
  return {
    ...project,
    scenes,
    ...(files && { files }),
    ...(styles && { styles }),
    ...((made.length || project.folders) && { folders: [...made, ...(project.folders ?? [])] }),
  };
}

/** An emoji as a picture, for a Sprite's image. */
export const emojiImage = (emoji: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="54" font-size="84" text-anchor="middle" dominant-baseline="central">${emoji}</text></svg>`,
  )}`;
