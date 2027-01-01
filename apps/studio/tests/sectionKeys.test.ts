// @vitest-environment jsdom
import { expect, test } from "vite-plus/test";
import { moveBetweenSections } from "../src/editor/panels/inspector/sectionKeys.ts";

test("the arrow keys go from one inspector section to the next, and around", () => {
  document.body.innerHTML = `<div data-inspector>
    <div><button data-section id="a"></button><input id="field" /></div>
    <div><button data-section id="b"></button></div>
    <div><button data-section id="c"></button></div>
  </div>`;
  const press = (key: string) => {
    let stopped = false;
    moveBetweenSections({
      key,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      currentTarget: document.activeElement!,
      preventDefault: () => (stopped = true),
    });
    return [document.activeElement!.id, stopped];
  };
  document.getElementById("a")!.focus();
  expect(press("ArrowDown")).toEqual(["b", true]);
  expect(press("End")).toEqual(["c", true]);
  expect(press("ArrowDown")).toEqual(["a", true]);
  expect(press("ArrowUp")).toEqual(["c", true]);
  expect(press("Home")).toEqual(["a", true]);
  expect(press("Enter")).toEqual(["a", false]);
});
