import type { NodeScript, Project, PropValue, SceneNode } from "./model.ts";
import { busEffects, type BusEffects } from "./busEffects.ts";
import { countBusRefs, renameBusRefs } from "./refactor.ts";
import { formatSound, parseSound } from "./sounds.ts";

/** One of the project's audio buses (ADR 0029). Kept in its `buses` setting as JSON, one per item. */
export interface Bus extends BusEffects {
  name: string;
  /** Percent: 100 is as mixed, 0 is silent. */
  volume: number;
  mute: boolean;
  /** While any bus is soloed, only soloed buses (and what they go through) are heard. */
  solo: boolean;
  /** The bus it plays into; Master's is empty. */
  output: string;
}

/** The bus every other bus ends up in. It's always first, can't be renamed or removed, and has no solo. */
export const MASTER = "Master";

const bus = (fields: Partial<Bus> & { name: string }): Bus => ({
  volume: 100,
  mute: false,
  solo: false,
  output: fields.name === MASTER ? "" : MASTER,
  ...fields,
});

export const formatBus = (b: Bus): string => JSON.stringify(b);

export const DEFAULT_BUSES = [
  bus({ name: MASTER }),
  bus({ name: "Music" }),
  bus({ name: "Effects" }),
].map(formatBus);

export function parseBus(item: PropValue | undefined): Bus {
  if (typeof item !== "string") return bus({ name: "" });
  let raw: Partial<Bus> = {};
  try {
    const parsed: unknown = JSON.parse(item);
    raw = parsed && typeof parsed === "object" ? (parsed as Partial<Bus>) : { name: item };
  } catch {
    raw = { name: item };
  }
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  return bus({
    name,
    ...(typeof raw.volume === "number" && { volume: raw.volume }),
    mute: raw.mute === true,
    solo: raw.solo === true,
    ...(typeof raw.output === "string" && name !== MASTER && { output: raw.output }),
    ...busEffects(raw),
  });
}

/** The project's buses: Master first, no blanks or repeats, each output a bus that's there. */
export function projectBuses(settings: Record<string, PropValue> | undefined): Bus[] {
  const own = settings?.buses;
  const parsed = (Array.isArray(own) ? own : DEFAULT_BUSES).map(parseBus);
  const master = parsed.find((b) => b.name === MASTER) ?? bus({ name: MASTER });
  const seen = new Set([MASTER]);
  const rest = parsed.filter((b) => b.name && !seen.has(b.name) && !!seen.add(b.name));
  const names = new Set([MASTER, ...rest.map((b) => b.name)]);
  return [
    { ...master, output: "", solo: false },
    ...rest.map((b) => ({
      ...b,
      output: names.has(b.output) && b.output !== b.name ? b.output : MASTER,
    })),
  ];
}

export const busNames = (settings: Record<string, PropValue> | undefined) =>
  projectBuses(settings).map((b) => b.name);

/** Where each bus plays into, with any loop broken by sending the bus that closes it to Master. */
export function busOutputs(buses: readonly Bus[]): Map<string, string> {
  const outputs = new Map(buses.map((b) => [b.name, b.output]));
  for (const b of buses) {
    const path = new Set([b.name]);
    for (let at = outputs.get(b.name); at; at = outputs.get(at)) {
      if (path.has(at)) {
        outputs.set(b.name, MASTER);
        break;
      }
      path.add(at);
    }
  }
  outputs.set(MASTER, "");
  return outputs;
}

/** The outputs a bus can pick: any bus that doesn't already play into it. */
export function outputChoices(buses: readonly Bus[], name: string): string[] {
  const outputs = busOutputs(buses);
  const feeds = (from: string): boolean => {
    for (let at: string | undefined = from; at; at = outputs.get(at)) if (at === name) return true;
    return false;
  };
  return buses.map((b) => b.name).filter((n) => n !== name && !feeds(n));
}

