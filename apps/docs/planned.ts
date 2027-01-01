import { readFile } from "node:fs/promises";
import type { Plugin } from "vite";

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const PLANNED_BLOCK = /<Planned\b[^>]*>[\s\S]*?<\/Planned>/g;

/** True when a page's frontmatter marks it `status: planned`. */
export function isPlanned(source: string) {
  const front = FRONTMATTER.exec(source)?.[1] ?? "";
  return /^status:\s*["']?planned["']?\s*$/m.test(front);
}

/**
 * Leaves what isn't built yet out of the production build: a planned page keeps only its
 * frontmatter (the loader then drops it), and a `<Planned>` section inside a ready page goes.
 * `vp dev` keeps both, so localhost shows everything.
 */
export function stripPlanned(source: string) {
  if (isPlanned(source)) return FRONTMATTER.exec(source)?.[0] ?? "";
  return source.replace(PLANNED_BLOCK, "");
}

export function plannedPages(): Plugin {
  return {
    name: "sprocket:planned-pages",
    apply: "build",
    enforce: "pre",
    // Loading the stripped text, rather than transforming it, keeps the original out of source maps too.
    load: {
      filter: { id: /\.mdx?(\?|$)/ },
      async handler(id) {
        const file = id.split("?", 1)[0]!;
        const code = await readFile(file, "utf8");
        const next = stripPlanned(code);
        return next === code ? null : next;
      },
    },
  };
}
