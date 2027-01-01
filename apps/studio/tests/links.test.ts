import {
  DOMAIN,
  docsPageUrl,
  linkTarget,
  outsideLinksFor,
  siteUrl,
  studioUrl,
} from "@sprocket/course";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import type { AccountInfo } from "../src/account/client.ts";
import { planLink, ruleOfAccount, type LinkRule } from "../src/links/rule.ts";

const ORIGIN = "https://studio.example.com";
const plan = (address: string, rule: LinkRule) => planLink(address, rule, ORIGIN);
const OTHER = "https://example.org/a?b=c";

describe("who can open a link to another site", () => {
  test("only an adult's account just opens it", () => {
    expect(outsideLinksFor({ ageGroup: "adult" })).toBe("open");
    expect(outsideLinksFor({ ageGroup: "teen" })).toBe("ask");
    expect(outsideLinksFor(null)).toBe("ask");
    expect(outsideLinksFor({ ageGroup: "child" })).toBe("off");
    // One that a school made.
    expect(outsideLinksFor({ ageGroup: null })).toBe("off");
    expect(outsideLinksFor({})).toBe("off");
  });

  test("an account that the site can't tell about has no links", () => {
    const info = { user: { id: "a" } } as AccountInfo;
    expect(ruleOfAccount(undefined)).toBe("waiting");
    expect(ruleOfAccount(null)).toBe("unknown");
    expect(ruleOfAccount(info)).toBe("off");
    expect(ruleOfAccount({ ...info, user: null })).toBe("ask");
    expect(ruleOfAccount({ ...info, outsideLinks: "open" })).toBe("open");
  });
});

describe("what a link becomes", () => {
  test("a real link only when it may just open", () => {
    expect(plan(OTHER, "open")).toEqual({ href: OTHER });
    expect(plan(OTHER, "ask")).toEqual({ press: { kind: "ask", url: OTHER } });
    expect(plan(OTHER, "off")).toEqual({ press: { kind: "off" } });
    expect(plan(OTHER, "waiting")).toEqual({ press: { kind: "unknown" } });
    expect(plan(OTHER, "unknown")).toEqual({ press: { kind: "unknown" } });
  });

  test("Sprocket's own pages open for everyone, and look-alikes don't", () => {
    for (const address of [
      `https://docs.${DOMAIN}/apps`,
      `https://${DOMAIN}/projects/3`,
      `${siteUrl(ORIGIN)}/projects/3`,
    ])
      expect(plan(address, "off"), address).toEqual({ href: address });
    for (const address of [
      `https://${DOMAIN}.example.org/`,
      `https://not${DOMAIN}/`,
      `https://${DOMAIN}@example.org/`,
      `https://${DOMAIN}:8443/`,
    ])
      expect(plan(address, "off").press, address).toEqual({ kind: "off" });
  });

  test("the address shown is the real one", () => {
    const shown = (address: string) => {
      const { press } = plan(address, "ask");
      return press?.kind === "ask" ? press.url : undefined;
    };
    expect(shown("https://google.com@example.org/")).toBe("https://example.org/");
    expect(shown("https://gооgle.com/")).toContain("https://xn--");
    expect(shown("  HTTPS://EXAMPLE.org ")).toBe("https://example.org/");
  });

  test.each([
    "javascript:alert(1)",
    "java\nscript:alert(1)",
    "\u0001javascript:alert(1)",
    "data:text/html,hi",
    "vbscript:x",
    "file:///etc/passwd",
    "blob:https://example.org/x",
  ])("nobody opens %j, in an exported project too", (address) => {
    for (const rule of ["open", "ask", "off", "exported"] as const)
      expect(plan(address, rule)).toEqual({ press: { kind: "address" } });
  });

  test.each(["https://", "example.org", "//example.org", "https:example.org", "mailto:a@b.co", ""])(
    "Sprocket doesn't open %j",
    (address) => {
      for (const rule of ["open", "ask", "off"] as const)
        expect(plan(address, rule)).toEqual({ press: { kind: "address" } });
    },
  );

  test("an exported project's links are its site's", () => {
    for (const address of [OTHER, "about.html", "/about", "mailto:a@example.org"])
      expect(plan(address, "exported")).toEqual({ href: address });
  });

  test("a node of the same page", () => {
    for (const rule of ["open", "ask", "off", "unknown", "exported"] as const)
      expect(plan("#Hours", rule)).toEqual({ press: { kind: "part", name: "Hours" } });
    expect(linkTarget("#")).toBeUndefined();
  });
});

describe("links between Sprocket's apps", () => {
  afterEach(() => vi.unstubAllEnvs());

  test("stay on this computer in development", () => {
    vi.stubEnv("DEV", true);
    expect(docsPageUrl("apps/styles")).toBe("http://localhost:3002/apps/styles");
    // A phone on the same network.
    expect(siteUrl("http://192.168.1.5:3001")).toBe("http://192.168.1.5:3000");
    expect(studioUrl("tauri://localhost")).toBe("http://localhost:3001");
  });

  test("stay on the same domain in production, also a fork's", () => {
    vi.stubEnv("DEV", false);
    expect(docsPageUrl("", `https://studio.${DOMAIN}`)).toBe(`https://docs.${DOMAIN}`);
    expect(siteUrl("https://studio.example.com")).toBe("https://example.com");
    expect(studioUrl("https://www.example.com")).toBe("https://studio.example.com");
  });

  test("go to production from the desktop app, and where there's no page", () => {
    vi.stubEnv("DEV", false);
    for (const origin of ["tauri://localhost", "http://tauri.localhost", undefined])
      expect(siteUrl(origin), origin).toBe(`https://${DOMAIN}`);
  });
});
