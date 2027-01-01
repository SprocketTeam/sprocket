import { docsUrl, studioUrl } from "@sprocket/course";
import { expect, it } from "vite-plus/test";
import { signInTo } from "../src/lib/account/signin/destination.ts";

const ORIGIN = "http://localhost:3000";
const to = (next: string, more: Partial<Parameters<typeof signInTo>[0]> = {}) =>
  signInTo({ reason: null, desktop: false, app: null, next, ...more }, ORIGIN);

it("says where signing in goes", () => {
  expect(to(`${studioUrl(ORIGIN)}/`)).toBe("continue to Studio");
  expect(to(`${studioUrl(ORIGIN)}/academy/variables`)).toBe("continue to Academy");
  expect(to(`${docsUrl(ORIGIN)}/language`)).toBe("continue to Docs");
  expect(to("/dashboard/account#security")).toBe("continue to your account");
  expect(to("/start")).toBe("continue to Sprocket");
  expect(to("/start", { desktop: true })).toBe("continue to the Sprocket app");
  expect(to("/api/auth/oauth2/authorize", { app: "Space Game" })).toBe("continue to Space Game");
});

it("says why the studio asked, on the web and in the desktop app, and takes no other text", () => {
  expect(to("/start", { reason: "save" })).toBe("save your project");
  expect(to("/start", { reason: "save", desktop: true })).toBe("save your project");
  for (const reason of ["win a prize", "constructor", ""])
    expect(to("/start", { reason })).toBe("continue to Sprocket");
});
