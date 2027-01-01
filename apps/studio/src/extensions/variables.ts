import { STORAGE_ID } from "@sprocket/lang";
import { allScripts, type Project } from "../project/model.ts";

// Variables an extension keeps (ADR 0043): the saved data tells this hub which keys changed, and
// the host passes them on to the extension that adds their kind. Kept apart from the host so saved
// data doesn't load the whole extension system.

let send: ((kind: string, keys: string[]) => void) | null = null;
let ask: ((kinds: Set<string>) => Promise<void>) | null = null;
const waiting = new Map<string, Set<string>>();

export function connectKept(
  onChange: (kind: string, keys: string[]) => void,
  onRun: (kinds: Set<string>) => Promise<void>,
) {
  send = onChange;
  ask = onRun;
}

/** The kind a saved data key belongs to: `cloud` for `$cloud:Store.tasks`. */
export function kindOfKey(key: string): string | undefined {
  const kind = key.startsWith("$") ? key.slice(1, key.indexOf(":")) : "";
  return kind !== "saved" && STORAGE_ID.test(kind) ? kind : undefined;
}

/** A key of the open project's saved data changed or was removed. */
export function keptChanged(key: string) {
  const kind = kindOfKey(key);
  if (!kind) return;
  const first = !waiting.size;
  waiting.set(kind, (waiting.get(kind) ?? new Set()).add(key));
  // A script setting several in one step sends them together.
  if (first)
    queueMicrotask(() => {
      const changes = [...waiting];
      waiting.clear();
      for (const [k, keys] of changes) send?.(k, [...keys]);
    });
}

/** The kinds a project's variables use, like `cloud`. */
export const keptKinds = (project: Project) =>
  new Set(
    allScripts(project).flatMap(({ script }) =>
      script.program.globals.flatMap((g) => (g.saved && g.storage ? [g.storage] : [])),
    ),
  );

/** Before Run: what the extensions keeping its variables need first, like newer values. */
export async function beforeRun(project: Project): Promise<void> {
  const kinds = keptKinds(project);
  if (kinds.size) await ask?.(kinds);
}
