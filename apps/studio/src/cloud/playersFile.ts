import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { UNPACKED_LIMITS } from "../project/files.ts";
import { isProjectFile, isSafePath, kindOfPath } from "../project/git/tree.ts";
import { fromJson, toJson } from "../project/json.ts";
import { emptyProgram, type ScriptFile } from "../project/model.ts";
import { writeZip, zipEntries } from "./zipEntries.ts";

type StoredScript = ScriptFile & { order?: string };

// Only these fields, so a new one that holds code doesn't slip through.
const nameOnly = ({ id, name, folder, order }: StoredScript): StoredScript => ({
  id,
  name,
  program: emptyProgram(),
  ...(folder && { folder }),
  ...(order && { order }),
  server: true,
});

/** The scripts that hold a server script's code, by path, with the code taken out. */
function withoutCode(bytes: Uint8Array): Record<string, Uint8Array> {
  let left = UNPACKED_LIMITS.text;
  const scripts = unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      const kind = kindOfPath(name);
      if (kind !== "script" && kind !== "baseScript") return false;
      if ((left -= originalSize) < 0) throw new Error("Its scripts are too big.");
      return true;
    },
  });
  return Object.fromEntries(
    Object.entries(scripts).flatMap(([path, data]) => {
      const script = fromJson<StoredScript | null>(strFromU8(data));
      return script?.server ? [[path, strToU8(toJson(nameOnly(script)))]] : [];
    }),
  );
}

/**
 * A shared file as players get it when its owner doesn't show the blocks: its Run on Server scripts
 * have no code in them. Null when the file can't be read, because nobody knows what it holds.
 *
 * In parts of the file it was given, because a Worker has no memory for a second copy of 50 MB.
 */
export function playersFile(file: ArrayBuffer): Uint8Array<ArrayBuffer>[] | null {
  const bytes = new Uint8Array(file);
  try {
    const entries = zipEntries(bytes);
    const changed = withoutCode(bytes);
    // Anything else, such as older versions of the project, could hold the code too.
    const kept = entries.filter(({ name }) => isProjectFile(name) && isSafePath(name));
    return writeZip([
      ...kept.filter(({ name }) => !(name in changed)),
      ...zipEntries(zipSync(changed) as Uint8Array<ArrayBuffer>),
    ]);
  } catch (error) {
    console.error("Couldn't read a shared file.", error);
    return null;
  }
}
