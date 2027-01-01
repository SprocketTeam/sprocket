import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { hasLessons, lessonsDir } from "./find.ts";

// Stops a commit that has lesson answers in it. It compares what files say with the private lessons,
// so a new name or folder doesn't get around it. `--all` looks at every committed file instead of
// the staged ones: run it before this repository goes anywhere public.

const root = fileURLToPath(new URL("../../", import.meta.url));
const LIMIT = 4;
const all = process.argv.includes("--all");

const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 30 });

/** Lines that say something: long enough that two files don't share them by chance. */
const lines = (text: string) =>
  new Set(
    text
      .split("\n")
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter((line) => line.length >= 32 && !/^(import|export|\/\/|} from)/.test(line)),
  );

if (!hasLessons) {
  // Without the private repository there is nothing to copy from.
  if (all) {
    console.error(`No lessons at ${lessonsDir}, so there is nothing to compare with.`);
    process.exit(1);
  }
  process.exit(0);
}

const secret = new Set<string>();
for (const folder of ["src/lessons", "tests"])
  for (const name of readdirSync(join(lessonsDir, folder)))
    if (name.endsWith(".ts"))
      for (const line of lines(readFileSync(join(lessonsDir, folder, name), "utf8")))
        secret.add(line);

const listed = all
  ? git("ls-files", "-z")
  : git("diff", "--cached", "--name-only", "--diff-filter=d", "-z");
const paths = listed
  .split("\0")
  .filter((path) => /\.(c|m)?[jt]sx?$|\.(json|mdx?|sql|txt|html|sprocket|snap)$/.test(path));

// All files at once: a git process for each one takes minutes.
const copies = mkdtempSync(join(tmpdir(), "sprocket-check-"));
process.on("exit", () => rmSync(copies, { recursive: true, force: true }));
if (paths.length) {
  const input = paths.join("\0");
  execFileSync("git", ["checkout-index", "-z", "--stdin", `--prefix=${copies}/`], {
    cwd: root,
    input,
  });
}

const found: string[] = [];
for (const path of paths) {
  const shared = [...lines(readFileSync(join(copies, path), "utf8"))].filter((line) =>
    secret.has(line),
  );
  if (shared.length >= LIMIT)
    found.push(`${path} (${shared.length} lines)\n    ${shared.slice(0, 3).join("\n    ")}`);
}

if (found.length) {
  console.error(
    `Lesson answers belong in the private lessons repository (${lessonsDir}). These files have them:\n  ${found.join("\n  ")}`,
  );
  process.exit(1);
}
if (all) console.log(`No lesson answers in ${paths.length} files.`);
