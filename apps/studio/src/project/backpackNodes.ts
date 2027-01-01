import { notify } from "../editor/shell/notifications.ts";
import { newId } from "../id";
import { assetIdOf, assetRef, assetsOf, getAssetBytes, putAssetBytes } from "./assets.ts";
import {
  addToBackpack,
  BACKPACK_FULL,
  getBackpack,
  isNodeItem,
  type BackpackImage,
  type NodeItem,
} from "./backpackStore.ts";
import { withDefaults } from "./migrate.ts";
import {
  filesInTree,
  findFile,
  locateNode,
  type Asset,
  type Project,
  type SceneNode,
} from "./model.ts";
import { store } from "./store.ts";
import { stylesInTree } from "./styles.ts";

export const BACKPACK_DRAG_TYPE = "application/x-sprocket-backpack";
/** A node dragged from the Scene tree, so a Backpack can take it. */
export const NODE_DRAG_TYPE = "application/x-sprocket-node";

/** The ids of the images a node and everything under it show. */
export function imageIdsIn(node: SceneNode, into = new Set<string>()) {
  for (const value of Object.values(node.props)) {
    const id = assetIdOf(value);
    if (id) into.add(id);
  }
  for (const child of node.children) imageIdsIn(child, into);
  return into;
}

/** The tree with each `asset:<old>` prop pointing at `ids[old]` instead. */
export function rewriteImageRefs(node: SceneNode, ids: Record<string, string>): SceneNode {
  const props = Object.fromEntries(
    Object.entries(node.props).map(([key, value]) => {
      const id = assetIdOf(value);
      return [key, id && ids[id] ? assetRef(ids[id]) : value];
    }),
  );
  return { ...node, props, children: node.children.map((c) => rewriteImageRefs(c, ids)) };
}

export async function blobToDataUrl(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(binary)}`;
}

export function dataUrlToBlob(dataUrl: string, type: string) {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

export async function packNode(
  project: Project,
  node: SceneNode,
  readBytes: (assetId: string) => Promise<Blob | undefined>,
): Promise<NodeItem> {
  const images: Record<string, BackpackImage> = {};
  for (const id of imageIdsIn(node)) {
    const asset = assetsOf(project).find((a) => a.id === id);
    const blob = asset && (await readBytes(id));
    if (asset && blob)
      images[id] = {
        name: asset.name,
        type: asset.type,
        dataUrl: await blobToDataUrl(new Blob([blob], { type: asset.type })),
      };
  }
  const scripts = [...filesInTree(project, node)].flatMap((id) => findFile(project, id) ?? []);
  const styles = stylesInTree(project, node);
  return {
    id: newId(),
    name: node.name,
    kind: "node",
    savedAt: Date.now(),
    node,
    images,
    ...(scripts.length && { scripts }),
    ...(styles.length && { styles }),
  };
}

export interface UnpackedNode {
  tree: SceneNode;
  added: { asset: Asset; blob: Blob }[];
}

/** The node's tree pointed at this project's images: ones it already has, or new ones to add. */
export function unpackNode(project: Project, item: NodeItem): UnpackedNode {
  const ids: Record<string, string> = {};
  const added: UnpackedNode["added"] = [];
  for (const [oldId, image] of Object.entries(item.images)) {
    const blob = dataUrlToBlob(image.dataUrl, image.type);
    const same = [...assetsOf(project), ...added.map((a) => a.asset)].find(
      (a) => a.name === image.name && a.size === blob.size,
    );
    if (same) {
      ids[oldId] = same.id;
      continue;
    }
    const asset: Asset = { id: newId(), name: image.name, type: image.type, size: blob.size };
    ids[oldId] = asset.id;
    added.push({ asset, blob });
  }
  return { tree: rewriteImageRefs(withDefaults(item.node), ids), added };
}

export async function saveNodeToBackpack(nodeId: string) {
  const { workspace, project } = store.state;
  const found = locateNode(project, nodeId);
  if (!found) return false;
  const item = await packNode(project, found.node, (id) => getAssetBytes(workspace, id));
  if (!addToBackpack(item)) {
    notify({ ...BACKPACK_FULL, kind: "warning" });
    return false;
  }
  notify({ title: `Saved ${item.name} to the Backpack`, kind: "info" });
  return true;
}

async function unpackInto(itemId: string) {
  const item = getBackpack().find((i) => i.id === itemId);
  if (!item || !isNodeItem(item)) return undefined;
  const { workspace, project } = store.state;
  const { tree, added } = unpackNode(project, item);
  for (const { asset, blob } of added) await putAssetBytes(workspace, asset.id, blob);
  if (store.state.workspace !== workspace) return undefined;
  store.addAssets(added.map((a) => a.asset));
  return { item, tree };
}

/** Adds a copy of a node from the Backpack into the scene, bringing its images along. */
export async function addFromBackpack(itemId: string, parentId?: string) {
  const unpacked = await unpackInto(itemId);
  if (!unpacked) return undefined;
  const { scripts, styles } = unpacked.item;
  return store.insertNode(unpacked.tree, parentId, scripts, styles);
}

/** Copies a node from the Backpack into this project as a prefab. */
export async function addPrefabFromBackpack(itemId: string) {
  const unpacked = await unpackInto(itemId);
  if (!unpacked) return undefined;
  const { name, scripts, styles } = unpacked.item;
  return store.addPrefab(unpacked.tree, name, scripts, styles);
}
