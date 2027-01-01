import { expect, test, vi } from "vite-plus/test";

vi.mock("../src/cloud/shares.ts", () => ({
  serveShared: async (request: Request, path: string) => new Response(`${request.method} ${path}`),
}));
const { Route } = await import("../src/routes/api.shared.$.ts");

// The site ends a ban with DELETE, and a method without a handler gets a page with a 200.
test("every method that serveShared knows gets to it", async () => {
  const { handlers } = Route.options.server as {
    handlers: Record<string, (_: object) => Promise<Response>>;
  };
  for (const method of ["GET", "POST", "DELETE", "OPTIONS"]) {
    const request = new Request("http://studio.test/api/shared/ban/ana", { method });
    const answer = await handlers[method]!({ request, params: { _splat: "ban/ana" } });
    expect(await answer.text()).toBe(`${method} ban/ana`);
  }
});
