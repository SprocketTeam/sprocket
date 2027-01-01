import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { lessonsDir } from "./lessons/find.ts";

// The changelog is in the private repository, and a version's part of it is its release on GitHub.
// `vpx scripts/changelog.ts 1.0.1` prints that part.

const file = join(lessonsDir, "CHANGELOG.md");

/** What changed in a version, without its heading. */
export function notesFor(version: string): string | undefined {
  if (!existsSync(file)) return undefined;
  const [, ...versions] = readFileSync(file, "utf8").split(/^## /m);
  const found = versions.find((part) => part.split("\n", 1)[0]!.trim() === version);
  return found?.slice(found.indexOf("\n")).trim() || undefined;
}

/** The newest version in the changelog. */
export function nextVersion(): string | undefined {
  if (!existsSync(file)) return undefined;
  return /^## (\S+)/m.exec(readFileSync(file, "utf8"))?.[1];
}

if (import.meta.main) {
  const notes = notesFor(process.argv[2] ?? "");
  if (!notes) {
    console.error(`${file} says nothing about ${process.argv[2] ?? "no version"}.`);
    process.exit(1);
  }
  console.log(notes);
}
