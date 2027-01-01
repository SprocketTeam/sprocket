import { describe, expect, test } from "vite-plus/test";
import { assetRef } from "../src/project/assets.ts";
import {
  imageIdsIn,
  packNode,
  rewriteImageRefs,
  unpackNode,
} from "../src/project/backpackNodes.ts";
import {
  createNode,
  findStyle,
  styleFilesOf,
  type Asset,
  type SceneNode,
} from "../src/project/model.ts";
import { store } from "../src/project/store.ts";
import { addStyleFile, bringStyles } from "../src/project/styles.ts";
import { oneScene } from "./project.ts";

const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const cat: Asset = { id: "cat1", name: "cat.png", type: "image/png", size: bytes.length };

function tree() {
  const sprite = createNode("Sprite", "Cat");
  sprite.props.image = assetRef(cat.id);
  const inner = createNode("Sprite", "Inner");
  inner.props.image = assetRef(cat.id);
  const group = createNode("Group2D", "Group");
  group.children = [sprite, inner];
  return group;
}

async function pack() {
  const source = { ...oneScene(tree(), "2d"), assets: [cat] };
  const group = source.scenes[0]!.root!;
  const item = await packNode(source, group, async () => new Blob([bytes], { type: cat.type }));
  return { source, item };
}

const sceneWith = (root: SceneNode) => ({ scenes: oneScene(root).scenes });

describe("backpack nodes", () => {
  test("finds every image a subtree uses once", () => {
    expect([...imageIdsIn(tree())]).toEqual(["cat1"]);
  });

  test("rewrites refs anywhere in the subtree", () => {
    const next = rewriteImageRefs(tree(), { cat1: "new1" });
    expect(next.children.map((c) => c.props.image)).toEqual([assetRef("new1"), assetRef("new1")]);
  });

  test("packs the image bytes with the node", async () => {
    const { item } = await pack();
    expect(item.kind).toBe("node");
    expect(Object.keys(item.images)).toEqual(["cat1"]);
    expect(item.images.cat1!.name).toBe("cat.png");
  });

  test("unpacking into another project adds the image under a fresh id", async () => {
    const { item } = await pack();
    const other = oneScene(null, "2d");
    const { tree: placed, added } = unpackNode(other, item);
    expect(added).toHaveLength(1);
    const asset = added[0]!.asset;
    expect(asset.id).not.toBe("cat1");
    expect(asset).toMatchObject({ name: "cat.png", size: bytes.length, type: "image/png" });
    expect(new Uint8Array(await added[0]!.blob.arrayBuffer())).toEqual(bytes);
    expect(placed.children.map((c) => c.props.image)).toEqual([
      assetRef(asset.id),
      assetRef(asset.id),
    ]);
  });

  test("an image with the same name and size is reused", async () => {
    const { source, item } = await pack();
    const { tree: placed, added } = unpackNode(
      { ...source, assets: [{ ...cat, id: "mine" }] },
      item,
    );
    expect(added).toEqual([]);
    expect(placed.children[0]!.props.image).toBe(assetRef("mine"));
  });

  test("a node without images packs none", async () => {
    const item = await packNode(oneScene(null), createNode("Label", "Hi"), async () => undefined);
    expect(item.images).toEqual({});
  });

  test("a node takes its styles to another project, once, without their node types", async () => {
    const root = createNode("Container", "Main");
    const label = createNode("Label", "Hi");
    root.children = [label];
    const [source, style] = addStyleFile(oneScene(root), {
      name: "Loud",
      props: { fontSize: 40 },
      types: ["Label"],
    });
    label.styles = [style.id];
    const item = await packNode(source, label, async () => undefined);
    expect(item.styles).toEqual([style]);

    const first = bringStyles(oneScene(null), item.node, item.styles);
    const [added] = styleFilesOf(first.project);
    expect(added).toMatchObject({ name: "Loud", props: { fontSize: 40 } });
    expect(added!.types).toBeUndefined();
    expect(first.tree.styles).toEqual([added!.id]);
    const again = bringStyles(first.project, item.node, item.styles);
    expect(styleFilesOf(again.project)).toHaveLength(1);
    expect(bringStyles(source, item.node, item.styles)).toEqual({
      project: source,
      tree: item.node,
    });

    store.openWorkspace("styles-from", () => ({ ...source, ...sceneWith(root) }));
    store.copyNodes([label.id]);
    store.openWorkspace("styles-to", () => oneScene(createNode("Container", "Main")));
    const [pasted] = store.pasteNodes();
    const { project } = store.state;
    const copy = project.scenes[0]!.root!.children.find((c) => c.id === pasted)!;
    expect(findStyle(project, copy.styles![0]!)?.name).toBe("Loud");
  });
});
