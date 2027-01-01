import { hasRudeWord } from "@sprocket/safety/text";
import { strFromU8, unzipSync } from "fflate";
import { UNPACKED_LIMITS } from "../project/files.ts";
import { MANIFEST } from "../project/git/tree.ts";
import { isRecord } from "../isRecord.ts";

// Server only: the words in a project that someone shares (ADR 0101). Everyone who opens it can read
// its text, its names, and its blocks.

const isText = (path: string) => path.endsWith(".json");
/** Made by the studio, so letters in them mean nothing. */
const NOT_WORDS = new Set(["id", "order", "parent", "folder"]);
const MADE =
  /^(?:#[0-9a-f]{3,8}|(?:asset|data|blob):.*|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/is;

/**
 * A name like `playersHit` or `players.hit` is read as its words, because run together it reads as a
 * rude one. Letters on their own still join up.
 */
const wordsIn = (text: string) =>
  /\s/.test(text)
    ? text
    : text.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").replace(/[._/\\()[\]{}:;,-]+/g, " ");

function firstRude(value: unknown, seen: Set<string>): string | undefined {
  if (typeof value === "string") {
    if (seen.has(value)) return;
    seen.add(value);
    // Sounds, animations, and other lists are kept as JSON in a property.
    if (/^[[{]/.test(value)) {
      try {
        const inside: unknown = JSON.parse(value);
        return firstRude(inside, seen);
      } catch {
        // Ordinary text that starts with a bracket.
      }
    }
    return !MADE.test(value) && hasRudeWord(wordsIn(value)) ? value : undefined;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = firstRude(item, seen);
      if (found !== undefined) return found;
    }
  } else if (isRecord(value))
    for (const [key, item] of Object.entries(value)) {
      if (NOT_WORDS.has(key)) continue;
      const found = firstRude(item, seen);
      if (found !== undefined) return found;
    }
}

/** A file with a word that isn't allowed, and never the word. The project's own settings have no id. */
export interface RudeFile {
  name: string;
  id?: string;
}

const nameOf = (path: string) => {
  if (path === MANIFEST) return "Project Settings";
  const last = path.split("/").at(-1)!;
  return last.endsWith(".blocks.json")
    ? last.replace(/\.blocks\.json$/, ".ts")
    : last.replace(/(?:\.\w+)?\.json$/, "");
};

/** The file that keeps a project from being shared, or nothing. A file that can't be read has nothing to play. */
export function sharedTextProblem(file: ArrayBuffer): RudeFile | undefined {
  let left = UNPACKED_LIMITS.text;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(file), {
      filter: ({ name, originalSize }) => isText(name) && (left -= originalSize) >= 0,
    });
  } catch {
    return;
  }
  const seen = new Set<string>();
  for (const [path, bytes] of Object.entries(files)) {
    let value: unknown;
    try {
      value = JSON.parse(strFromU8(bytes));
    } catch {
      continue;
    }
    const found = firstRude(value, seen);
    if (found === undefined) continue;
    const id = isRecord(value) && typeof value.id === "string" ? value.id : undefined;
    return { name: nameOf(path), ...(id && path !== MANIFEST && { id }) };
  }
}
