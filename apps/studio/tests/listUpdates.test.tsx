// @vitest-environment jsdom
import { RowList, RowListItem } from "@sprocket/ui/chrome/row-list";
import type { PickRow } from "@sprocket/ui/lib/row-list";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { useBackpack } from "../src/editor/canvas/backpack.ts";
import { addToBackpack, removeFromBackpack } from "../src/project/backpackStore.ts";

let root: Root;
let box: HTMLElement;
const reveal = vi.fn();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Element.prototype.scrollIntoView = function (this: Element) {
    reveal((this as HTMLElement).dataset.key);
  };
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  reveal.mockClear();
  vi.unstubAllGlobals();
});

const rowsOf = (...keys: string[]): PickRow[] => keys.map((key) => ({ key, label: key }));

const show = (rows: PickRow[], active: string) =>
  act(async () =>
    root.render(
      <RowList role="tree" aria-label="Nodes" rows={rows} value={[active]} active={active}>
        {rows.map(({ key }) => (
          <RowListItem key={key} value={key} role="treeitem">
            {key}
          </RowListItem>
        ))}
      </RowList>,
    ),
  );

test("a list scrolls to the active row when it changes, not when other rows come and go", async () => {
  await show(rowsOf("Player", "Coins"), "Player");
  expect(reveal.mock.calls).toEqual([["Player"]]);
  await show(rowsOf("Player", "Coins", "clone 1"), "Player");
  await show(rowsOf("Player", "Coins", "clone 1", "clone 2"), "Player");
  expect(reveal).toHaveBeenCalledTimes(1);
  await show(rowsOf("Player", "Coins"), "Coins");
  expect(reveal.mock.lastCall).toEqual(["Coins"]);
});

test("a row that isn't listed yet is scrolled to when it appears", async () => {
  await show(rowsOf("Level"), "Player");
  expect(reveal).not.toHaveBeenCalled();
  await show(rowsOf("Level", "Player"), "Player");
  expect(reveal.mock.calls).toEqual([["Player"]]);
});

test("the workspace's backpack shows what's added and removed while it's on screen", async () => {
  const Names = () =>
    useBackpack()
      .map((item) => item.name)
      .join(", ") || "empty";
  await act(async () => root.render(<Names />));
  expect(box.textContent).toBe("empty");
  const item = {
    id: "one",
    name: "Jump",
    kind: "stack",
    count: 1,
    savedAt: 1,
    blocks: [],
  } as const;
  await act(async () => void addToBackpack({ ...item, blocks: [] }));
  expect(box.textContent).toBe("Jump");
  await act(async () => void removeFromBackpack("one"));
  expect(box.textContent).toBe("empty");
});
