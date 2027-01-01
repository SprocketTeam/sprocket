import { afterEach, expect, test, vi } from "vite-plus/test";

const page = vi.hoisted(() => vi.fn(async () => new Response("page")));
vi.mock("cloudflare:workers", () => ({ env: { SITE_URL: "https://site.example" } }));
vi.mock("@tanstack/react-start/server-entry", () => ({ default: { fetch: page } }));
vi.mock("../src/examples.ts", () => ({ exampleFile: async () => null }));
vi.mock("../src/cloud/appAccess.ts", () => ({ appAccess: async () => null }));
const { default: server } = await import("../src/server.ts");

afterEach(() => void vi.unstubAllGlobals());

/** Opens a page of the studio. */
function visit(path: string, user: { id: string } | null) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ user })),
  );
  return server.fetch(
    new Request(`https://studio.example${path}`, { headers: { accept: "text/html" } }),
  );
}

test("a lesson asks someone signed out to sign in, and comes back to it", async () => {
  const response = await visit("/lesson/variables", null);
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe(
    `https://site.example/signin?next=${encodeURIComponent("https://studio.example/lesson/variables")}`,
  );
});

test("the rest of the studio opens signed out, and a lesson opens signed in", async () => {
  expect(await (await visit("/", null)).text()).toBe("page");
  expect(await (await visit("/lesson/variables", { id: "u1" })).text()).toBe("page");
});
