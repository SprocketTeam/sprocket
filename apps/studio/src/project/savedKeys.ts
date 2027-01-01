import { savedKey } from "@sprocket/lang";
import { allScripts, type Project } from "./model.ts";

const cache = new WeakMap<Project, Map<string, string>>();

/** Each saved variable's storage key, by script id and the variable's `let` id. */
export function savedKeysOf(project: Project): Map<string, string> {
  const hit = cache.get(project);
  if (hit) return hit;
  const keys = new Map<string, string>();
  for (const { script } of allScripts(project))
    for (const g of script.program.globals)
      if (g.saved) keys.set(`${script.id}/${g.id}`, savedKey(g.name, script.name, g.storage));
  cache.set(project, keys);
  return keys;
}

/** Keys whose variable or script was renamed between two versions of a project: `[from, to]`. */
export function movedSavedKeys(before: Project, after: Project): [string, string][] {
  const old = savedKeysOf(before);
  const moves: [string, string][] = [];
  for (const [id, key] of savedKeysOf(after)) {
    const was = old.get(id);
    if (was !== undefined && was !== key) moves.push([was, key]);
  }
  return moves;
}
