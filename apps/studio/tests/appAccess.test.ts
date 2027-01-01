import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

const PROJECT = "11111111-2222-4333-8444-555555555555";
const OTHER = "aaaaaaaa-2222-4333-8444-555555555555";
const { env, serveValues } = vi.hoisted(() => ({
  env: { APPS_SECRET: "shared-secret", SITE_URL: "https://site.example" } as Record<string, string>,
  serveValues: vi.fn(async () => Response.json({ values: {} })),
}));
vi.mock("cloudflare:workers", () => ({ env }));
vi.mock("../src/cloud/serve.ts", () => ({ serveValues }));
const { appAccess } = await import("../src/cloud/appAccess.ts");

const TOKEN = "sprocket_at_abc";
const ask = (path: string, init: RequestInit = {}, token = TOKEN) =>
  appAccess(
    new Request(`https://studio.example${path}`, {
      ...init,
      headers: { origin: "https://tasks.example", authorization: `Bearer ${token}` },
    }),
  );
const values = (project = PROJECT) => `/api/x/sprocket.cloud-blocks/${project}`;

describe("an app's token in the studio", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ userId: "u1", project: PROJECT })),
    );
    serveValues.mockClear();
  });
  afterEach(() => void vi.unstubAllGlobals());

  test("opens its person's values for its own project, from any site", async () => {
    for (const method of ["GET", "POST"]) {
      const response = await ask(values(), { method });
      expect(response?.status).toBe(200);
      expect(response?.headers.get("access-control-allow-origin")).toBe("*");
      expect(response?.headers.has("access-control-allow-credentials")).toBe(false);
    }
    expect(serveValues).toHaveBeenCalledWith(expect.anything(), PROJECT, "u1", `app:${PROJECT}:u1`);
    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe("https://site.example/api/auth/apps/check");
    expect(new Headers(init!.headers).get("x-sprocket-apps-secret")).toBe("shared-secret");
  });

  test("doesn't open another project, or any without the cloud scope", async () => {
    expect((await ask(values(OTHER)))?.status).toBe(403);
    vi.mocked(fetch).mockResolvedValue(Response.json({ userId: "u1", project: null }));
    expect((await ask(values()))?.status).toBe(403);
    expect(serveValues).not.toHaveBeenCalled();
  });

  test("is refused everywhere else, without asking the site", async () => {
    for (const path of [
      "/",
      "/api/account",
      "/api/account/forget",
      "/api/x/sprocket.cloud/projects",
      `/api/x/sprocket.cloud/projects/${PROJECT}`,
      `/api/x/sprocket.cloud/shares/${PROJECT}`,
      `${values()}/`,
      "/api/x/sprocket.academy/progress",
      "/api/github/repos",
      "/_serverFn/abc",
    ])
      for (const method of ["GET", "POST", "DELETE"])
        expect((await ask(path, { method }))?.status, `${method} ${path}`).toBe(403);
    for (const method of ["PUT", "DELETE"])
      expect((await ask(values(), { method }))?.status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
    expect(serveValues).not.toHaveBeenCalled();
  });

  test("that's old or taken back asks for another sign-in", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("{}", { status: 401 }));
    expect((await ask(values()))?.status).toBe(401);
    vi.mocked(fetch).mockRejectedValue(new TypeError("offline"));
    expect((await ask(values()))?.status).toBe(503);
    expect(serveValues).not.toHaveBeenCalled();
  });

  test("leaves the studio's own requests to the studio", async () => {
    expect(await ask(values(), {}, "a-session-token")).toBeNull();
    expect(await appAccess(new Request(`https://studio.example${values()}`))).toBeNull();
  });

  test("lets a browser ask first, only for cloud variables", async () => {
    const preflight = (path: string) =>
      appAccess(
        new Request(`https://studio.example${path}`, {
          method: "OPTIONS",
          headers: {
            origin: "https://tasks.example",
            "access-control-request-method": "POST",
            "access-control-request-headers": "authorization",
          },
        }),
      );
    expect((await preflight(values()))?.status).toBe(204);
    expect(await preflight("/api/x/sprocket.cloud/projects")).toBeNull();
  });
});
