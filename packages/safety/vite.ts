import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lessonsDir } from "../../scripts/lessons/find.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const studio = join(root, "apps/studio");
const privateDir = join(lessonsDir, "src/safety");
const tests = join(lessonsDir, "tests/safety/");

/** Files with a simple public version, and the private one that our own servers use. */
const SWAPPED = new Map(
  [
    ["packages/safety/src/text.ts", "text.ts"],
    ["apps/studio/src/cloud/freeChat.ts", "freeChat.ts"],
    ["apps/studio/src/cloud/reportWeight.ts", "reportWeight.ts"],
  ].map(([open, own]) => [join(root, open!), join(privateDir, own!)]),
);
const OPEN = new Map(Array.from(SWAPPED, ([open, own]) => [own, open]));
const NAMES = /(^|\/)(?:text|freeChat|reportWeight)(?:\.ts)?$/;

/** Whether the private repository with our own checks is beside this one. */
export const hasOwnSafety = [...SWAPPED.values()].every((file) => existsSync(file));

/** Uses our own checks where they are. For servers and tests: no browser gets either version. */
export const ownSafety = () => ({
  name: "sprocket:own-safety",
  enforce: "pre" as const,
  async resolveId(
    this: { resolve(id: string, from?: string, how?: object): Promise<{ id: string } | null> },
    id: string,
    from?: string,
  ) {
    if (!hasOwnSafety) return null;
    // What a private file imports is found from the public file's place, where the packages are.
    const open = from && OPEN.get(from.split("?")[0]!);
    if (open) {
      if (id.startsWith("./")) return join(privateDir, id);
      const asked = id.startsWith("@studio/") ? join(studio, id.slice("@studio/".length)) : id;
      return this.resolve(asked, join(dirname(open), "own.ts"), { skipSelf: true });
    }
    // Its tests use the studio's packages too.
    if (from?.startsWith(tests) && /^(?:void|cloudflare:|fflate|@sprocket\/multiplayer)/.test(id))
      return this.resolve(id, join(studio, "tests/own.ts"), { skipSelf: true });
    if (!NAMES.test(id)) return null;
    const found = await this.resolve(id, from, { skipSelf: true });
    return (found && SWAPPED.get(found.id.split("?")[0]!)) ?? null;
  },
});
