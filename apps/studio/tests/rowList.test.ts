// @vitest-environment jsdom
import { mount } from "@ui-sdk/core/testing";
import { inlineEdit } from "@sprocket/ui/lib/inline-edit";
import {
  pickedForMenu,
  rowList,
  tileInDirection,
  type RowListOptions,
  type PickMove,
  type PickRow,
} from "@sprocket/ui/lib/row-list";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

let view: ReturnType<typeof open> | undefined;
afterEach(() => {
  view?.unmount();
  view = undefined;
});

const NAMES = ["Main.ts", "Player", "player.ts", "Pause", "Assets", "apple.png"];

function open(options: RowListOptions = {}, names = ["a", "b", "c", "d", "e"]) {
  const items = names.map((n) => `<item value="${n}" label="${n}" role="option">${n}</item>`);
  return mount(
    rowList,
    { mode: "multiple", ...options },
    `<root role="listbox" aria-label="Files" tabindex="-1">${items.join("")}<lasso></lasso></root>`,
  );
}
const start = (options?: RowListOptions, names?: string[]) => (view = open(options, names));
type View = ReturnType<typeof open>;

const press = (v: View, key: string, held: MouseEventInit = {}) =>
  v
    .part("item", key)!
    .dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...held }));
const picked = (v: View) => [...v.state.value].sort();
const focused = () => (document.activeElement as HTMLElement).dataset.key;

describe("clicks", () => {
  test("a click picks only that item, and ⌘ adds and takes out", () => {
    const v = start();
    press(v, "a");
    press(v, "c", { metaKey: true });
    expect(picked(v)).toEqual(["a", "c"]);
    press(v, "a", { metaKey: true });
    expect(picked(v)).toEqual(["c"]);
    press(v, "d");
    expect(picked(v)).toEqual(["d"]);
  });

  test("Shift picks the range from the last click, either way", () => {
    const v = start();
    press(v, "c");
    press(v, "e", { shiftKey: true });
    expect(picked(v)).toEqual(["c", "d", "e"]);
    press(v, "a", { shiftKey: true });
    expect(picked(v)).toEqual(["a", "b", "c"]);
  });

  test("Shift with ⌘ adds the range to what's picked", () => {
    const v = start();
    press(v, "a");
    press(v, "d", { metaKey: true });
    press(v, "e", { shiftKey: true, metaKey: true });
    expect(picked(v)).toEqual(["a", "d", "e"]);
  });

  test("a click on empty space clears, and one with Shift doesn't", () => {
    const v = start();
    press(v, "a");
    v.root.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    expect(picked(v)).toEqual(["a"]);
    v.root.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(picked(v)).toEqual([]);
  });

  test("a right-click keeps a selection it lands in", () => {
    expect(pickedForMenu(["a", "b"], "b")).toEqual(["a", "b"]);
    expect(pickedForMenu(["a", "b"], "c")).toEqual(["c"]);
  });
});

