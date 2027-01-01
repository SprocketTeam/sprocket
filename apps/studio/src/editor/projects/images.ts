import { pickFiles } from "@sprocket/ui/chrome/file-input";
import {
  checkImages,
  FONT_ACCEPT,
  freeAssetName,
  IMAGE_ACCEPT,
  putAssetBytes,
  SOUND_ACCEPT,
} from "../../project/assets.ts";
import type { Asset } from "../../project/model.ts";
import { store } from "../../project/store.ts";
import { newId } from "../../id";
import { notify } from "../shell/notifications.ts";

/** Adds image, sound, and font files to the open project; says why any were left out. */
export async function uploadImages(files: File[], folder?: string): Promise<Asset[]> {
  if (!files.length) return [];
  const { workspace, project } = store.state;
  const { ok, problems } = checkImages(files, project);
  const taken = (project.assets ?? []).map((a) => a.name);
  const added: Asset[] = [];
  for (const { file, type } of ok) {
    const asset: Asset = {
      id: newId(),
      name: freeAssetName(taken, file.name),
      type,
      size: file.size,
      ...(folder !== undefined && { folder }),
    };
    try {
      await putAssetBytes(workspace, asset.id, new Blob([file], { type }));
    } catch {
      problems.push(`${file.name} couldn't be stored in this browser.`);
      continue;
    }
    taken.push(asset.name);
    added.push(asset);
  }
  if (store.state.workspace === workspace) store.addAssets(added);
  if (problems.length)
    notify({
      title: problems.length === 1 ? "Couldn't add a file" : "Couldn't add some files",
      detail: problems.join("\n"),
      kind: "error",
    });
  return added;
}

export async function pickImages(folder?: string): Promise<Asset[]> {
  const files = await pickFiles({
    accept: `${IMAGE_ACCEPT},${SOUND_ACCEPT},${FONT_ACCEPT}`,
    multiple: true,
  });
  return uploadImages(files, folder);
}
