import { describe, expect, test } from "vite-plus/test";
import {
  clearHeldKeys,
  clearPressTimes,
  isKeyDown,
  keyPressTime,
  trackHeldKeys,
} from "../src/editor/scene/heldKeys.ts";

const key = (type: string, k: string, extra: Partial<KeyboardEvent> = {}) =>
  Object.assign(new Event(type), { key: k, code: "", ...extra });

describe("held keys", () => {
  test("a key keeps the time it was last pressed, from the event and not its repeats", () => {
    const app = new EventTarget();
    const stop = trackHeldKeys([app]);
    const at = (k: string, extra: Partial<KeyboardEvent>) => {
      const event = key("keydown", k, extra);
      const { timeStamp } = event;
      Object.defineProperty(event, "timeStamp", { value: timeStamp - 500 });
      app.dispatchEvent(event);
    };
    expect(keyPressTime("Space")).toBe(0);
    at(" ", { code: "Space" });
    const pressed = keyPressTime("Space");
    expect(Date.now() / 1000 - pressed).toBeCloseTo(0.5, 1);
    app.dispatchEvent(key("keydown", " ", { code: "Space", repeat: true }));
    expect(keyPressTime("Space")).toBe(pressed);
    at("Shift", { code: "ShiftLeft" });
    expect(keyPressTime("Shift")).toBeGreaterThan(0);
    clearHeldKeys();
    expect(keyPressTime("Mod+Space")).toBe(pressed);
    clearPressTimes();
    expect(keyPressTime("Space")).toBe(0);
    stop();
  });

  test("a key held in the app counts until it's let go, whatever its case", () => {
    const app = new EventTarget();
    const stop = trackHeldKeys([app]);
    app.dispatchEvent(key("keydown", " "));
    app.dispatchEvent(key("keydown", "a"));
    expect(isKeyDown("Space")).toBe(true);
    expect(isKeyDown("A")).toBe(true);
    expect(isKeyDown("ArrowLeft")).toBe(false);
    app.dispatchEvent(key("keyup", "a"));
    expect(isKeyDown("A")).toBe(false);
    clearHeldKeys();
    expect(isKeyDown("Space")).toBe(false);
    stop();
  });

  test("keys are physical, so Shift doesn't change which one is held", () => {
    const app = new EventTarget();
    const stop = trackHeldKeys([app]);
    app.dispatchEvent(key("keydown", "!", { code: "Digit1", shiftKey: true }));
    app.dispatchEvent(key("keydown", "W", { code: "KeyW", shiftKey: true }));
    expect(isKeyDown("1")).toBe(true);
    expect(isKeyDown("w")).toBe(true);
    expect(isKeyDown("Shift+W")).toBe(true);
    expect(isKeyDown("Mod+W")).toBe(false);
    app.dispatchEvent(key("keyup", "w", { code: "KeyW" }));
    expect(isKeyDown("W")).toBe(false);
    clearHeldKeys();
    stop();
  });

  test("combos need their modifiers, and arrow names take short forms", () => {
    const app = new EventTarget();
    const stop = trackHeldKeys([app]);
    app.dispatchEvent(key("keydown", "ArrowUp", { code: "ArrowUp" }));
    expect(isKeyDown("up")).toBe(true);
    expect(isKeyDown("ArrowUp")).toBe(true);
    app.dispatchEvent(key("keydown", "Meta", { code: "MetaLeft", metaKey: true }));
    app.dispatchEvent(key("keydown", "s", { code: "KeyS", metaKey: true }));
    expect(isKeyDown("Mod+S")).toBe(true);
    // A Mac drops the S keyup while Command is down; letting go of Command clears it.
    app.dispatchEvent(key("keyup", "Meta", { code: "MetaLeft" }));
    expect(isKeyDown("S")).toBe(false);
    expect(isKeyDown("ArrowUp")).toBe(false);
    clearHeldKeys();
    stop();
  });
});
