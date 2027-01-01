import { describe, expect, test } from "vite-plus/test";
import { anchorPoint, createNode, type SceneNode } from "../src/project/model.ts";
import { toHtml } from "../src/project/html.ts";
import {
  cssText,
  defaultsOf,
  isLength,
  lengthCss,
  placementUses,
  styleOf,
} from "../src/project/style.ts";

const withDefaults = (node: SceneNode): SceneNode => ({
  ...node,
  props: { ...defaultsOf(node.type), ...node.props },
});

describe("styles", () => {
  test("lengths: bare numbers are pixels, keywords and units pass through", () => {
    expect(lengthCss("120")).toBe("120px");
    expect(lengthCss(160)).toBe("160px");
    expect(lengthCss("50%")).toBe("50%");
    expect(lengthCss("auto")).toBe("auto");
    expect(lengthCss("wide")).toBeUndefined();
    expect(isLength("2rem")).toBe(true);
    expect(isLength("2 rem")).toBe(false);
  });

  test("absolute position uses its sides; static ignores them", () => {
    const label = createNode("Label", "Title");
    expect(styleOf("Label", { ...label.props, left: "10" })).not.toHaveProperty("left");
    const placed = styleOf("Label", {
      ...label.props,
      position: "absolute",
      left: "10",
      top: "5%",
    });
    expect(placed).toMatchObject({ position: "absolute", left: "10px", top: "5%" });
  });

  test("layouts anchor absolutely placed children", () => {
    const box = createNode("Container", "Box");
    expect(styleOf("Container", box.props)).toMatchObject({
      display: "flex",
      position: "relative",
    });
  });

  test("a control turns and scales around its pivot, and a plain one has no transform", () => {
    const label = withDefaults(createNode("Label", "Title"));
    const plain = styleOf("Label", label.props);
    for (const key of ["rotate", "scale", "transformOrigin"]) expect(plain).not.toHaveProperty(key);
    const turned = { ...label.props, rotation: 15, scaleX: 2, pivot: "bottom-left" };
    expect(styleOf("Label", turned)).toMatchObject({
      rotate: "15deg",
      scale: "2 1",
      transformOrigin: "0% 100%",
    });
    expect(cssText(styleOf("Label", turned))).toContain("transform-origin: 0% 100%");
    expect(styleOf("Label", createNode("Label", "Saved before").props)).not.toHaveProperty("scale");
  });

  test("a Panel's look comes from its defaults", () => {
    const panel = createNode("Panel", "Card");
    expect(cssText(styleOf("Panel", withDefaults(panel).props))).toContain(
      "border: 1px solid #e4e4e7",
    );
  });
});

describe("text and anchors", () => {
  const placed = (props: Record<string, string>) => {
    const label = withDefaults(createNode("Label", "L"));
    return styleOf("Label", { ...label.props, position: "absolute", ...props });
  };

  test("a new Label keeps the old look", () => {
    expect(styleOf("Label", createNode("Label", "L").props)).toEqual({});
    expect(styleOf("Heading", createNode("Heading", "H").props)).toEqual({});
  });

  test("Label and Heading alignment, vertical alignment and wrapping", () => {
    const label = createNode("Label", "L");
    expect(
      styleOf("Label", {
        ...label.props,
        horizontalAlign: "center",
        verticalAlign: "bottom",
        wrap: false,
      }),
    ).toMatchObject({
      textAlign: "center",
      alignContent: "end",
      whiteSpace: "pre",
      textOverflow: "ellipsis",
    });
    // A grid's lines can't end in an ellipsis.
    expect(
      styleOf("Label", { ...label.props, verticalAlign: "center", wrap: false }),
    ).not.toHaveProperty("display");
    expect(styleOf("Label", { ...label.props, verticalAlign: "center" })).toMatchObject({
      display: "grid",
      alignContent: "center",
    });
    const heading = createNode("Heading", "H");
    expect(styleOf("Heading", { ...heading.props, horizontalAlign: "right" })).toMatchObject({
      textAlign: "right",
    });
  });

  test("the Text component's line height is unitless", () => {
    const label = withDefaults(createNode("Label", "L"));
    expect(label.props.lineHeight).toBe("auto");
    expect(styleOf("Label", label.props)).not.toHaveProperty("lineHeight");
    expect(cssText(styleOf("Label", { ...label.props, lineHeight: 1.5 }))).toContain(
      "line-height: 1.5",
    );
  });

  test("anchor none keeps the sides as they are", () => {
    const none = { anchor: "none" };
    expect(placed({ ...none, left: "10", top: "20" })).toMatchObject({ left: "10px", top: "20px" });
    expect(placed({ ...none, left: "10" })).not.toHaveProperty("translate");
  });

  test("a new Position's anchor is the center", () => {
    expect(placed({})).toMatchObject({ left: "50%", top: "50%", translate: "-50% -50%" });
  });

  test("anchor presets pin it to edges of its layout", () => {
    expect(placed({ anchor: "bottom-right", right: "16", bottom: "auto" })).toMatchObject({
      right: "16px",
      bottom: 0,
    });
    const right = placed({ anchor: "bottom-right" });
    expect(right).not.toHaveProperty("left");
    expect(right).not.toHaveProperty("top");
    expect(placed({ anchor: "center" })).toMatchObject({
      left: "50%",
      top: "50%",
      translate: "-50% -50%",
    });
    expect(placed({ anchor: "top", left: "8" })).toMatchObject({
      left: "calc(50% + 8px)",
      top: 0,
      translate: "-50% 0",
    });
    expect(placed({ anchor: "fill" })).toMatchObject({ left: 0, right: 0, top: 0, bottom: 0 });
  });

  test("presets only apply when absolute", () => {
    const label = withDefaults(createNode("Label", "L"));
    const style = styleOf("Label", { ...label.props, position: "relative", anchor: "center" });
    expect(style).not.toHaveProperty("transform");
  });

  test("alignSelf lines it up in its layout", () => {
    const button = withDefaults(createNode("Button", "B"));
    expect(styleOf("Button", button.props)).not.toHaveProperty("placeSelf");
    expect(cssText(styleOf("Button", { ...button.props, alignSelf: "center" }))).toContain(
      "place-self: center",
    );
  });

  test("2D anchors are points on the box", () => {
    expect(anchorPoint("top-left")).toEqual({ x: 0, y: 0 });
    expect(anchorPoint("bottom")).toEqual({ x: 0.5, y: 1 });
    expect(anchorPoint("right")).toEqual({ x: 1, y: 0.5 });
    expect(anchorPoint(undefined)).toEqual({ x: 0.5, y: 0.5 });
  });
});

