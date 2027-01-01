import { isDesktop } from "../desktop/platform.ts";

export interface SaveFile {
  name: string;
  contents: string | Uint8Array<ArrayBuffer>;
  /** Like text/html. */
  mime: string;
  /** Like html, without the dot. */
  extension: string;
  /** What the save dialog calls it, like "HTML page". */
  kind: string;
}

/** Saves where the user picks, or downloads without a picker. Returns the file name, or nothing if cancelled. */
export async function saveFile({ name, contents, mime, extension, kind }: SaveFile) {
  if (isDesktop()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const picked = await save({
      defaultPath: name,
      filters: [{ name: kind, extensions: [extension] }],
    });
    if (!picked) return;
    const path = picked.endsWith(`.${extension}`) ? picked : `${picked}.${extension}`;
    const { writeFile } = await import("@tauri-apps/plugin-fs");
    await writeFile(
      path,
      typeof contents === "string" ? new TextEncoder().encode(contents) : contents,
    );
    return path.split(/[\\/]/).pop() ?? path;
  }
  const blob = new Blob([contents], { type: mime });
  const picker = globalThis.showSaveFilePicker;
  if (!picker) return download(blob, name);
  try {
    const handle = await picker({
      suggestedName: name,
      types: [{ description: kind, accept: { [mime]: [`.${extension}`] } }],
    });
    const stream = await handle.createWritable();
    await stream.write(blob);
    await stream.close();
    return handle.name;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    // The browser only opens the picker soon after a click, and the contents can take longer to make.
    if (error instanceof DOMException && error.name === "SecurityError")
      return download(blob, name);
    throw error;
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}

export function safeFileName(name: string, fallback: string) {
  return name.trim().replace(/[\\/:*?"<>|]+/g, "-") || fallback;
}
