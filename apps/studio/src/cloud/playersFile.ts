import { strFromU8, unzipSync } from "fflate";
import { fromFile, ProjectFileError, toFile, UNPACKED_LIMITS } from "../project/files.ts";
import { SCRIPT_SUFFIX } from "../project/git/tree.ts";
import { emptyProgram, type Project, type ScriptFile } from "../project/model.ts";

/** Whether anything in the file could hold a server script's code, without unpacking its assets. */
function mayHaveServerCode(bytes: Uint8Array): boolean {
  let left = UNPACKED_LIMITS.text;
  let more = false;
  const scripts = unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      // Older versions of the project, which sharing never sends.
      if (name === "timeline.json") more = true;
      return name.endsWith(SCRIPT_SUFFIX) && (left -= originalSize) >= 0;
    },
  });
  return (
    more ||
    left < 0 ||
    Object.values(scripts).some((data) => {
      const script = JSON.parse(strFromU8(data)) as { server?: unknown } | null;
      return !!script?.server;
    })
  );
}

// Only these fields, so a new one that holds code doesn't slip through.
const nameOnly = ({ id, name, folder }: ScriptFile): ScriptFile => ({
  id,
  name,
  program: emptyProgram(),
  ...(folder && { folder }),
  server: true,
});

export const withoutServerCode = (project: Project): Project => ({
  ...project,
  ...(project.files && {
    files: project.files.map((file) => (file.server ? nameOnly(file) : file)),
  }),
});

/**
 * A shared file as players get it when its owner doesn't show the blocks: its Run on Server scripts
 * have no code in them. Null when the file can't be read, because nobody knows what it holds.
 */
export function playersFile(file: ArrayBuffer): ArrayBuffer | null {
  const bytes = new Uint8Array(file);
  try {
    if (!mayHaveServerCode(bytes)) return file;
    const { project, files } = fromFile(bytes, "This project");
    return toFile(withoutServerCode(project), files).buffer;
  } catch (error) {
    if (!(error instanceof ProjectFileError)) console.error("Couldn't read a shared file.", error);
    return null;
  }
}
