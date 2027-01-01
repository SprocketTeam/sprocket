import { describe, expect, test } from "vite-plus/test";
import { decodePng, encodePng } from "../src/project/png.ts";
import { makePixels } from "../src/project/sheetCutter.ts";

describe("PNG written and read exactly", () => {
  test("see-through colors come back byte for byte, again and again", async () => {
    const px = makePixels(3, 2);
    px.data.set([
      255, 10, 3, 1, 12, 200, 99, 37, 1, 2, 3, 128, 255, 255, 255, 255, 0, 0, 0, 0, 90, 80, 70, 254,
    ]);
    let bytes = await encodePng(px);
    for (let i = 0; i < 5; i++) {
      const back = await decodePng(bytes);
      expect(back!.pixels.data).toEqual(px.data);
      bytes = await encodePng(back!.pixels);
    }
  });

  test("paint layers ride along in the file", async () => {
    const a = makePixels(2, 1);
    const b = makePixels(2, 1);
    a.data.set([1, 2, 3, 4]);
    b.data.set([9, 9, 9, 255], 4);
    const stack = {
      active: "b",
      layers: [
        { id: "a", name: "Sky", visible: false, pixels: a },
        { id: "b", name: "Frog", visible: true, pixels: b },
      ],
    };
    const back = await decodePng(await encodePng(b, stack));
    expect(back!.stack!.active).toBe("b");
    expect(back!.stack!.layers.map((l) => [l.id, l.name, l.visible])).toEqual([
      ["a", "Sky", false],
      ["b", "Frog", true],
    ]);
    expect(back!.stack!.layers[0]!.pixels.data).toEqual(a.data);
  });

  test("anything that isn't a PNG is left to the browser", async () => {
    expect(await decodePng(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
