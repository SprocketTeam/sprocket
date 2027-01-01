import { describe, expect, test } from "vite-plus/test";
import {
  colorAt,
  emptyDoc,
  moved,
  parseDoc,
  pathData,
  readDoc,
  resized,
  writeSvg,
  type Shape,
} from "../src/project/vector.ts";

const rect: Shape = {
  id: "a",
  kind: "rect",
  x: 2,
  y: 3,
  w: 10,
  h: 6,
  radius: 2,
  fill: "#ff0000",
  stroke: "#000000",
  strokeWidth: 1,
  rotation: 0,
  opacity: 1,
};

describe("vector pictures", () => {
  test("the shapes come back from the SVG written for them", () => {
    const doc = { ...emptyDoc(32, 16), shapes: [rect] };
    const svg = writeSvg(doc);
    expect(svg).toContain('<rect x="2" y="3" width="10" height="6" rx="2" fill="#ff0000"');
    expect(readDoc(svg)).toEqual(doc);
  });

  test("text is escaped in the SVG and survives the trip", () => {
    const text: Shape = {
      ...rect,
      kind: "text",
      text: '</text><script>alert(1)</script> & "hi"\nline two',
      font: "serif",
      size: 12,
      bold: true,
      italic: false,
    } as Shape;
    const svg = writeSvg({ ...emptyDoc(32, 32), shapes: [text] });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
    expect(readDoc(svg)!.shapes[0]).toMatchObject({ text: (text as { text: string }).text });
  });

  test("an SVG from anywhere else isn't read as shapes", () => {
    expect(readDoc('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>')).toBeNull();
    expect(readDoc('<metadata id="sprocket-vector">!!!</metadata>')).toBeNull();
  });

  test("checking drops what doesn't belong: bad colors, fonts, kinds and backdrops", () => {
    const doc = parseDoc({
      width: 10,
      height: 10,
      backdrop: "javascript:alert(1)",
      shapes: [
        { ...rect, fill: "url(https://example.com/x)", stroke: "red; background:url(x)" },
        { kind: "text", text: "hi", font: "url(x)", size: 1e9 },
        { kind: "script" },
        {
          kind: "path",
          points: [
            [0, 0],
            ["a", 1],
            [1, 2, 3],
          ],
        },
      ],
    })!;
    expect(doc.backdrop).toBeUndefined();
    expect(doc.shapes).toHaveLength(3);
    expect(doc.shapes[0]).toMatchObject({ fill: "none", stroke: "none" });
    expect(doc.shapes[1]).toMatchObject({ font: "sans-serif", size: 1024 });
    expect(doc.shapes[2]).toMatchObject({ points: [[0, 0]] });
  });

  test("a picture needs a size", () => {
    expect(parseDoc({ width: 0, height: 4, shapes: [] })).toBeNull();
  });

  test("moving and resizing keep a shape's place in its bounds", () => {
    expect(moved(rect, 1, -1)).toMatchObject({ x: 3, y: 2 });
    const r = resized(rect, { x: 2, y: 3, w: 10, h: 6 }, { x: 0, y: 0, w: 20, h: 12 });
    expect(r).toMatchObject({ x: 0, y: 0, w: 20, h: 12 });
  });

  test("a freehand path is smoothed through midpoints", () => {
    expect(
      pathData(
        [
          [0, 0],
          [10, 0],
          [10, 10],
        ],
        false,
      ),
    ).toBe("M0 0Q10 0 10 5L10 10");
  });
});

describe("strokes, gradients and layers", () => {
  test("an inside stroke is cut to the shape; an outside one masked off it", () => {
    const inside = writeSvg({
      ...emptyDoc(32, 16),
      shapes: [{ ...rect, strokeAlign: "inside", strokeWidth: 2 }],
    });
    expect(inside).toContain('<clipPath id="a-clip">');
    expect(inside).toContain('stroke-width="4" clip-path="url(#a-clip)"');
    const outside = writeSvg({
      ...emptyDoc(32, 16),
      shapes: [{ ...rect, strokeAlign: "outside", strokeWidth: 2 }],
    });
    expect(outside).toContain('<mask id="a-mask" maskUnits="userSpaceOnUse"');
    expect(outside).toContain('mask="url(#a-mask)"');
    // A line has no inside, so it stays centered.
    const line: Shape = {
      ...rect,
      kind: "line",
      x1: 0,
      y1: 0,
      x2: 4,
      y2: 4,
      strokeAlign: "inside",
    } as Shape;
    expect(writeSvg({ ...emptyDoc(8, 8), shapes: [line] })).not.toContain("clip");
  });

  test("names, hidden shapes, alignment and gradients survive the trip", () => {
    const shape: Shape = {
      ...rect,
      name: "Sky",
      hidden: true,
      strokeAlign: "outside",
      gradient: {
        kind: "radial",
        angle: 0,
        stops: [
          { offset: 0, color: "#ffffff" },
          { offset: 1, color: "#00000080" },
        ],
      },
    };
    const doc = { ...emptyDoc(8, 8), shapes: [shape] };
    const svg = writeSvg(doc);
    expect(readDoc(svg)).toEqual(doc);
    // Hidden shapes aren't drawn.
    expect(svg).not.toContain("<rect");
  });

  test("a gradient's color between stops", () => {
    const g = {
      kind: "linear" as const,
      angle: 0,
      stops: [
        { offset: 0, color: "#000000" },
        { offset: 1, color: "#ffffff" },
      ],
    };
    expect(colorAt(g, 0.5)).toBe("#808080");
  });
});
