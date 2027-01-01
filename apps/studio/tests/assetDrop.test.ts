import { describe, expect, test } from "vite-plus/test";
import { takesAssets, withAsset, withAssets } from "../src/project/assetDrop.ts";
import { assetRef } from "../src/project/assets.ts";
import { sampleProject } from "../src/project/sample.ts";
import { store } from "../src/project/store.ts";
import { modifiersOf, createNode, type Asset } from "../src/project/model.ts";
import { parseSound } from "../src/project/sounds.ts";

const image: Asset = { id: "img1", name: "hero.png", type: "image/png", size: 1 };
const sound: Asset = { id: "snd1", name: "jump.wav", type: "audio/wav", size: 1 };

describe("dropping an asset on a node", () => {
  test("an image becomes a Sprite's picture", () => {
    const next = withAsset(createNode("Sprite", "Player"), image);
    expect(next?.props.image).toBe(assetRef("img1"));
  });

  test("an image becomes an Animation's next frame", () => {
    const node = createNode("Animation", "run");
    const once = withAsset(node, image)!;
    expect(withAsset(once, image)?.props.frames).toEqual([assetRef("img1"), assetRef("img1")]);
  });

  test("a sound adds Audio and names the sound after its file", () => {
    const next = withAsset(createNode("Sprite", "Player"), sound)!;
    expect(modifiersOf(next)).toContain("Audio");
    const again = withAsset(next, sound)!;
    const names = (again.props["audio.sounds"] as string[]).map((s) => parseSound(s).name);
    expect(names).toEqual(["jump", "jump2"]);
    expect(parseSound((again.props["audio.sounds"] as string[])[0]!).sound).toBe(assetRef("snd1"));
  });

  test("a section only takes what belongs to it", () => {
    const node = createNode("Sprite", "Player");
    expect(withAsset(node, sound, "Sprite")).toBeNull();
    expect(withAsset(node, image, "Audio")).toBeNull();
    expect(takesAssets(node, "Node2D")).toBe(false);
    expect(takesAssets(node, "Sprite")).toBe(true);
  });

  const second: Asset = { ...image, id: "img2", name: "hat.png" };

  test("several images are all an Animation's frames, but only the grabbed one is a Sprite's picture", () => {
    const run = withAssets(createNode("Animation", "run"), [image, second], second);
    expect(run?.props.frames).toEqual([assetRef("img1"), assetRef("img2")]);
    const sprite = withAssets(createNode("Sprite", "Player"), [image, second, sound], second)!;
    expect(sprite.props.image).toBe(assetRef("img2"));
    expect((sprite.props["audio.sounds"] as string[]).map((s) => parseSound(s).name)).toEqual([
      "jump",
    ]);
    expect(withAssets(createNode("Timer", "Clock"), [image], image)).toBeNull();
  });

  test("several images on empty space are a Sprite each, and one undo takes them all back", () => {
    store.openWorkspace("asset-drop-test", () => ({
      ...sampleProject(),
      assets: [image, second, sound],
    }));
    const root = () => store.state.project.scenes[0]!.root!;
    const before = root().children.length;
    expect(store.dropSprites(root().id, ["img1", "snd1", "img2"], { x: 10, y: 20 })).toBe(true);
    const added = root().children.slice(before);
    expect(added.map((n) => [n.type, n.props.image, n.props.x])).toEqual([
      ["Sprite", assetRef("img1"), 10],
      ["Sprite", assetRef("img2"), 30],
    ]);
    for (const entry of store.history.takeUndo())
      if (entry.kind === "project") store.applyHistory(entry, "undo");
    expect(root().children).toHaveLength(before);
    expect(store.dropSprites(root().id, ["snd1"], { x: 0, y: 0 })).toBe(false);
  });
});
