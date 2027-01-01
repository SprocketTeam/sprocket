// @vitest-environment jsdom
import type { EditorView } from "@codemirror/view";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vite-plus/test";
import type { HtmlLine } from "../src/project/html.ts";
import { createNode } from "../src/project/model.ts";
import { toHtml } from "../src/project/html.ts";
import { createHtmlView, htmlCode, showHtml } from "../src/editor/scene/htmlCode.ts";

vi.hoisted(() => {
  globalThis.matchMedia ??= () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as never;
});

beforeAll(() => {
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
});

const select = vi.fn();
let view: EditorView;
beforeEach(() => {
  select.mockClear();
  view = createHtmlView(document.body, select);
});
afterEach(() => view.destroy());

const click = (el: Element | null | undefined) =>
  el!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
const line = (text: string, nodeId = text): HtmlLine => ({
  depth: 0,
  nodeId,
  tokens: [{ text, kind: "text" }],
});
const shown = () => view.state.doc.toString();

test("a page is read-only code, and a click on a line selects its node", () => {
  const root = createNode("Container", "Page");
  const save = createNode("Button", "Save");
  root.children.push(save);
  showHtml(view, toHtml(root), save.id);
  expect(shown()).toContain('\n  <button id="Save">Button</button>\n</div>');
  expect(view.state.readOnly).toBe(true);
  expect(view.contentDOM.getAttribute("aria-label")).toBe("HTML view (read-only)");
  const selected = [...view.dom.querySelectorAll(".cm-line.cm-sp-selected")];
  expect(selected.map((el) => el.textContent?.trim())).toEqual([
    '<button id="Save">Button</button>',
  ]);
  click(selected[0]!.querySelector(".tok-control"));
  expect(select).toHaveBeenLastCalledWith(save.id);
  click(view.dom.querySelector(".cm-line"));
  expect(select).toHaveBeenLastCalledWith(root.id);
});

test("a click on one part of a line selects that part", () => {
  const tokens = [{ text: "one", nodeId: "a" }, { text: " " }, { text: "two", nodeId: "b" }];
  showHtml(view, [{ depth: 0, nodeId: "all", tokens }], "b");
  const part = view.dom.querySelector('[data-part="b"]');
  expect(part?.classList.contains("cm-sp-selected")).toBe(true);
  click(part);
  expect(select).toHaveBeenLastCalledWith("b");
});

test("text with line breaks keeps its node on every line", () => {
  showHtml(view, [line("a\r\nb\n\nc", "text"), line("end")], "text");
  expect(shown()).toBe("a\nb\n\nc\nend");
  expect(view.dom.querySelectorAll(".cm-line.cm-sp-selected")).toHaveLength(4);
});

test("lines that don't change keep their place when others do", () => {
  const page = (...names: string[]) => names.map((name) => line(name));
  showHtml(view, page("a", "b", "stays", "c", "d"), "");
  view.dispatch({ selection: { anchor: shown().indexOf("stays") + 2 } });
  const at = () => view.state.doc.lineAt(view.state.selection.main.head).text;
  for (const next of [
    page("A!", "b", "stays", "c", "D!"),
    page("new", "A!", "b", "stays", "D!", "more", "and more"),
    page("stays", "last"),
    page("first", "stays", "last"),
  ]) {
    showHtml(view, next, "");
    expect(shown()).toBe(htmlCode(next).text);
    expect(at()).toBe("stays");
  }
});

test("any page can follow any other", () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 400; i++) {
    const next = Array.from({ length: random(7) }, () => line(["", "a", "b", "c\n"][random(4)]!));
    showHtml(view, next, "");
    expect(shown()).toBe(htmlCode(next).text);
  }
});

test("an empty page says so", () => {
  showHtml(view, [], "");
  expect(view.dom.querySelector(".cm-placeholder")?.textContent).toBe("Nothing on the page yet.");
  showHtml(view, [line("a")], "");
  expect(view.dom.querySelector(".cm-placeholder")).toBeNull();
});
