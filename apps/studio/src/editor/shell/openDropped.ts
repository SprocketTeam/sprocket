import { installRequest } from "../../extensions/requests.ts";
import { FILE_EXTENSION, openedFile } from "../../project/files.ts";
import { importSettingsFile } from "../../settings/settingsTransferDialogs.ts";
import { openProjectFile } from "../projects/actions.ts";
import { uploadImages } from "../projects/images.ts";
import { showError } from "./notifications.ts";

export type DroppedKind = "project" | "settings" | "extension" | "asset";

export function droppedKind({ name }: { name: string }): DroppedKind {
  const type = name.slice(name.lastIndexOf(".")).toLowerCase();
  if (type === FILE_EXTENSION || type === ".zip") return "project";
  if (type === ".json") return "settings";
  return [".ts", ".mts", ".js", ".mjs"].includes(type) ? "extension" : "asset";
}

/** What dropping files on the window does: assets join this project before another one opens. */
export async function openDropped(files: File[], handles: Map<string, FileSystemFileHandle>) {
  const of = (kind: DroppedKind) => files.filter((file) => droppedKind(file) === kind);
  await uploadImages(of("asset"));
  const [settings] = of("settings");
  if (settings) await importSettingsFile(settings);
  const [extension] = of("extension");
  if (extension)
    try {
      const { prepareFromFile } = await import("../../extensions/installed.ts");
      installRequest.set(await prepareFromFile(extension));
    } catch (error) {
      showError({
        title: "Couldn't import the extension",
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  for (const file of of("project")) await openProjectFile(openedFile(file, handles.get(file.name)));
}
