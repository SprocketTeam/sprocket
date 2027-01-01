import { beforeEach, expect, test, vi } from "vite-plus/test";
import type { AccountInfo } from "../src/account/client.ts";

const site = vi.hoisted(() => ({ account: null as object | null }));
vi.mock("../src/account/session.ts", () => ({
  siteOrigin: () => "https://site.example",
  siteAccount: async () => site.account ?? Promise.reject(new Error("down")),
}));
vi.mock("../src/cloud/shares.ts", () => ({ embedsAllowed: async () => true }));

const { Route } = await import("../src/routes/embed.ts");
type Get = (at: { request: Request }) => Promise<Response>;
const { GET } = (Route.options.server as unknown as { handlers: { GET: Get } }).handlers;

const open = (search: string, cookie = "session=1") =>
  GET({
    request: new Request(`https://x.example/embed${search}`, { headers: cookie ? { cookie } : {} }),
  });
const rule = async (response: Response) =>
  /data-outside-links="(\w+)"/.exec(await response.text())?.[1];
const user = { id: "a" };

beforeEach(() => void (site.account = null));

test.each<[string, Partial<AccountInfo> | null, string]>([
  ["an adult", { user, outsideLinks: "open" } as Partial<AccountInfo>, "open"],
  ["a teen", { user, outsideLinks: "ask" } as Partial<AccountInfo>, "ask"],
  ["a school's account", { user, outsideLinks: "off" } as Partial<AccountInfo>, "off"],
  ["an older site's answer", { user } as Partial<AccountInfo>, "off"],
  ["nobody signed in", { user: null, outsideLinks: "ask" }, "ask"],
  ["a site that's down", null, "unknown"],
])("the page says what links do for %s", async (_, account, expected) => {
  site.account = account;
  const response = await open("?template=website");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await rule(response)).toBe(expected);
});

test("its address can't change that, and a visitor without a cookie is asked", async () => {
  site.account = { user, child: true, outsideLinks: "off" };
  expect(await rule(await open("?rooms=off&outsideLinks=open&data-outside-links=open"))).toBe(
    "off",
  );
  const visitor = await open("?template=website", "");
  expect(await rule(visitor)).toBe("ask");
  expect(visitor.headers.get("vary")).toBe("Cookie");
  const policy = visitor.headers.get("content-security-policy")!;
  expect(policy).toContain("form-action 'none'");
  expect(policy).not.toMatch(/allow-same-origin|allow-top-navigation/);
});
