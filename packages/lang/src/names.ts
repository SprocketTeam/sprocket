/** A name the learner types may hold single spaces; in text a space is `_`. */
export const codeName = (name: string): string => name.replaceAll(" ", "_");

/** Letters, digits, `_` and single inner spaces, not starting with a digit. */
export const NAME = /^[A-Za-z_][A-Za-z0-9_]*(?: [A-Za-z0-9_]+)*$/;

/** `Mod+S` → `ModS`, `pressed` → `Pressed`: a key or name as part of a method name. */
export function identifierOf(text: string): string {
  return text
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join("");
}

/** What a name entered in a dialog is kept as: trimmed, runs of spaces made one. */
export const tidyName = (name: string): string => name.trim().replace(/\s+/g, " ");

export const nameCollides = (names: Iterable<string>, name: string): boolean => {
  const code = codeName(name);
  for (const other of names) if (codeName(other) === code) return true;
  return false;
};

const NAME_FIELDS = new Set(["name", "item", "className", "extends"]);

/** A copy of a tree with every name field mapped; ids and everything else are kept. */
export function mapNames<T>(
  tree: T,
  map: (name: string, node: Record<string, unknown>) => string,
  copied?: (from: object, to: object) => void,
): T {
  if (Array.isArray(tree)) return tree.map((x) => mapNames(x, map, copied)) as T;
  if (tree === null || typeof tree !== "object") return tree;
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(tree)) {
    copy[key] =
      typeof value === "string" && NAME_FIELDS.has(key)
        ? map(value, tree as Record<string, unknown>)
        : mapNames(value, map, copied);
  }
  copied?.(tree, copy);
  return copy as T;
}

/** Every name in a tree that holds a space. */
export function spacedNames(tree: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(tree)) tree.forEach((x) => spacedNames(x, found));
  else if (tree && typeof tree === "object") {
    for (const [key, value] of Object.entries(tree)) {
      if (typeof value === "string") {
        if (NAME_FIELDS.has(key) && value.includes(" ")) found.add(value);
      } else spacedNames(value, found);
    }
  }
  return found;
}
