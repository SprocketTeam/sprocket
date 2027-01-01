import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const src = fileURLToPath(new URL("../src", import.meta.url));

/** The files a file loads as soon as it's loaded, without types. */
function loads(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const found = text.matchAll(/^(?:import|export)\s+(?!type\b)(?:([^;"']*?)\sfrom\s+)?"([^"]+)"/gm);
  return [...found].flatMap(([, names = "", path]) => {
    const listed = /^\{([^}]*)\}$/
      .exec(names.trim())?.[1]
      ?.split(",")
      .filter((n) => n.trim());
    if (listed?.every((name) => name.trim().startsWith("type "))) return [];
    const at = path!.startsWith("#lib/")
      ? join(src, "lib", path!.slice(5))
      : path!.startsWith(".")
        ? join(dirname(file), path!)
        : "";
    return at && existsSync(at) ? [at] : [];
  });
}

// Cloudflare refuses a Worker that loads the sign-up code as it starts: one of its libraries needs a
// polyfill that isn't there yet. Development and the other tests don't notice.
test("the server starts without the sign-up code", () => {
  const start = join(src, "server.ts");
  const from = new Map([[start, ""]]);
  const queue = [start];
  for (let file = queue.shift(); file; file = queue.shift())
    for (const next of loads(file)) {
      if (from.has(next)) continue;
      from.set(next, file);
      queue.push(next);
    }
  const path: string[] = [];
  for (let at = join(src, "lib/server/auth.ts"); from.has(at); at = from.get(at)!)
    path.unshift(relative(src, at));
  expect(from.size).toBeGreaterThan(10);
  expect(path).toEqual([]);
});
