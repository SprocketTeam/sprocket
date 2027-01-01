import { beforeEach, describe, expect, it } from "vite-plus/test";
import { Browser, Site } from "./account.ts";

let site: Site;
let bob: Browser;
const join = (email = "bob@example.com") => bob.post("/waitlist/join", { email });
const DAY = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  site = new Site();
  site.accountLimit = 1;
  bob = new Browser(site);
  await new Browser(site).signUp("ada");
});

describe("when sign-ups are full", () => {
  it("makes no more accounts, except Sprocket's own", async () => {
    await expect(bob.signUp("bob")).rejects.toThrow("SIGN_UPS_FULL");
    expect(site.get("user")).toHaveLength(1);
    await bob.signUp("staff_one");
    expect(site.get("user")).toHaveLength(2);
  });

  it("keeps an email once, and none from people under 13", async () => {
    expect((await join()).status).toBe(200);
    expect((await join("BOB@example.com")).status).toBe(200);
    expect(site.get("waitlist")).toHaveLength(1);
    site.age = { verdict: "under", adultFrom: "2999-01" };
    expect((await join("kid@example.com")).status).toBe(403);
    expect(site.get("waitlist")).toHaveLength(1);
  });

  it("isn't open while there's room", async () => {
    site.accountLimit = 2;
    expect((await join()).status).toBe(400);
  });

  it("holds a place for someone invited, for a week", async () => {
    await join();
    site.accountLimit = 2;
    site.sqlite.exec(`update waitlist set invited_at = ${Date.now()}`);
    await expect(new Browser(site).signUp("eve")).rejects.toThrow("SIGN_UPS_FULL");
    await bob.signUp("bob");
    expect(site.get("waitlist")).toEqual([]);
  });

  it("gives the place away after that", async () => {
    await join();
    site.accountLimit = 2;
    site.sqlite.exec(`update waitlist set invited_at = ${Date.now() - 8 * DAY}`);
    await new Browser(site).signUp("eve");
    await expect(bob.signUp("bob")).rejects.toThrow("SIGN_UPS_FULL");
  });
});

describe("when staff close sign-ups", () => {
  beforeEach(() => {
    site.accountLimit = 1000;
    site.signUpsClosed = true;
  });

  it("makes no more accounts, except Sprocket's own, and the others still sign in", async () => {
    await expect(bob.signUp("bob")).rejects.toThrow("SIGN_UPS_CLOSED");
    await bob.signUp("staff_one");
    expect((await new Browser(site).signIn("ada")).status).toBe(200);
  });

  it("keeps emails until they open, also from someone who was invited", async () => {
    expect((await join()).status).toBe(200);
    site.sqlite.exec(`update waitlist set invited_at = ${Date.now()}`);
    await expect(bob.signUp("bob")).rejects.toThrow("SIGN_UPS_CLOSED");
    site.signUpsClosed = false;
    await bob.signUp("bob");
    expect(site.get("waitlist")).toEqual([]);
  });

  it("puts someone whose invitation ran out back in line", async () => {
    await join();
    site.sqlite.exec(`update waitlist set invited_at = ${Date.now() - 8 * DAY}`);
    expect((await join()).status).toBe(200);
    expect(site.get("waitlist", "invited_at is null")).toHaveLength(1);
  });
});
