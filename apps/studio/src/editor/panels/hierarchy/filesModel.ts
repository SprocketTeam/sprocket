import { createRequest } from "../../../extensions/requests.ts";
import type { FileRow } from "../../../project/folders.ts";

/** Asks the tree to rename a row it just gained (New Script, New Folder, New Scene in the header). */
export const renameRequest = createRequest<{ id: string; seq: number } | null>(null);
let seq = 0;
export const renameNew = (id: string | undefined) => id && renameRequest.set({ id, seq: ++seq });

export function nameOf(row: FileRow) {
  switch (row.kind) {
    case "folder":
      return row.folder.name;
    case "scene":
    case "sceneRoot":
    case "builtIn":
      return row.scene.name;
    case "file":
      return `${row.file.name}.ts`;
    case "style":
      return row.style.name;
    case "image":
    case "sound":
    case "font":
      return row.asset.name;
    case "bases":
      return "bases";
    case "base":
      return row.base.type;
    case "baseScript":
      return `${row.script.name}.ts`;
    case "manifest":
      return "sprocket.json";
  }
}

export const isHidden = (row: FileRow) =>
  row.kind === "bases" ||
  row.kind === "builtIn" ||
  row.kind === "base" ||
  row.kind === "baseScript" ||
  row.kind === "manifest";

export const opens = (row: FileRow): row is FileRow & { open: boolean } => "open" in row;

export const ROW =
  "group relative flex h-6 w-full cursor-default select-none items-center gap-1.5 pr-2 text-[12px] outline-none focus-visible:outline-solid focus-visible:outline-1 focus-visible:-outline-offset-1";

export const isAssetRow = (row: FileRow) =>
  row.kind === "image" || row.kind === "sound" || row.kind === "font";

export const isSceneRow = (row: FileRow): row is FileRow & { kind: "scene" | "builtIn" } =>
  row.kind === "scene" || row.kind === "builtIn";

export const isItem = (row: FileRow) =>
  row.kind === "folder" ||
  row.kind === "scene" ||
  row.kind === "file" ||
  row.kind === "style" ||
  isAssetRow(row);
