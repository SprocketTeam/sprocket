// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type { FoundUsername } from "../src/lib/server/usernameSearch.ts";

const server = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("../src/lib/people/searchUsernames.ts", () => ({ searchUsernames: server.search }));

const { UsernameField } = await import("../src/lib/people/UsernameField.tsx");

const person = (username: string): FoundUsername => ({ username, color: "gray", badge: null });
const sent = vi.fn();
const picked = vi.fn();
let root: Root;

function Form() {
  const [typed, setTyped] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        sent(typed);
      }}
    >
      <UsernameField
        scope={{ for: "team", id: "t" }}
        value={typed}
        onChange={setTyped}
        onPick={(one) => picked(one.username)}
      />
    </form>
  );
}

const input = () => document.querySelector("input")!;
const options = () =>
  [...document.querySelectorAll("[role=option]")].map((option) => option.textContent);
const wait = (time: number) => act(() => vi.advanceTimersByTimeAsync(time));
function type(text: string) {
  act(() => {
    input().focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), text);
    input().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
  });
}
const press = (key: string) =>
  act(() => {
    input().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.clearAllMocks();
  Element.prototype.getAnimations = () => [];
  Element.prototype.scrollIntoView = () => {};
  server.search.mockResolvedValue([person("sam"), person("sammy")]);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  act(() => root.render(<Form />));
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.useRealTimers();
});

it("asks once typing stops, from three letters", async () => {
  type("sa");
  type("@sa");
  await wait(1000);
  expect(server.search).not.toHaveBeenCalled();
  type("sam");
  await wait(100);
  type("samm");
  await wait(1000);
  expect(server.search).toHaveBeenCalledTimes(1);
  expect(server.search.mock.calls[0]![0].data).toEqual({
    scope: { for: "team", id: "t" },
    text: "samm",
  });
  expect(options().length).toBe(2);
});

it("fills in the one they pick, and doesn't ask again for it", async () => {
  type("sam");
  await wait(1000);
  press("ArrowDown");
  press("ArrowDown");
  press("Enter");
  await wait(1000);
  expect(input().value).toBe("sammy");
  expect(picked).toHaveBeenCalledWith("sammy");
  expect(server.search).toHaveBeenCalledTimes(1);
  expect(options()).toEqual([]);
});

it("keeps what they type when nobody is found or the server doesn't answer", async () => {
  server.search.mockResolvedValue([]);
  type("nobody1");
  await wait(1000);
  expect(input().getAttribute("aria-expanded")).toBe("false");
  server.search.mockRejectedValue(new Error("No."));
  type("nobody2");
  await wait(1000);
  expect(input().value).toBe("nobody2");
  act(() => document.querySelector("form")!.requestSubmit());
  expect(sent).toHaveBeenCalledWith("nobody2");
});
