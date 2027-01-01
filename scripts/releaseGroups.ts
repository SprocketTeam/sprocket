export interface Change {
  state: string;
  path: string;
}

/** Changes by the part of the repository they're in: an app, a package, or a top folder. */
export function groupChanges(changes: Change[]): [area: string, changes: Change[]][] {
  const groups = new Map<string, Change[]>();
  for (const change of changes) {
    const folders = change.path.split("/").slice(0, -1);
    const depth = folders[0] === "apps" || folders[0] === "packages" ? 2 : 1;
    const area = folders.slice(0, depth).join("/") || "top level";
    groups.set(area, [...(groups.get(area) ?? []), change]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}
