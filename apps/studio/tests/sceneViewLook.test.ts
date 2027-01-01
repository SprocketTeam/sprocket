import { describe, expect, test } from "vite-plus/test";
import { lookOf, toWorld, viewOf } from "../src/editor/scene/viewMath.ts";
import { previewOf } from "../src/editor/panels/preview.ts";
import { assetRef } from "../src/project/assets.ts";
import { createNode, type Project } from "../src/project/model.ts";
import { TEMPLATES } from "../src/project/templates.ts";

const middle = (v: { x: number; y: number; zoom: number }, p: { w: number; h: number }) =>
  toWorld(v, { x: p.w / 2, y: p.h / 2 });

describe("Scene view camera", () => {
  test("a look is the world point in the middle, and survives a different panel size", () => {
    const view = { x: 100, y: 50, zoom: 2 };
    const small = { w: 400, h: 300 };
    const look = lookOf(view, small);
    expect(middle(view, small)).toEqual({ x: look.x, y: look.y });
    const big = { w: 1000, h: 700 };
    const again = viewOf(look, big);
    expect(again.zoom).toBe(2);
    expect(middle(again, big).x).toBeCloseTo(look.x);
    expect(middle(again, big).y).toBeCloseTo(look.y);
  });
});

describe("Preview", () => {
  const project = (): Project => {
    const p = TEMPLATES.find((t) => t.id === "empty-game")!.make();
    return p;
  };

  test("a sprite previews its image at its size, and nothing without one", () => {
    const p = project();
    const withImage = {
      ...createNode("Sprite", "Hero"),
      props: { image: assetRef("a1"), size: 64 },
    };
    const blank = createNode("Sprite", "Ball");
    const scene = p.scenes[0]!;
    scene.root = { ...scene.root!, children: [withImage, blank] };
    expect(previewOf(p, { kind: "node", id: withImage.id })).toMatchObject({
      kind: "image",
      src: "asset:a1",
      size: 64,
    });
    expect(previewOf(p, { kind: "node", id: blank.id })).toBeNull();
  });

  test("an animation previews its frames, a sound its files, and a deleted node nothing", () => {
    const p = project();
    const animation = {
      ...createNode("Animation", "run"),
      props: { frames: ["asset:f1", "asset:f2"], fps: 12, loop: false },
    };
    const sprite = { ...createNode("Sprite", "Hero"), props: { size: 32 }, children: [animation] };
    const audio = {
      ...createNode("Audio", "Music"),
      props: { "audio.sounds": [JSON.stringify({ name: "song", sound: "asset:s1" })] },
    };
    const scene = p.scenes[0]!;
    scene.root = { ...scene.root!, children: [sprite, audio] };
    expect(previewOf(p, { kind: "node", id: animation.id })).toMatchObject({
      kind: "animation",
      frames: ["asset:f1", "asset:f2"],
      fps: 12,
      loop: false,
      size: 32,
    });
    expect(previewOf(p, { kind: "node", id: audio.id })).toMatchObject({
      kind: "sound",
      sounds: [{ label: "song", asset: "s1" }],
    });
    expect(previewOf(p, { kind: "node", id: "gone" })).toBeNull();
    expect(previewOf(p, null)).toBeNull();
  });
});
