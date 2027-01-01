import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { mayWipe, wipe } from "../../../packages/devtools/src/wipe.ts";

const root = mkdtempSync(join(tmpdir(), "sprocket-wipe-"));
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const request = (
  changes: { headers?: object; address?: string; method?: string; url?: string } = {},
) =>
  ({
    method: changes.method ?? "POST",
    url: changes.url ?? "/__sprocket/wipe/database",
    headers: {
      host: "localhost:3001",
      origin: "http://localhost:3001",
      "x-sprocket-wipe": "yes",
      ...changes.headers,
    },
    socket: { remoteAddress: changes.address ?? "::1" },
  }) as unknown as Parameters<typeof mayWipe>[0] & { url: string };

test("only a page on this computer's localhost may wipe", () => {
  expect(mayWipe(request())).toBe(true);
  expect(mayWipe(request({ method: "GET" }))).toBe(false);
  expect(mayWipe(request({ address: "192.168.1.20" }))).toBe(false);
  expect(mayWipe(request({ headers: { "x-sprocket-wipe": undefined } }))).toBe(false);
  expect(mayWipe(request({ headers: { origin: "https://evil.example" } }))).toBe(false);
  expect(mayWipe(request({ headers: { origin: undefined } }))).toBe(false);
  const lan = "192.168.1.5:3001";
  expect(mayWipe(request({ headers: { host: lan, origin: `http://${lan}` } }))).toBe(false);
  const rebound = "studio.sprocket.ethen.net";
  expect(mayWipe(request({ headers: { host: rebound, origin: `http://${rebound}` } }))).toBe(false);
  vi.stubEnv("VOID_REMOTE", "1");
  expect(mayWipe(request())).toBe(false);
});

test("wiping deletes the app's own database, and restarts its server", async () => {
  mkdirSync(join(root, ".void/v3/d1"), { recursive: true });
  let handle: (req: unknown, res: unknown, next: () => void) => void = () => {};
  const restart = vi.fn();
  const server = {
    config: { root },
    restart,
    middlewares: { use: (f: typeof handle) => (handle = f) },
  };
  (wipe().configureServer as (s: unknown) => void)(server);
  const send = (req: object) =>
    new Promise<number>((resolve) => {
      const res = { statusCode: 0, setHeader: () => {}, end: () => resolve(res.statusCode) };
      handle(req, res, () => resolve(0));
    });
  expect(await send(request({ address: "10.0.0.2" }))).toBe(403);
  expect(await send(request({ url: "/" }))).toBe(0);
  expect(existsSync(join(root, ".void/v3"))).toBe(true);
  expect(await send(request())).toBe(200);
  expect(existsSync(join(root, ".void/v3"))).toBe(false);
  expect(existsSync(join(root, ".void"))).toBe(true);
  expect(restart).toHaveBeenCalledOnce();
});
