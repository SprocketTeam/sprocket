// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vite-plus/test";

vi.hoisted(() => {
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});
vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => undefined }));

const { SpriteLayout } = await import("../src/editor/panels/sprite/SpriteLayout.tsx");
const { BitmapOptions } = await import("../src/editor/panels/sprite/BitmapOptions.tsx");
const { bitmapStyles } = await import("../src/editor/panels/sprite/toolStyles.ts");
const { Timeline } = await import("../src/editor/panels/animation/Timeline.tsx");
const { createNode } = await import("../src/project/model.ts");
const { SnapToggle } = await import("../src/ui/SnapToggle.tsx");

const nameOf = (el: Element | null) =>
  el?.getAttribute("aria-label") ?? el?.closest("label")?.textContent;
const press = (key: string) =>
  act(async () => {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });

test("the Sprite Editor's bars are one tab stop each, and take the arrows only from the keyboard", async () => {
  const onKey = vi.fn((e: KeyboardEvent) => e.stopPropagation());
  const setStyle = vi.fn();
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  await act(async () =>
    root.render(
      <SpriteLayout
        asset={{ id: "a", name: "a.png", type: "image/png", size: 1 }}
        options={<BitmapOptions tool="fill" style={bitmapStyles.fill} setStyle={setStyle} />}
        actions={null}
        tools={[]}
        tool="fill"
        onTool={() => {}}
        onKey={onKey}
        side={null}
        problem=""
        controls={
          <SnapToggle on onOnChange={() => {}} amount="8" amounts={["8"]} onAmount={() => {}} />
        }
      >
        {null}
      </SpriteLayout>,
    ),
  );
  const [options, view] = [...box.querySelectorAll("[role=toolbar]")];
  const stops = (bar: Element) =>
    [...bar.querySelectorAll<HTMLElement>("button")].filter((el) => el.tabIndex === 0);
  expect(stops(view!).map(nameOf)).toEqual(["Snap"]);
  const switches = [...options!.querySelectorAll<HTMLElement>("[role=switch]")];
  expect(switches).toHaveLength(3);
  expect(stops(options!).filter((el) => !el.closest("[data-slot=input-group]"))).toEqual([
    switches[0],
  ]);

  await act(async () => switches[0]!.focus());
  await press("ArrowRight");
  expect(document.activeElement).toBe(switches[1]);
  await press("End");
  expect(nameOf(document.activeElement)).toBe("Colors and Layers");
  await press("ArrowLeft");
  expect(nameOf(document.activeElement)).toBe("Redo");
  expect(onKey).not.toHaveBeenCalled();
  await act(async () => stops(view!)[0]!.focus());
  await press("ArrowRight");
  expect(nameOf(document.activeElement)).toBe("Snap Amount");
  await act(async () => switches[1]!.click());
  expect(setStyle).toHaveBeenCalledTimes(1);

  await act(async () => box.querySelector<HTMLElement>("[aria-label=Redo]")!.focus());
  await act(async () => {
    document.activeElement!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  });
  await press("ArrowLeft");
  expect(onKey).toHaveBeenCalledTimes(1);
  await press("Tab");
  onKey.mockClear();
  await press("ArrowLeft");
  expect(onKey).not.toHaveBeenCalled();
  expect(nameOf(document.activeElement)).toBe("Undo");
  await act(async () => root.unmount());
});

test("the timeline's bar takes the arrows from the keyboard, and scrubs after a click", async () => {
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  await act(async () =>
    root.render(
      <Timeline
        sprite={createNode("Sprite", "Hero")}
        animation={createNode("Animation", "idle")}
        lead={null}
      />,
    ),
  );
  const bar = box.querySelector("[role=toolbar]")!;
  const button = (name: string) => bar.querySelector<HTMLElement>(`[aria-label="${name}"]`)!;
  const time = () => button("Time in seconds").textContent;
  await act(async () => button("Back to Start").focus());
  await press("ArrowRight");
  expect(nameOf(document.activeElement)).toBe("Play");
  expect(time()).toBe("0.00");
  await act(async () => {
    button("Play").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    button("Play").focus();
  });
  await press("ArrowRight");
  expect(nameOf(document.activeElement)).toBe("Play");
  expect(time()).toBe("0.02");
  await act(async () => root.unmount());
});
