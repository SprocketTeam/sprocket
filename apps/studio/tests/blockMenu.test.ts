import type { ListKeys } from "@sprocket/ui/lib/list-keys";
import { check } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { browsable, completionsAt } from "../src/blocks/completion.ts";
import {
  DOCK,
  dockGrowth,
  groupRows,
  layoutMenu,
  pastDragRadius,
  pointerMoved,
  railKey,
  railScroll,
} from "../src/editor/canvas/blockMenu.ts";
import { crewScript } from "../src/project/sample.ts";

function menu() {
  const program = crewScript();
  return layoutMenu(groupRows(browsable(completionsAt(program, check(program), { kind: "top" }))));
}

describe("add block menu", () => {
  test("lines follow the shown order, and items index into it", () => {
    const layout = menu();
    expect(layout.names.length).toBeGreaterThan(3);
    layout.items.forEach((item, i) => {
      const line = layout.lines[layout.lineOfItem[i]!]!;
      expect(line.kind === "item" && line.item).toBe(item);
      expect(line.kind === "item" && line.index).toBe(i);
    });
    layout.headers.forEach((h, s) => {
      expect(layout.lines[h]).toMatchObject({ kind: "section", section: s });
      expect(layout.lineOfItem[layout.firstItem[s]!]).toBeGreaterThan(h);
    });
  });

  test("hats sit under Events, not Records", () => {
    const program = crewScript();
    const items = completionsAt(program, check(program), { kind: "top" });
    const place = (key: string) => {
      const layout = layoutMenu(groupRows(browsable(items).filter((c) => c.key === key)));
      return layout.names;
    };
    expect(place("top:key")).toEqual(["Events"]);
    expect(place("top:record")).toEqual(["Records"]);
  });

  test("the dock grows only over its strip, from the end the pointer comes in at", () => {
    const count = 6;
    const strip = 2 * DOCK.pad + count * DOCK.row + (count - 1) * DOCK.gap;
    const height = 384;
    expect(dockGrowth(count, -1, height)).toBeNull();
    expect(dockGrowth(count, strip + 20, height)).toBeNull();
    expect(dockGrowth(count, 0, height)!.growth.every((m) => m === 0)).toBe(true);
    const top = dockGrowth(count, 6, height)!.growth;
    expect(top[0]).toBeGreaterThan(0);
    expect(Math.max(...top)).toBe(top[0]);
    const bottom = dockGrowth(count, strip - 6, height)!.growth;
    expect(Math.max(...bottom)).toBe(bottom[count - 1]);
    const third = DOCK.pad + 2 * (DOCK.row + DOCK.gap) + DOCK.row / 2;
    expect(dockGrowth(count, third, height)!.growth[2]).toBeCloseTo(1);
  });

  const keys = (key: string, held: Partial<ListKeys> = {}): ListKeys => ({
    key,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    ...held,
  });

  test("Option and an arrow go to the rail's ends, and Command does nothing without groups", () => {
    expect(railKey(keys("ArrowDown", { altKey: true }), 1, 4)).toEqual({ to: 3 });
    expect(railKey(keys("ArrowUp", { altKey: true }), 2, 4)).toEqual({ to: 0 });
    const mac = /Mac/.test(navigator.userAgent);
    expect(railKey(keys("ArrowDown", { metaKey: mac, ctrlKey: !mac }), 1, 4)).toBeNull();
  });

  test("the category rail walks with arrows, wraps, and Right or Enter goes into the list", () => {
    expect(railKey(keys("ArrowDown"), 0, 4)).toEqual({ to: 1 });
    expect(railKey(keys("ArrowDown"), 3, 4)).toEqual({ to: 0 });
    expect(railKey(keys("ArrowUp"), 0, 4)).toEqual({ to: 3 });
    expect(railKey(keys("Home"), 2, 4)).toEqual({ to: 0 });
    expect(railKey(keys("End"), 0, 4)).toEqual({ to: 3 });
    expect(railKey(keys("ArrowRight"), 1, 4)).toBe("enter");
    expect(railKey(keys("Enter"), 1, 4)).toBe("enter");
    expect(railKey(keys("Tab"), 1, 4)).toBe("leave");
    expect(railKey(keys("a"), 1, 4)).toBeNull();
    expect(railKey(keys("ArrowDown"), 0, 0)).toBeNull();
  });

  test("the rail scrolls only as far as the category needs", () => {
    expect(railScroll(0, 0, 200)).toBe(0);
    expect(railScroll(3, 0, 200)).toBe(0);
    const end = 2 * DOCK.pad + 20 * (DOCK.row + DOCK.gap) - DOCK.gap;
    expect(railScroll(19, 0, 200)).toBe(end - 200);
    expect(railScroll(2, 300, 200)).toBe(2 * (DOCK.row + DOCK.gap));
  });

  test("an event from the same spot isn't the pointer moving", () => {
    const at = { clientX: 10, clientY: 10 };
    expect(pointerMoved(null, at)).toBe(true);
    expect(pointerMoved(at, { ...at })).toBe(false);
    expect(pointerMoved(at, { clientX: 10, clientY: 11 })).toBe(true);
  });

  test("a press on a row becomes a drag only past the radius", () => {
    const down = { clientX: 10, clientY: 10 };
    expect(pastDragRadius(down, { clientX: 13, clientY: 13 }, 5)).toBe(false);
    expect(pastDragRadius(down, { clientX: 16, clientY: 10 }, 5)).toBe(true);
  });
});
