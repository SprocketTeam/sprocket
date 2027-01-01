// @vitest-environment jsdom
import type { ExtensionManifest, Permission } from "@sprocket/lang";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { createClient, type Client } from "../src/extensions/client.ts";
import { parseClipboardMessage } from "../src/extensions/clipboard.ts";
import { disconnect, Endpoint, setGrants } from "../src/extensions/host.ts";

vi.hoisted(() => {
  globalThis.matchMedia ??= () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as never;
});

const ID = "test.clipboard";
const clipboard = { text: "", readText: vi.fn(), writeText: vi.fn() };

/** An extension and the host, talking in copies of their messages as a worker does. */
async function connect(permissions: Permission[], granted = permissions) {
  const manifest = {
    id: ID,
    name: "Clip",
    version: "1.0.0",
    publisher: "Test",
    description: "",
    permissions,
    contributes: {},
  } satisfies ExtensionManifest;
  const client: Client = createClient((message) =>
    queueMicrotask(() => endpoint.receive(structuredClone(message))),
  );
  const endpoint: Endpoint = new Endpoint(manifest, (message) =>
    queueMicrotask(() => client.receive(structuredClone(message))),
  );
  setGrants(ID, granted);
  endpoint.adopt();
  await Promise.resolve();
  return client;
}

beforeEach(() => {
  clipboard.text = "copied";
  clipboard.readText.mockReset().mockImplementation(async () => clipboard.text);
  clipboard.writeText.mockReset().mockImplementation(async (text: string) => {
    clipboard.text = text;
  });
  Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
});
afterEach(() => disconnect(ID));

test("reads and changes the clipboard's text", async () => {
  const { api } = await connect(["clipboard"]);
  expect(await api.clipboard.readText()).toBe("copied");
  await api.clipboard.writeText("new");
  expect(clipboard.text).toBe("new");
});

test("does nothing without the permission, also when it skips the extension's own check", async () => {
  const client = await connect(["clipboard"], []);
  await expect(client.api.clipboard.readText()).rejects.toThrow("isn't allowed to read");
  await expect(client.ask("clipboard-read", {})).rejects.toThrow("isn't allowed to");
  await expect(client.ask("clipboard-write", { text: "x" })).rejects.toThrow("isn't allowed to");
  expect(clipboard.readText).not.toHaveBeenCalled();
  expect(clipboard.writeText).not.toHaveBeenCalled();
});

test("passes on why the browser refused", async () => {
  const { api } = await connect(["clipboard"]);
  clipboard.readText.mockRejectedValue(
    new DOMException("Read permission denied.", "NotAllowedError"),
  );
  await expect(api.clipboard.readText()).rejects.toThrow(
    "Couldn't read the clipboard: Read permission denied.",
  );
  Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
  await expect(api.clipboard.writeText("x")).rejects.toThrow(
    "This browser can't change the clipboard here.",
  );
});

test("takes text only", () => {
  expect(parseClipboardMessage({ type: "clipboard-write", call: 1, text: 5 })).toBeUndefined();
  expect(parseClipboardMessage({ type: "clipboard-write", call: "1", text: "a" })).toBeUndefined();
  expect(parseClipboardMessage({ type: "clipboard-read", call: 1 })).toEqual({
    type: "clipboard-read",
    call: 1,
  });
});
