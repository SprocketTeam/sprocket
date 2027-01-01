// Every Remix icon's name and outline, read from the package's text so that none of it is in the
// studio's own bundle. Import this lazily: it's 2 MB.
import source from "../../node_modules/@remixicon/react/index.mjs?raw";

// RiArrowDownSLine is arrow-down-s-line, as Remix Icon's site has it.
const nameOf = (component: string) =>
  component
    .slice(2)
    .replace(/([a-z])([A-Z0-9])/g, "$1-$2")
    .replace(/([0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z])(?=[A-Z])/g, "$1-")
    .toLowerCase();

let set: Map<string, string> | undefined;

/** Outlines by name, in alphabetical order. */
export function iconSet(): ReadonlyMap<string, string> {
  if (set) return set;
  const paths = new Map<string, string>();
  for (const [, id, d] of source.matchAll(
    /([\w$]+)=\(\{color:.*?createElement\("path",\{d:"([^"]+)"/gs,
  ))
    paths.set(id!, d!);
  return (set = new Map(
    [...source.matchAll(/([\w$]+) as (Ri\w+)/g)]
      .flatMap(([, id, name]) => {
        const d = paths.get(id!);
        return d ? [[nameOf(name!), d] as const] : [];
      })
      .sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })),
  ));
}