describe("keys", () => {
  test("there is one tab stop, and arrows pick as they move", async () => {
    const v = start();
    expect(v.root.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    v.part("item", "b")!.focus();
    await v.keys("ArrowDown");
    expect([focused(), picked(v)]).toEqual(["c", ["c"]]);
    await v.keys("End");
    expect([focused(), picked(v)]).toEqual(["e", ["e"]]);
    expect(v.root.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
  });

  test("Shift with the arrows extends from where it started, and goes back", async () => {
    const v = start();
    press(v, "b");
    v.part("item", "b")!.focus();
    await v.keys("Shift+ArrowDown", "Shift+ArrowDown");
    expect(picked(v)).toEqual(["b", "c", "d"]);
    await v.keys("Shift+ArrowUp");
    expect(picked(v)).toEqual(["b", "c"]);
    await v.keys("ArrowDown");
    expect(picked(v)).toEqual(["d"]);
  });

  test("⌘A picks everything, and again keeps it", async () => {
    const v = start();
    v.part("item", "b")!.focus();
    await v.keys("Control+a");
    expect(picked(v)).toHaveLength(5);
    await v.keys("Control+a");
    expect(picked(v)).toHaveLength(5);
  });

  test("with pickOnMove off, arrows only move and Space picks", async () => {
    const v = start({ pickOnMove: false });
    v.part("item", "a")!.focus();
    await v.keys("ArrowDown");
    expect([focused(), picked(v)]).toEqual(["b", []]);
    await v.keys("Space");
    expect(picked(v)).toEqual(["b"]);
    await v.keys("ArrowDown", "Shift+ArrowDown");
    expect(focused()).toBe("d");
  });

  test("a panel's own keys come first", async () => {
    const onItemKeyDown = vi.fn((e: KeyboardEvent) => e.key === "ArrowDown" && e.preventDefault());
    const v = start({ onItemKeyDown });
    v.part("item", "a")!.focus();
    await v.keys("ArrowDown");
    expect(focused()).toBe("a");
  });
});

describe("typing", () => {
  test("finds the next name that starts with it, and the same letter goes on", async () => {
    const v = start({}, NAMES);
    v.part("item", "Main.ts")!.focus();
    await v.keys("p");
    expect(focused()).toBe("Player");
    await v.keys("p");
    expect(focused()).toBe("player.ts");
    await v.keys("p");
    expect(focused()).toBe("Pause");
  });

  test("a panel's letters still join a search that's going", async () => {
    const onItemKeyDown = vi.fn((e: KeyboardEvent) => e.key === "l" && e.preventDefault());
    const v = start({ onItemKeyDown }, NAMES);
    v.part("item", "Main.ts")!.focus();
    await v.keys("l");
    expect(focused()).toBe("Main.ts");
    await v.keys("p", "l");
    expect(focused()).toBe("Player");
  });
});

describe("trees", () => {
  const rows: PickRow[] = [
    { key: "root", label: "Root", depth: 0, open: true },
    { key: "clone", label: "Clone", depth: 1, skip: true },
    { key: "one", label: "One", depth: 1, open: false },
    { key: "two", label: "Two", depth: 1, open: false },
    { key: "leaf", label: "Leaf", depth: 1 },
  ];
  const tree = (options: RowListOptions) =>
    start(
      { rows, ...options },
      rows.filter((r) => !r.skip).map((r) => r.key),
    );

  test("Right opens a branch or goes in, Left closes it or goes out, and * opens every one beside it", async () => {
    const onOpenChange = vi.fn();
    const v = tree({ onOpenChange });
    v.part("item", "root")!.focus();
    await v.keys("ArrowRight");
    expect(focused()).toBe("one");
    await v.keys("ArrowRight");
    expect(onOpenChange).toHaveBeenLastCalledWith(["one"], true);
    await v.keys("ArrowLeft");
    expect(focused()).toBe("root");
    await v.keys("ArrowLeft");
    expect(onOpenChange).toHaveBeenLastCalledWith(["root"], false);
    v.part("item", "leaf")!.focus();
    await v.keys("*");
    expect(onOpenChange).toHaveBeenLastCalledWith(["one", "two"], true);
  });

  test("Space picks a row up, the arrows place it, and Escape puts it back", async () => {
    const moves: [string, PickMove][] = [];
    const v = tree({
      onOpenChange: () => {},
      onReorder: (key, to) => !!moves.push([key, to]),
      canReorder: (key) => key !== "root",
    });
    v.part("item", "root")!.focus();
    await v.keys("Space");
    expect(v.state.moving).toBeNull();
    v.part("item", "leaf")!.focus();
    await v.keys("Space", "ArrowUp");
    expect(v.state.moving?.key).toBe("leaf");
    await v.keys("Escape");
    expect([v.state.moving, moves]).toEqual([null, []]);
    await v.keys("Space", "ArrowUp", "Space");
    expect(moves).toHaveLength(1);
    expect(moves[0]![0]).toBe("leaf");
    expect(moves[0]![1].parent).toBe("root");
    expect(moves[0]![1].rows.map((r) => r.key)).toEqual(["root", "clone", "one", "leaf", "two"]);
  });

  test("Enter doesn't pick a row up, since it opens things", async () => {
    const v = tree({ onReorder: () => true });
    v.part("item", "leaf")!.focus();
    await v.keys("Enter");
    expect(v.state.moving).toBeNull();
  });
});

describe("tiles", () => {
  // Three columns, two rows; the second row has two tiles.
  const tile = (key: string, col: number, row: number) => ({
    key,
    rect: { left: col * 50, top: row * 60, right: col * 50 + 46, bottom: row * 60 + 56 },
  });
  const tiles = [
    tile("a", 0, 0),
    tile("b", 1, 0),
    tile("c", 2, 0),
    tile("d", 0, 1),
    tile("e", 1, 1),
  ];
  const go = (from: number, y: number) => tileInDirection(tiles[from]!.rect, tiles, [0, y]);

  test("up and down keep the column, or take the nearest tile", () => {
    expect(go(1, 1)).toBe("e");
    expect(go(4, -1)).toBe("b");
    expect(go(2, 1)).toBe("e");
  });

  test("the edges have nowhere to go", () => {
    expect(go(0, -1)).toBeUndefined();
    expect(go(3, 1)).toBeUndefined();
  });
});

describe("the box", () => {
  const place = (v: View) => {
    v.root.getBoundingClientRect = () => new DOMRect(0, 0, 100, 200);
    Object.defineProperties(v.root, { clientWidth: { value: 100 }, clientHeight: { value: 200 } });
    ["a", "b", "c", "d", "e"].forEach((key, i) => {
      v.part("item", key)!.getBoundingClientRect = () => new DOMRect(0, i * 20, 50, 18);
    });
  };
  const at = (type: string, x: number, y: number, more: PointerEventInit = {}) =>
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      isPrimary: true,
      pointerId: 1,
      pointerType: "mouse",
      buttons: 1,
      clientX: x,
      clientY: y,
      ...more,
    });
  const draw = async (v: View, more: PointerEventInit = {}, end = "pointerup") => {
    v.root.dispatchEvent(at("pointerdown", 90, 70, more));
    document.dispatchEvent(at("pointermove", 20, 25, more));
    await new Promise((r) => requestAnimationFrame(r));
    document.dispatchEvent(at(end, 20, 25, more));
    // The click that a drag ends with is ignored until then.
    await new Promise((r) => setTimeout(r));
  };

  test("picks what it touches, and ⌘ or Shift adds to the selection", async () => {
    const v = start({ lasso: true });
    place(v);
    await draw(v);
    expect(picked(v)).toEqual(["b", "c", "d"]);
    press(v, "a");
    await draw(v, { metaKey: true });
    expect(picked(v)).toEqual(["a", "b", "c", "d"]);
  });

  test("a finger scrolls instead, and a list can leave it out", async () => {
    const v = start({ lasso: true });
    place(v);
    await draw(v, { pointerType: "touch" });
    expect(picked(v)).toEqual([]);
    v.unmount();
    const without = start();
    place(without);
    await draw(without);
    expect(picked(without)).toEqual([]);
  });

  test("a canceled box changes nothing", async () => {
    const v = start({ lasso: true });
    place(v);
    press(v, "e");
    await draw(v, {}, "pointercancel");
    expect(picked(v)).toEqual(["e"]);
  });
});

