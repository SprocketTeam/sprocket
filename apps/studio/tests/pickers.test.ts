// @vitest-environment jsdom
import { b } from "@sprocket/lang";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { ScreenView } from "../src/editor/scene/screen/ScreenView.tsx";
import { createNode, type PropValue, type SceneNode } from "../src/project/model.ts";
import { iconPath, iconsOf } from "../src/project/icons.ts";
import { iconSet } from "../src/project/iconSet.ts";
import { AppSession } from "../src/project/session.ts";
import { store } from "../src/project/store.ts";
import { findIcons } from "../src/ui/findIcons.ts";
import { oneScene } from "./project.ts";

const runner = vi.hoisted(() => ({ session: undefined as unknown }));
vi.mock("../src/editor/scene/runner.ts", async (original) => {
  const real = await original<typeof import("../src/editor/scene/runner.ts")>();
  const now = () => runner.session as AppSession;
  return {
    ...real,
    inputValue: (...args: Parameters<AppSession["input"]>) => now().input(...args),
    pressButton: (name: string, group = "", id?: string) => now().press(name, group, id),
    focusControl: (name: string, group: string, on: boolean, id?: string) =>
      now().focus(name, group, on, id),
  };
});
vi.hoisted(() => {
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
  window.matchMedia = (() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })) as never;
  Element.prototype.scrollIntoView = () => {};
});

const node = (
  type: Parameters<typeof createNode>[0],
  name: string,
  props: Record<string, PropValue> = {},
  children: SceneNode[] = [],
): SceneNode => {
  const made = createNode(type, name);
  return { ...made, props: { ...made.props, ...props }, children };
};

const picker = () =>
  node("Combobox", "Lists", { options: ["Home", "School"], value: "Home" }, [
    node("Option", "Starred", { text: "Starred", icon: "star-line" }),
    node("Container", "Nothing", {}, [
      node("Option", "Create", { text: "Create it", action: true, noMatches: true }),
    ]),
    node("Option", "New", { text: "New list…", action: true }),
  ]);

let root: Root | undefined;
let box: HTMLElement;
let workspaces = 0;

function open(target: SceneNode, running: boolean, selectedId?: string) {
  const project = oneScene(node("Container", "Page", {}, [target]));
  store.openWorkspace(`pickers-${++workspaces}`, () => project);
  const scene = store.state.project.scenes[0]!;
  const session = new AppSession(store.state.project, { print() {}, error() {}, info() {} });
  runner.session = session;
  if (running) session.run(scene.id);
  const heard: string[] = [];
  const emit = session.emit.bind(session);
  session.emit = (name, signal, ...rest) => {
    heard.push(`${name}.${signal}`);
    return emit(name, signal, ...rest);
  };
  const sync = () => {
    store.setRunning(running);
    if (running)
      store.setApp(session.live, session.clones, session.view, session.sceneId, session.tree, true);
  };
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  act(() => {
    sync();
    root!.render(createElement(ScreenView, { scene, selectedId }));
  });
  const input = () => box.querySelector("input")!;
  const key = (name: string) =>
    act(() => {
      input().dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));
      sync();
    });
  const type = (text: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        input(),
        text,
      );
      input().dispatchEvent(new Event("input", { bubbles: true }));
      sync();
    });
  const rows = () =>
    [...document.querySelectorAll("[role=listbox] [role=option]")].map((r) => r.textContent);
  const prop = (name: string) => session.prop(target.id, name);
  return { heard, key, type, rows, prop, input };
}

afterEach(() => {
  act(() => root?.unmount());
  box.remove();
  store.setRunning(false);
});

describe("Combobox", () => {
  test("lists its options, the Options inside it, and an action at the bottom", () => {
    const { key, rows, prop, heard } = open(picker(), true);
    expect(rows()).toEqual([]);
    key("ArrowDown");
    expect(rows()).toEqual(["Home", "School", "Starred", "New list…"]);
    key("ArrowDown");
    key("ArrowDown");
    key("Enter");
    expect(prop("value")).toBe("Starred");
    expect(heard).toContain("Starred.pressed");
    expect(heard).toContain("Lists.changed");
    expect(rows()).toEqual([]);
  });

  test("shows its empty state when nothing matches, and picking an action keeps the value", () => {
    const { key, type, rows, prop, heard } = open(picker(), true);
    type("sch");
    expect(rows()).toEqual(["School", "New list…"]);
    type("Books");
    expect(rows()).toEqual(["Create it", "New list…"]);
    expect(prop("search")).toBe("Books");
    expect(heard).toContain("Lists.searched");
    key("Enter");
    expect(heard).toContain("Create.pressed");
    expect(prop("value")).toBe("Home");
    // A script that hears it can still read what was typed.
    expect(prop("search")).toBe("Books");
    expect(rows()).toEqual([]);
  });

  test("shows an option that a script pushed to its list", () => {
    const { key, rows, prop } = open(picker(), true);
    key("ArrowDown");
    key("Escape");
    (prop("options") as string[]).push("Garden");
    act(() => {
      const [page] = store.state.project.scenes;
      const { live } = store.state;
      const id = Object.keys(live!).find((k) => live![k]!.options)!;
      store.setApp(
        { ...live, [id]: { ...live![id] } },
        [],
        undefined as never,
        page!.id,
        null,
        true,
      );
    });
    key("ArrowDown");
    expect(rows()).toContain("Garden");
  });

  test("Escape closes it without a change", () => {
    const { key, type, rows, prop, input } = open(picker(), true);
    type("sch");
    key("Escape");
    expect(rows()).toEqual([]);
    expect(prop("value")).toBe("Home");
    expect(input().value).toBe("Home");
  });

  test("while editing, its list shows with it or a node inside it selected", () => {
    const target = picker();
    open(target, false, "");
    expect(box.textContent).not.toContain("New list…");
    act(() => root!.unmount());
    open(target, false, target.children[2]!.id);
    expect(box.textContent).toContain("New list…");
    expect(box.textContent).toContain("Create it");
  });
});

test("a button with only an icon has the name screen readers use", () => {
  open(node("Button", "Copy", { text: "", icon: "file-copy-line", alt: "Copy code" }), true);
  const button = box.querySelector("button")!;
  expect(button.getAttribute("aria-label")).toBe("Copy code");
  expect(button.querySelector("svg")).toBeTruthy();
});

describe("icons", () => {
  test("every Remix icon is found by the name its site uses", () => {
    expect(iconSet().size).toBeGreaterThan(3000);
    for (const name of ["pencil-line", "arrow-down-s-line", "24-hours-line", "link"])
      expect(iconSet().get(name)).toMatch(/^M/);
  });

  test("an export has only the icons its nodes and scripts name", async () => {
    const project = oneScene(node("Button", "Play", { icon: "play-line" }));
    project.files = [
      {
        id: "f1",
        name: "Main",
        layout: {},
        program: b.program({
          scripts: [b.onStart([b.setProp("Play", "icon", b.text("pause-line"))])],
        }),
      },
    ];
    expect(Object.keys(await iconsOf(project)).sort()).toEqual(["pause-line", "play-line"]);
    expect(iconPath("nope-line")).toBeUndefined();
  });

  test("the picker finds icons by any words, line icons first", () => {
    const names = [...iconSet().keys()];
    expect(findIcons(names, "pencil")[0]).toBe("pencil-line");
    expect(findIcons(names, "line delete")).toContain("delete-bin-line");
    expect(findIcons(names, "qqq")).toEqual([]);
  });
});