/** Each bus's own level in percent, after mute and solo. A muted bus stays silent even when soloed. */
export function busLevels(buses: readonly Bus[]): Map<string, number> {
  const outputs = busOutputs(buses);
  const soloed = buses.filter((b) => b.solo).map((b) => b.name);
  const heard = new Set<string>();
  // A soloed bus is heard with the buses it goes through and the ones that play into it.
  for (const name of soloed)
    for (let at: string | undefined = name; at; at = outputs.get(at)) heard.add(at);
  for (const b of buses)
    for (let at: string | undefined = b.name; at; at = outputs.get(at))
      if (soloed.includes(at)) heard.add(b.name);
  return new Map(
    buses.map((b) => [
      b.name,
      b.mute || (soloed.length > 0 && !heard.has(b.name)) ? 0 : Math.max(0, b.volume),
    ]),
  );
}

/** The bus a sound plays through: its own, or Master once that bus is gone. */
export const busFor = (names: readonly string[], wanted: string) =>
  names.includes(wanted) ? wanted : MASTER;

/** How many of the project's sounds play through each bus. */
export function soundsOnBus(project: Project): Map<string, number> {
  const counts = new Map<string, number>();
  const visit = (node: SceneNode) => {
    const sounds = node.props["audio.sounds"];
    if (Array.isArray(sounds))
      for (const item of sounds) {
        const name = parseSound(String(item)).bus;
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    node.children.forEach(visit);
  };
  for (const scene of project.scenes) if (scene.root) visit(scene.root);
  return counts;
}

function moveScripts(project: Project, moves: ReadonlyMap<string, string>): Project {
  const names = new Set(moves.keys());
  const move = <T extends NodeScript>(script: T): T =>
    countBusRefs(script.program, names)
      ? { ...script, program: renameBusRefs(script.program, moves) }
      : script;
  return {
    ...project,
    ...(project.bases && {
      bases: project.bases.map((b) => ({
        ...b,
        ...(b.scripts && { scripts: b.scripts.map(move) }),
      })),
    }),
    ...(project.files && { files: project.files.map(move) }),
  };
}

/** How many script blocks name this bus in text. */
export function scriptsOnBus(project: Project, name: string): number {
  const names = new Set([name]);
  let count = 0;
  for (const base of project.bases ?? [])
    for (const s of base.scripts ?? []) count += countBusRefs(s.program, names);
  for (const file of project.files ?? []) count += countBusRefs(file.program, names);
  return count;
}

function moveSounds(project: Project, moves: ReadonlyMap<string, string>): Project {
  const move = (node: SceneNode): SceneNode => {
    const children = node.children.map(move);
    const sounds = node.props["audio.sounds"];
    const next = Array.isArray(sounds)
      ? sounds.map((item) => {
          const sound = parseSound(String(item));
          const to = moves.get(sound.bus);
          return to === undefined ? item : formatSound({ ...sound, bus: to });
        })
      : sounds;
    const changed =
      Array.isArray(sounds) &&
      next !== sounds &&
      sounds.some((v, i) => v !== (next as PropValue[])[i]);
    if (!changed && children.every((c, i) => c === node.children[i])) return node;
    return {
      ...node,
      ...(changed && { props: { ...node.props, "audio.sounds": next } }),
      children,
    };
  };
  return {
    ...project,
    scenes: project.scenes.map((s) => {
      const root = s.root && move(s.root);
      return root === s.root ? s : { ...s, root };
    }),
  };
}

/**
 * The project after its bus list changes from `before` to `after`: a renamed bus takes its sounds,
 * the buses playing into it and the scripts naming it along, and a removed bus's go to Master.
 */
export function editBuses(
  project: Project,
  before: readonly Bus[],
  edited: readonly PropValue[],
): { project: Project; buses: string[] } {
  const after = edited.map(parseBus);
  const moves = new Map<string, string>();
  if (after.length === before.length)
    before.forEach((b, i) => {
      const to = after[i]!.name;
      if (b.name !== MASTER && to && to !== b.name && !before.some((o) => o.name === to))
        moves.set(b.name, to);
    });
  const names = new Set(after.map((b) => b.name));
  for (const b of before) if (!moves.has(b.name) && !names.has(b.name)) moves.set(b.name, MASTER);
  const renamed = after.map((b) => ({ ...b, output: moves.get(b.output) ?? b.output }));
  const buses = projectBuses({ buses: renamed.map(formatBus) }).map(formatBus);
  return { project: moves.size ? moveScripts(moveSounds(project, moves), moves) : project, buses };
}
