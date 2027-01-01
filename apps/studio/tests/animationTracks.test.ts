import { describe, expect, test } from "vite-plus/test";
import { ASSET_DRAG_TYPE, ASSETS_DRAG_TYPE, droppedAssetIds } from "../src/project/assets.ts";
import { cutsBySheet } from "../src/project/cutSheet.ts";
import type { Asset, Project } from "../src/project/model.ts";
import { pickRows } from "../src/editor/panels/animation/imagePick.ts";
import {
  insertFrames,
  newLayerName,
  reorder,
  withLayerKeys,
  type Sheet,
} from "../src/editor/panels/animation/timeline.ts";

const sheet = (frames: string[], times: number[]): Sheet => ({
  frames,
  times,
  layers: [],
  events: [],
});

describe("reorder", () => {
  test("moves an item to a slot counted before the move", () => {
    expect(reorder(["a", "b", "c"], 0, 2)).toEqual(["b", "a", "c"]);
    expect(reorder(["a", "b", "c"], 0, 3)).toEqual(["b", "c", "a"]);
    expect(reorder(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(reorder(["a", "b", "c"], 1, 1)).toEqual(["a", "b", "c"]);
  });
});

describe("layers", () => {
  test("new layers are named after the Image track", () => {
    expect(newLayerName([])).toBe("Layer 2");
    expect(newLayerName([{ name: "Layer 2", keys: [] }])).toBe("Layer 3");
    expect(newLayerName([{ name: "Layer 3", keys: [] }])).toBe("Layer 4");
  });

  test("dropped images become keys from the drop, replacing one there", () => {
    const layer = { name: "Eyes", keys: [{ time: 0.5, image: "old" }] };
    expect(withLayerKeys(layer, ["a", "b"], 0.5, 0.25).keys).toEqual([
      { time: 0.5, image: "a" },
      { time: 0.75, image: "b" },
    ]);
  });
});

describe("dropping frames", () => {
  test("past the last frame they start at the drop", () => {
    const next = insertFrames(sheet(["a", "b"], [0, 0.25]), ["c", "d"], 1);
    expect(next.frames).toEqual(["a", "b", "c", "d"]);
    expect(next.times).toEqual([0, 0.25, 1, 1.25]);
  });

  test("onto a frame they go in before it and later frames move", () => {
    const next = insertFrames(sheet(["a", "b", "c"], [0, 0.25, 0.5]), ["x", "y"], 0.3);
    expect(next.frames).toEqual(["a", "b", "c", "x", "y"]);
    expect(next.times).toEqual([0, 0.75, 1, 0.25, 0.5]);
  });

  test("onto an empty track they start at the drop", () => {
    expect(insertFrames(sheet([], []), ["a"], 0.4).times).toEqual([0.4]);
  });

  test("a drag of several assets gives every id, else the one", () => {
    const drag = (data: Record<string, string>) => ({
      dataTransfer: { getData: (type: string) => data[type] ?? "" } as DataTransfer,
    });
    expect(
      droppedAssetIds(
        drag({ [ASSET_DRAG_TYPE]: "b", [ASSETS_DRAG_TYPE]: JSON.stringify(["a", "b"]) }),
      ),
    ).toEqual(["a", "b"]);
    expect(droppedAssetIds(drag({ [ASSET_DRAG_TYPE]: "b" }))).toEqual(["b"]);
    expect(droppedAssetIds(drag({ [ASSETS_DRAG_TYPE]: JSON.stringify(["a"]) }))).toEqual([]);
  });
});

describe("cut images", () => {
  const image = (id: string, name: string, folder?: string): Asset => ({
    id,
    name,
    type: "image/png",
    size: 1,
    ...(folder && { folder }),
  });
  const project = {
    scenes: [],
    folders: [
      { id: "f1", name: "hero" },
      { id: "f2", name: "coin 2" },
    ],
    assets: [
      image("hero", "hero.png"),
      image("h2", "hero 2.png", "f1"),
      image("h10", "hero 10.png", "f1"),
      image("h1", "hero 1.png", "f1"),
      image("coin", "coin.png"),
      image("c1", "coin 1.png", "f2"),
      image("tree", "tree.png"),
    ],
  } as unknown as Project;

  test("an image's cuts are in the folder beside it named after it", () => {
    const cuts = cutsBySheet(project);
    expect(cuts.get("hero")?.map((a) => a.id)).toEqual(["h1", "h2", "h10"]);
    expect(cuts.get("coin")?.map((a) => a.id)).toEqual(["c1"]);
    expect(cuts.has("tree")).toBe(false);
  });

  test("the picker lists cuts under their image when it's open or they match", () => {
    const images = project.assets!;
    const cuts = cutsBySheet(project);
    const ids = (rows: ReturnType<typeof pickRows>) => rows.map((r) => r.asset.id);
    expect(ids(pickRows(images, cuts, "", new Set()))).toEqual(["hero", "coin", "tree"]);
    expect(ids(pickRows(images, cuts, "", new Set(["coin"])))).toEqual([
      "hero",
      "coin",
      "c1",
      "tree",
    ]);
    expect(ids(pickRows(images, cuts, "hero 1", new Set()))).toEqual(["hero", "h1", "h10"]);
  });
});
