import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";
import { loadSandboxed } from "../src/extensions/sandbox.ts";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const sources = globSync(["apps/studio/src/**/*.{ts,tsx}", "packages/*/src/**/*.{ts,tsx}"], {
  cwd: root,
}).map((path) => ({ path, text: readFileSync(`${root}/${path}`, "utf8") }));
const withText = (pattern: RegExp) =>
  sources.filter(({ text }) => pattern.test(text)).map(({ path }) => path);

test("only the dev server loads the agent bridge", () => {
  expect(withText(/@ui-sdk\/(core|react)\/agent"/)).toEqual(["packages/ui/src/lib/agent.ts"]);
  expect(withText(/@sprocket\/ui\/lib\/agent"/)).toEqual(["apps/studio/src/devtools/agent.ts"]);
  expect(withText(/devtools\/agent\.ts"/)).toEqual(["apps/studio/src/studio.tsx"]);
  const studio = sources.find(({ path }) => path.endsWith("studio/src/studio.tsx"))!.text;
  expect(studio).toMatch(
    /if \(import\.meta\.env\.DEV[^)]*\)[^;]*import\("\.\/devtools\/agent\.ts"\)/,
  );
});

test("no frame that runs someone's code shares the studio's origin", () => {
  expect(withText(/allow-same-origin(?!.*never)/)).toEqual([]);
});

test("an extension without the sandbox takes the bridge away for good", async () => {
  const page = globalThis as { __SPROCKET_AGENT__?: unknown; seen?: unknown };
  page.__SPROCKET_AGENT__ = {};
  const code = `globalThis.seen = globalThis.__SPROCKET_AGENT__;
    try { globalThis.__SPROCKET_AGENT__ = "again"; } catch {}
    Sprocket.register({ id: "x", name: "X", version: "1.0.0", blocks: [] });`;
  await loadSandboxed(code, [], { unsandboxed: true }).catch(() => {});
  expect("seen" in page).toBe(true);
  expect(page.seen).toBeUndefined();
  expect(page.__SPROCKET_AGENT__).toBeUndefined();
});