describe("a name edited in place", () => {
  const edit = () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    const taken = (name: string) => (name === "Taken" ? "There's already one" : undefined);
    const v = mount(
      inlineEdit,
      { value: "Old", onCommit, onCancel, problem: taken },
      `<root><input as="input" aria-label="Name"></input></root>`,
    );
    const input = v.part("input") as HTMLInputElement;
    const write = (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    return { v, input, write, onCommit, onCancel };
  };

  test("starts with the name selected, and Enter saves it trimmed", async () => {
    const { v, input, write, onCommit } = edit();
    expect([input.value, document.activeElement === input]).toEqual(["Old", true]);
    write(" New ");
    await v.keys("Enter");
    expect(onCommit).toHaveBeenCalledExactlyOnceWith("New");
    v.unmount();
  });

  test("Enter keeps a taken name open and says why, and leaving puts the old one back", async () => {
    const { v, input, write, onCommit, onCancel } = edit();
    write("Taken");
    expect(v.state.problem).toBe("There's already one");
    await v.keys("Enter");
    expect(onCommit).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    input.blur();
    expect(onCommit).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledOnce();
    v.unmount();
  });

  test("Escape, an empty name, and the same name change nothing", async () => {
    for (const [text, key] of [
      ["New", "Escape"],
      ["  ", "Enter"],
      ["Old", "Enter"],
    ] as const) {
      const { v, write, onCommit, onCancel } = edit();
      write(text);
      await v.keys(key);
      expect(onCommit).not.toHaveBeenCalled();
      expect(onCancel).toHaveBeenCalledOnce();
      v.unmount();
    }
  });
});
