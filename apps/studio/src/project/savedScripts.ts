import { useSyncExternalStore } from "react";
import type { Program } from "@sprocket/lang";
import { getSetting, useSetting, type SettingValues } from "../settings.ts";
import type { ProjectEntry } from "./files.ts";
import { kept } from "../hot.ts";
import { isLessonWorkspace } from "./lessonWorkspace.ts";
import { setItemMakingRoom } from "./storageRoom.ts";
import { allScripts, updateScript, type NodeScript, type Project } from "./model.ts";

// What each script was when the project was last saved (or opened), so a tab can say whether
// its own script changed since. Fingerprints, not copies, to stay small.
const key = (workspace: string) => `sprocket:saved-scripts:${workspace}`;
type Counts = SettingValues["files.unsaved"];

// Sorted keys: a program parsed back from TypeScript or migrated lists them in another order.
function hashOf(value: unknown): string {
  const text = JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
  // FNV-1a: enough to tell a changed script from an unchanged one.
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return `${text.length}:${(hash >>> 0).toString(36)}`;
}

function memo<K extends object>(make: (from: K) => string) {
  const made = new WeakMap<K, string>();
  return (from: K) => {
    let print = made.get(from);
    if (print === undefined) made.set(from, (print = make(from)));
    return print;
  };
}

// Without block ids, which the canvas can hand out again; a comment goes with its block instead.
function withoutIds(
  value: unknown,
  notes: Record<string, string>,
  extensionFields = false,
): unknown {
  if (Array.isArray(value)) return value.map((v) => withoutIds(v, notes));
  if (!value || typeof value !== "object") return value;
  const { id, ...rest } = value as Record<string, unknown>;
  const note = typeof id === "string" && !extensionFields ? notes[id] : undefined;
  return {
    ...Object.fromEntries(
      Object.entries(rest).map(([k, v]) => [k, withoutIds(v, notes, k === "fields")]),
    ),
    ...(extensionFields && id !== undefined && { id }),
    ...(note !== undefined && { $note: note }),
  };
}

const programPrint = memo((program: Program) => {
  const { notes = {}, noteViews: _, comments, ...code } = program;
  const print = withoutIds(code, notes);
  return hashOf(comments ? [print, Object.values(comments)] : print);
});

/** Whether two programs are the same code, whatever ids their blocks have. */
export const sameProgram = (a: Program, b: Program) => programPrint(a) === programPrint(b);

const codePrint = memo((s: NodeScript) =>
  hashOf([s.name, programPrint(s.program), s.draft?.text ?? null]),
);
const placesPrint = memo((s: NodeScript) => hashOf([s.layout ?? {}, s.program.noteViews ?? {}]));
const fingerprint = (script: NodeScript) => `${codePrint(script)} ${placesPrint(script)}`;

// Before December 2026 a print was one hash of the code and positions together.
const oldPrint = memo((s: NodeScript) =>
  hashOf([s.name, s.program, s.layout ?? {}, s.draft?.text ?? null]),
);

function matches(print: string | undefined, script: NodeScript, counts: Counts): boolean {
  if (!print) return false;
  const [code, places] = print.split(" ");
  if (places === undefined) return print === oldPrint(script);
  return code === codePrint(script) && (counts === "code" || places === placesPrint(script));
}

/** Whether two versions of a project differ in nothing but where their blocks are. */
export function sameCode(a: Project, b: Project): boolean {
  if (a === b) return true;
  const bare = (script: NodeScript) => ({
    ...script,
    layout: undefined,
    program: codePrint(script),
  });
  const plain = (p: Project): Record<string, unknown> => ({
    ...p,
    files: p.files?.map(bare),
    bases: p.bases?.map((base) => ({ ...base, scripts: base.scripts?.map(bare) })),
  });
  const [before, after] = [plain(a), plain(b)];
  return Object.keys({ ...before, ...after }).every(
    (k) =>
      a[k as keyof Project] === b[k as keyof Project] ||
      JSON.stringify(before[k]) === JSON.stringify(after[k]),
  );
}

/** Whether a project in the list has changes that need a save. */
export const projectUnsaved = (
  entry: ProjectEntry | undefined,
  counts: Counts = getSetting("files.unsaved"),
): boolean => !!entry && (!!entry.unsaved || (counts === "positions" && !!entry.moved));

const shared = kept(import.meta.hot, "shared", () => ({
  version: 0,
  listeners: new Set<() => void>(),
  // What the project file holds, kept to write one file's save without the others' changes.
  snapshots: new Map<string, Project>(),
  prints: new Map<string, Record<string, string>>(),
}));
const { listeners, snapshots } = shared;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getVersion = () => shared.version;

