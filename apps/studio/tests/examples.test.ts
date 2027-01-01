import { expect, test, vi } from "vite-plus/test";

const env = vi.hoisted(() => ({
  ASSETS: { fetch: async (request: Request) => new Response(request.url, { status: 200 }) },
}));
vi.mock("cloudflare:workers", () => ({ env }));

const { exampleFile } = await import("../src/examples.ts");

test("example projects can be downloaded from any origin, and nothing else is touched", async () => {
  const example = await exampleFile(new Request("https://studio.test/examples/a.sprocket"));
  expect(example?.headers.get("Access-Control-Allow-Origin")).toBe("*");
  expect(await example?.text()).toBe("https://studio.test/examples/a.sprocket");
  expect(await exampleFile(new Request("https://studio.test/api/academy"))).toBeNull();
});
