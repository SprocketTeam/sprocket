import {
  assetsOf,
  extensionOf,
  freeAssetName,
  getAssetBytes,
  putAssetBytes,
} from "../../../project/assets.ts";
import { newId } from "../../../id";
import type { Asset } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";

export async function duplicateAsset(asset: Asset) {
  const { workspace, project } = store.state;
  const blob = await getAssetBytes(workspace, asset.id);
  if (!blob) return;
  const copy: Asset = {
    ...asset,
    id: newId(),
    name: freeAssetName(
      assetsOf(project).map((a) => a.name),
      asset.name,
    ),
  };
  await putAssetBytes(workspace, copy.id, blob);
  if (store.state.workspace === workspace) store.addAssets([copy]);
}

export async function downloadAsset(asset: Asset) {
  const blob = await getAssetBytes(store.state.workspace, asset.id);
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const ext = `.${extensionOf(asset.type)}`;
  const name = asset.name.toLowerCase().endsWith(ext) ? asset.name : asset.name + ext;
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
