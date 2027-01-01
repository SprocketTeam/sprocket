import { describe, expect, test } from "vite-plus/test";
import { parseXml } from "@sprocket/safety/svg";
import { PLATFORMER_ART } from "../src/project/platformerArt.ts";
import { importSvg, parsePathData } from "../src/project/svgImport.ts";
import { boundsOf, readDoc, writeSvg, type Shape } from "../src/project/vector.ts";

const ids = () => {
  let n = 0;
  return () => `t${++n}`;
};

describe("SVG import", () => {
  test("the dusk sky's gradient becomes an editable linear fill", () => {
    const doc = importSvg(PLATFORMER_ART.duskSky, ids())!;
    expect(doc).toMatchObject({ width: 480, height: 360 });
    const sky = doc.shapes[0]!;
    expect(sky).toMatchObject({ kind: "rect", x: 0, y: 0, w: 480, h: 360 });
    expect(sky.gradient).toEqual({
      kind: "linear",
      angle: 90,
      stops: [
        { offset: 0, color: "#1c1340" },
        { offset: 0.7, color: "#5f3dc4" },
        { offset: 1, color: "#e8590c" },
      ],
    });
    expect(doc.shapes.filter((s) => s.kind === "ellipse")).toHaveLength(8);
    // Written and read again, the gradient stays editable.
    const again = readDoc(writeSvg(doc))!;
    expect(again.shapes[0]!.gradient).toEqual(sky.gradient);
    expect(writeSvg(doc)).toContain(
      '<linearGradient id="t1-fill" x1="0.5" y1="0" x2="0.5" y2="1">',
    );
  });

  test("a shape's opacity shows in its color's alpha", () => {
    const doc = importSvg(PLATFORMER_ART.frogIdle1, ids())!;
    const cheek = doc.shapes.find((s) => s.fill === "#ff8787bf");
    expect(cheek).toMatchObject({ kind: "ellipse", opacity: 1 });
  });

  test("group transforms move the shapes", () => {
    const doc = importSvg(
      `<svg viewBox="0 0 20 20"><g transform="translate(5 5) scale(2)"><rect x="1" y="1" width="2" height="3" fill="red"/><circle cx="0" cy="0" r="1" style="fill:blue"/></g></svg>`,
      ids(),
    )!;
    expect(doc.shapes[0]).toMatchObject({ kind: "rect", x: 7, y: 7, w: 4, h: 6, fill: "#ff0000" });
    expect(doc.shapes[1]).toMatchObject({
      kind: "ellipse",
      x: 3,
      y: 3,
      w: 4,
      h: 4,
      fill: "#0000ff",
    });
  });

  test("paths, polygons and style sheets", () => {
    const doc = importSvg(
      `<svg viewBox="0 0 10 10"><style>.a{fill:#00ff00;stroke:#000;stroke-width:2}</style><path class="a" d="M1 1h4v4z"/><polygon points="0,0 4,0 4,4"/></svg>`,
      ids(),
    )!;
    const [path, poly] = doc.shapes as [Shape, Shape];
    expect(path).toMatchObject({
      kind: "curve",
      fill: "#00ff00",
      stroke: "#000000",
      strokeWidth: 2,
    });
    expect(boundsOf(path)).toEqual({ x: 1, y: 1, w: 4, h: 4 });
    expect(poly).toMatchObject({ kind: "curve", fill: "#000000" });
  });

  test("what has no shape of its own is kept as an image", () => {
    const doc = importSvg(
      `<svg viewBox="0 0 10 10"><defs><filter id="f"/></defs><rect width="4" height="4" filter="url(#f)" onclick="alert(1)"/></svg>`,
      ids(),
    )!;
    expect(doc.shapes).toHaveLength(1);
    const kept = doc.shapes[0]!;
    expect(kept.kind).toBe("image");
    const svg = atob((kept as { href: string }).href.split(",")[1]!);
    expect(svg).toContain('filter="url(#f)"');
    expect(svg).not.toContain("onclick");
  });

  test("relative path commands, shorthand curves and arcs", () => {
    expect(parsePathData("m1 1 2 0v2H1z")).toEqual([
      ["M", 1, 1],
      ["L", 3, 1],
      ["L", 3, 3],
      ["L", 1, 3],
      ["Z"],
    ]);
    const arc = parsePathData("M0 0a5 5 0 0 1 10 0");
    expect(arc.every((s) => s[0] === "M" || s[0] === "C")).toBe(true);
    expect(arc.at(-1)!.slice(-2)).toEqual([10, 0]);
  });

  test("XML comments, entities and doctypes", () => {
    const root = parseXml(
      `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]><!-- hi --><svg a="&amp;&#65;"><t>1 &lt; 2</t></svg>`,
    )!;
    expect(root.attrs.a).toBe("&A");
    expect(root.children[0]).toMatchObject({ tag: "t", children: ["1 < 2"] });
  });
});
