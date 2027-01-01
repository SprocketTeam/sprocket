import { describe, expect, test } from "vite-plus/test";
import { toHtml } from "../src/project/html.ts";
import { needsSpace, paragraphParts, spacesBefore } from "../src/project/paragraph.ts";
import { allNodes, createNode, type PropValue, type SceneNode } from "../src/project/model.ts";
import { placedChildren } from "../src/project/session.ts";
import { store } from "../src/project/store.ts";
import { oneScene, rootOf } from "./project.ts";

const make = (
  type: Parameters<typeof createNode>[0],
  name: string,
  props: Record<string, PropValue> = {},
  children: SceneNode[] = [],
): SceneNode => {
  const node = createNode(type, name);
  return { ...node, props: { ...node.props, ...props }, children };
};
const label = (name: string, text: string, props = {}) => make("Label", name, { text, ...props });
const link = (name: string, text: string) =>
  make("Link", name, { text, url: "https://example.org" });
const sentence = (children: SceneNode[], props = {}) => make("Paragraph", "Intro", props, children);
const html = (node: SceneNode) =>
  toHtml(node)
    .map((l) => l.tokens.map((t) => t.text).join(""))
    .join("\n");
/** What someone reads, without the tags. */
const read = (node: SceneNode) => html(node).replace(/<[^>]*>/g, "");

describe("the spaces in a Paragraph", () => {
  test.each([
    ["see you here!", "Click here", true],
    ["Click here", "to say hi!", true],
    ["Click here", ".", false],
    ["Click here", ", then", false],
    ["Sam", "'s page", false],
    ["Sam", "’s page", false],
    ["(", "read more", false],
    ["read more", ")", false],
    ["read more", "(new)", true],
    ["already ", "spaced", false],
    ["already", " spaced", false],
    ["", "first", false],
    ["last", "", false],
    ['Say "', "hello", false],
    ["hello", '" now', false],
    ["hello", '"', false],
    ["Say", '"hello"', true],
    ['"hello"', "again", true],
    ["Costs", "$5", true],
    ["$", "5", false],
    ["50", "% off", false],
    ["and/", "or", false],
    ["one", "— two", true],
    ["one—", "two", false],
    ["one —", "two", true],
    ["1", "–5", false],
    ["続きは", "こちら", false],
    ["こちら", "。", false],
    ["안녕하세요", "여기", true],
    ["اقرأ", "المزيد", true],
    ["اقرأ", "؟", false],
    ["Hi 👋", "there", true],
  ])("%j then %j: %j", (before, after, space) => {
    expect(needsSpace(before, after)).toBe(space);
  });

  test("hidden, empty, and placed parts don't count, and a picture does", () => {
    const parts = sentence([
      label("A", "Hi"),
      label("Hidden", "secret", { visible: false }),
      label("Empty", ""),
      label("Placed", "corner", { position: "absolute" }),
      make("Timer", "Clock"),
      make("Icon", "Star"),
      label("B", "there"),
      label("C", "."),
    ]);
    const before = spacesBefore(
      placedChildren(parts, "", undefined, []),
      true,
      [],
      (_, n) => n.props,
    );
    expect(before).toEqual([false, false, false, false, false, true, true, false]);
  });

  test("a plain Node in it is only a group", () => {
    const parts = sentence([
      label("A", "Read"),
      make("Node", "Group", {}, [link("B", "this"), label("C", "now")]),
      label("D", "."),
    ]);
    expect(read(parts)).toBe("Read this now.");
  });
});

describe("a Paragraph's HTML", () => {
  test("is one p with the parts in it, on one line", () => {
    const text = html(
      sentence([
        label("Before", "We're excited!"),
        link("Hello", "Click here"),
        label("After", "to say hi!"),
      ]),
    );
    expect(text).toBe(
      `<p id="Intro" dir="auto"><span id="Before">We're excited!</span> <a id="Hello" href="https://example.org">Click here</a> <span id="After">to say hi!</span></p>`,
    );
  });

  test("a part keeps its look and not its box", () => {
    const text = html(
      sentence([
        label("A", "Hi", {
          color: "#ff0000",
          width: "50%",
          expand: true,
          horizontalAlign: "center",
          reserve: true,
        }),
      ]),
    );
    expect(text).toContain('<span id="A" style="color: #ff0000">');
  });

  test("spaces off leaves only the ones typed, and alignment is the paragraph's", () => {
    const node = sentence([label("A", "un"), link("B", "believable")], {
      spaces: false,
      horizontalAlign: "center",
    });
    expect(read(node)).toBe("unbelievable");
    expect(html(node)).toContain('style="text-align: center"');
  });

  test("each part says which node it is, to select it", () => {
    const node = sentence([label("A", "Hi"), link("B", "there")]);
    const ids = toHtml(node)[0]!.tokens.map((t) => t.nodeId);
    expect(ids).toContain(node.children[0]!.id);
    expect(ids).toContain(node.children[1]!.id);
  });
});

describe("Wrap in Paragraph", () => {
  const open = () => {
    const root = make("Container", "Main", {}, [
      label("Title", "Top"),
      label("A", "Hi", { alignSelf: "center", expand: true, color: "#ff0000" }),
      make("Button", "Go"),
      link("B", "there"),
    ]);
    store.openWorkspace(`paragraph-${Math.random()}`, () => oneScene(root));
    const at = (name: string) => allNodes(rootOf(store.state.project)).find((n) => n.name === name);
    return { at, id: (name: string) => at(name)!.id };
  };
  const names = () => rootOf(store.state.project).children.map((n) => n.name);

  test("puts them where the first one was, in page order, as one step", () => {
    const { at, id } = open();
    const made = store.wrapInParagraph([id("B"), id("A")]);
    expect(names()).toEqual(["Title", "Paragraph", "Go"]);
    const paragraph = at("Paragraph")!;
    expect(paragraph.id).toBe(made);
    expect(store.state.selectedId).toBe(made);
    expect(paragraph.children.map((n) => n.name)).toEqual(["A", "B"]);
    expect(paragraph.props).toMatchObject({ alignSelf: "center", expand: true });
    expect(at("A")!.props).toMatchObject({ expand: false, color: "#ff0000", text: "Hi" });
    expect(at("A")!.props).not.toHaveProperty("alignSelf");
    for (const entry of store.history.takeUndo() ?? [])
      if (entry.kind === "project") store.applyHistory(entry, "undo");
    expect(names()).toEqual(["Title", "A", "Go", "B"]);
  });

  test("only for text and what goes in it, with one parent", () => {
    const { id } = open();
    const can = (...ids: string[]) => !!paragraphParts(store.state.project, ids);
    expect(can(id("A"))).toBe(true);
    expect(can(id("A"), id("Go"))).toBe(false);
    expect(can(id("Main"))).toBe(false);
    expect(can()).toBe(false);
    store.wrapInParagraph([id("A")]);
    expect(can(id("A"))).toBe(false);
    expect(can(id("Title"), id("A"))).toBe(false);
  });
});
