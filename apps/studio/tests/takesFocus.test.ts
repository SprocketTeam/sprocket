// @vitest-environment jsdom
import { expect, test } from "vite-plus/test";
import { takesFocus } from "../src/editor/panels/useEngagedKeys.ts";

test("a press in a panel's own list doesn't take focus from the list", () => {
  document.body.innerHTML = `<div id="lane"></div><input id="field">
    <div role="listbox"><div role="option"><span id="option"></span></div></div>
    <div role="menu"><div id="row"></div></div>`;
  const press = (id: string) => takesFocus(document.getElementById(id));
  expect(press("lane")).toBe(true);
  for (const id of ["field", "option", "row"]) expect(press(id), id).toBe(false);
});