describe("HTML view", () => {
  test("one element per node, with props as modifiers and styles", () => {
    const root = createNode("Container", "Page");
    const button = createNode("Button", "Save");
    root.children.push(button);
    const text = toHtml(root)
      .map((l) => l.tokens.map((t) => t.text).join(""))
      .join("\n");
    expect(text).toContain('<div id="Page" style="display: flex;');
    expect(text).toContain('<button id="Save">Button</button>');
    expect(text.trim().endsWith("</div>")).toBe(true);
  });

  test("a Label's alignment is a style, not the old align modifier", () => {
    const label = createNode("Label", "Title");
    label.props.horizontalAlign = "center";
    const text = toHtml(label)
      .map((l) => l.tokens.map((t) => t.text).join(""))
      .join("\n");
    expect(text).toBe('<p id="Title" style="text-align: center">Label</p>');
  });

  test("an uploaded image shows by its file name", () => {
    const image = createNode("Image", "Cat");
    image.props.url = "asset:a1";
    const text = toHtml(image, undefined, (id) => (id === "a1" ? "cat.png" : undefined))
      .map((l) => l.tokens.map((t) => t.text).join(""))
      .join("\n");
    expect(text).toContain('src="cat.png"');
  });
});

describe("0 is 0", () => {
  const button = createNode("Button", "Go").props;

  test("empty box props keep the node's usual look", () => {
    expect(styleOf("Button", button)).toEqual({});
  });

  test("0 padding, margin and border are set, not dropped", () => {
    expect(
      styleOf("Button", {
        ...button,
        paddingX: 0,
        paddingY: 0,
        marginX: 0,
        marginY: 0,
        borderWidth: 0,
      }),
    ).toMatchObject({ padding: 0, margin: 0, border: "none" });
  });

  test("padding x and y apply to their own sides", () => {
    expect(styleOf("Button", { ...button, paddingX: 16, paddingY: 0 })).toMatchObject({
      paddingInline: 16,
      paddingBlock: 0,
    });
    expect(styleOf("Button", { ...button, paddingY: 4 })).toEqual({ paddingBlock: 4 });
  });

  test("margin x and y apply to their own sides", () => {
    expect(styleOf("Button", { ...button, marginX: 8, marginY: 0 })).toMatchObject({
      marginInline: 8,
      marginBlock: 0,
    });
    expect(styleOf("Button", { ...button, marginX: 4, marginY: 4 })).toMatchObject({ margin: 4 });
  });
});

describe("placement props in use", () => {
  test("static uses no sides or anchor; anchors use only their pinned sides", () => {
    expect(placementUses("left", { position: "static" })).toBe(false);
    expect(placementUses("anchor", { position: "relative" })).toBe(false);
    expect(placementUses("left", { position: "relative" })).toBe(true);
    const top = { position: "absolute", anchor: "top" };
    expect(["left", "top", "right", "bottom"].filter((s) => placementUses(s, top))).toEqual([
      "left",
      "top",
    ]);
    const fill = { position: "absolute", anchor: "fill" };
    expect(["left", "top", "right", "bottom"].every((s) => placementUses(s, fill))).toBe(true);
    expect(placementUses("alignSelf", { position: "static" })).toBe(true);
  });
});