/** `only` records just that script as saved; the others keep their last saved state. */
export function recordSaved(workspace: string, project: Project, only?: string) {
  const prints = Object.fromEntries(
    allScripts(project).map(({ script }) => [script.id, fingerprint(script)]),
  );
  const before = only ? savedPrints(workspace) : undefined;
  const saved =
    only && before ? { ...before, ...(only in prints && { [only]: prints[only] }) } : prints;
  snapshots.set(workspace, project);
  setPrints(workspace, saved);
}

/** Counts this script, as it is now, as saved. */
export function adoptSaved(workspace: string, script: NodeScript) {
  const saved = savedPrints(workspace);
  if (!saved) return;
  const snapshot = snapshots.get(workspace);
  if (snapshot)
    snapshots.set(
      workspace,
      updateScript(snapshot, script.id, () => script),
    );
  setPrints(workspace, { ...saved, [script.id]: fingerprint(script) });
}

function setPrints(workspace: string, prints: Record<string, string>) {
  // A lesson saves by itself, so none of its scripts wait for a save.
  if (isLessonWorkspace(workspace)) return;
  shared.prints.set(workspace, prints);
  try {
    setItemMakingRoom(key(workspace), JSON.stringify(prints), workspace);
  } catch {
    // They last until the page closes.
  }
  shared.version++;
  for (const listener of listeners) listener();
}

/** The project got its id after it was saved, so the next file save keeps it. */
export function adoptProjectId(workspace: string, id: string) {
  const saved = snapshots.get(workspace);
  if (saved) snapshots.set(workspace, { ...saved, id });
}

/** The script as the project file last had it, when that is known. */
export function savedScript(workspace: string, scriptId: string): NodeScript | undefined {
  const saved = snapshots.get(workspace);
  return saved && allScripts(saved).find((ref) => ref.script.id === scriptId)?.script;
}

/** The saved project with only this script brought up to date, or undefined when that isn't known
 * (a project reopened with unsaved changes, or a script that isn't in the saved one yet). */
export function projectWithSavedScript(
  workspace: string,
  current: Project,
  scriptId: string,
): Project | undefined {
  const saved = snapshots.get(workspace);
  const script = allScripts(current).find((ref) => ref.script.id === scriptId)?.script;
  if (!saved || !script || !allScripts(saved).some((ref) => ref.script.id === scriptId)) return;
  return updateScript(saved, scriptId, () => script);
}

function savedPrints(workspace: string): Record<string, string> | undefined {
  const known = shared.prints.get(workspace);
  if (known) return known;
  try {
    const raw = localStorage.getItem(key(workspace));
    if (!raw) return undefined;
    const prints = JSON.parse(raw) as Record<string, string>;
    shared.prints.set(workspace, prints);
    return prints;
  } catch {
    return undefined;
  }
}

/** Whether this script differs from how it was last saved; undefined when nothing was recorded. */
export function scriptUnsaved(
  workspace: string,
  script: NodeScript,
  // Only read by React, which works this out again when it changes.
  _version = shared.version,
  counts: Counts = getSetting("files.unsaved"),
): boolean | undefined {
  const saved = savedPrints(workspace);
  return saved ? !matches(saved[script.id], script, counts) : undefined;
}

export function useScriptUnsaved(workspace: string, script: NodeScript | undefined): boolean {
  const at = useSyncExternalStore(subscribe, getVersion, getVersion);
  const counts = useSetting("files.unsaved");
  return !!script && scriptUnsaved(workspace, script, at, counts) === true;
}

/** A project never saved counts from how it was when opened; so does one opened with nothing unsaved. */
export function recordOpened(
  workspace: string,
  project: Project,
  entry: Pick<ProjectEntry, "unsaved" | "moved"> = {},
) {
  const prints = savedPrints(workspace);
  if (!prints || (!entry.unsaved && !entry.moved)) return recordSaved(workspace, project);
  const next = { ...prints };
  for (const { script } of allScripts(project)) {
    const print = prints[script.id];
    if (!print) continue;
    const places = print.split(" ")[1];
    if (places === undefined && matches(print, script, "positions"))
      next[script.id] = fingerprint(script);
    // Only blocks moved, so the code is as saved.
    else if (!entry.unsaved && places !== undefined)
      next[script.id] = `${codePrint(script)} ${places}`;
  }
  if (!entry.unsaved) snapshots.set(workspace, project);
  setPrints(workspace, next);
}
