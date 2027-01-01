// @vitest-environment jsdom
import type { ExtensionManifest, Permission } from "@sprocket/lang";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

vi.hoisted(() => {
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
  globalThis.matchMedia ??= () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as never;
});
vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => undefined }));

const { createClient } = await import("../src/extensions/client.ts");
const { disconnect, Endpoint, setGrants } = await import("../src/extensions/host.ts");
const { Messages } = await import("../src/extensions/devtools/Messages.tsx");
const { allMessages, clearMessages, logMessage, watchMessages } =
  await import("../src/extensions/messages.ts");

const ID = "test.messages";
const SECRET = "hunter2hunter2";

async function connect(permissions: Permission[], granted = permissions) {
  const manifest = {
    id: ID,
    name: "Chatty",
    version: "1.0.0",
    publisher: "Test",
    description: "",
    permissions,
    contributes: {},
  } satisfies ExtensionManifest;
  const client = createClient((message) =>
    queueMicrotask(() => endpoint.receive(structuredClone(message))),
  );
  const endpoint = new Endpoint(manifest, (message) =>
    queueMicrotask(() => client.receive(structuredClone(message))),
  );
  setGrants(ID, granted);
  endpoint.adopt();
  await Promise.resolve();
  return { ...client, endpoint };
}

let stop: (() => void) | undefined;
const watch = () => (stop = watchMessages());
const lines = () => {
  vi.advanceTimersByTime(100);
  return allMessages().toReversed();
};
const kinds = () => lines().map((l) => `${l.from}: ${l.kind}`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  clearMessages();
});
afterEach(() => {
  stop?.();
  stop = undefined;
  disconnect(ID);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("keeps messages both ways, only while something watches", async () => {
  const { api } = await connect(["storage"]);
  await api.storage.get("before");
  expect(lines()).toEqual([]);
  watch();
  await api.storage.get("best");
  expect(kinds()).toEqual(["extension: storage-get", "studio: reply to storage-get"]);
  expect(JSON.parse(lines()[0]!.detail)).toEqual({ key: "best" });
  stop!();
  await api.storage.get("after");
  expect(lines()).toHaveLength(2);
});

test("private values never get in", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ note: SECRET }, { headers: { "content-type": "application/json" } }),
  );
  Object.defineProperty(navigator, "clipboard", {
    value: { readText: async () => SECRET, writeText: async () => {} },
    configurable: true,
  });
  const client = await connect(["storage", "account", "clipboard", "network"]);
  const { api, endpoint } = client;
  watch();
  await api.storage.set("login", SECRET);
  expect(await api.storage.get("login")).toBe(SECRET);
  expect((await api.account.fetch("/a", { method: "POST", body: SECRET })).body).toBeTruthy();
  await api.clipboard.writeText(SECRET);
  expect(await api.clipboard.readText()).toBe(SECRET);
  await client.ask("fetch", { url: `https://x.test/?key=${SECRET}`, method: "POST", body: SECRET });
  api.log(`password: ${SECRET}`);
  api.log(`{"accessToken":"${SECRET}"} Bearer ${SECRET}`);
  endpoint.post({ type: "command", id: "go", nested: [{ apiKey: SECRET }] });
  await Promise.resolve();
  expect(kinds()).toContain("studio: reply to account-fetch");
  expect(kinds()).toContain("studio: reply to clipboard-read");
  expect(kinds()).toContain("studio: reply to fetch");
  expect(JSON.stringify(lines())).not.toContain(SECRET);
});

test("an answer to a call nobody saw is hidden", async () => {
  const { endpoint } = await connect([]);
  watch();
  logMessage(endpoint, "studio", { type: "reply", call: 9, value: { body: SECRET } });
  expect(JSON.stringify(lines())).not.toContain(SECRET);
  expect(lines()[0]!.kind).toBe("reply");
});

test("what a permission refused shows only what was tried", async () => {
  const client = await connect(["storage"], []);
  watch();
  await expect(client.ask("storage-set", { key: "mine", value: '"x"' })).rejects.toThrow(
    "isn't allowed",
  );
  const [tried] = lines();
  expect(tried).toMatchObject({ kind: "storage-set", refused: true, text: "", detail: "{}" });
});

test("caps how many and how big", async () => {
  const { endpoint } = await connect([]);
  watch();
  const big = Array.from({ length: 5000 }, () => ({ text: "a b ".repeat(5000) }));
  for (let i = 0; i < 600; i++) logMessage(endpoint, "studio", { type: "command", big });
  expect(lines()).toHaveLength(500);
  expect(lines()[0]!.detail.length).toBeLessThan(12_000);
  expect(lines()[0]!.text.length).toBeLessThanOrEqual(160);
});

test("the tab filters messages, shows one's details, and clears them", async () => {
  const size = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(400);
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  const { endpoint } = await connect([]);
  await act(async () => root.render(<Messages shown />));
  expect(box.textContent).toContain("No messages yet");
  await act(async () => {
    endpoint.post({ type: "command", id: "first" });
    endpoint.post({ type: "panel-open", panel: "second" });
    vi.advanceTimersByTime(100);
  });
  const input = box.querySelector("input")!;
  const type = (text: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  await type("nothing like it");
  expect(box.textContent).toContain("No matches");
  await type("first");
  expect(box.textContent).not.toContain("No matches");
  const row = [...box.querySelectorAll<HTMLElement>("[data-key]")].find((el) =>
    el.textContent?.includes("command"),
  );
  await act(async () => {
    for (const name of ["pointerdown", "pointerup", "click"])
      row!.dispatchEvent(new MouseEvent(name, { bubbles: true, cancelable: true }));
  });
  const details = box.querySelector("[aria-label='Message details']");
  expect(JSON.parse(details!.textContent!)).toEqual({ id: "first" });
  await type("");
  await act(async () => box.querySelector<HTMLElement>("[aria-label='Clear messages']")!.click());
  expect(box.textContent).toContain("No messages yet");
  await act(async () => root.unmount());
  size.mockRestore();
  endpoint.post({ type: "command", id: "closed" });
  expect(lines()).toEqual([]);
});
