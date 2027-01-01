import { beforeEach, describe, expect, it } from "vite-plus/test";
import { adultFrom, answerFor, thisMonth } from "../src/lib/server/age.ts";
import { withAgeGroup } from "../src/lib/server/teenAccounts.ts";
import { Browser, Site } from "./account.ts";

let site: Site;
let kid: Browser;
const saved = () => site.get("user", "handle = 'comet'")[0]!;
const switchTo = (name = "Sam") => kid.post("/full-account", { name });
const turn18 = () =>
  site.sqlite.prepare("update user set adult_from = ?").run(thisMonth(new Date()));

beforeEach(async () => {
  site = new Site();
  site.age = { verdict: "teen", adultFrom: "2999-01" };
  kid = new Browser(site);
  await kid.signUp("comet");
});

describe("a teen's account", () => {
  it("keeps no name or picture, whatever sign-up sends", () => {
    expect(saved()).toMatchObject({ name: "", image: null, age_group: "teen" });
    const google = { name: "Sam Smith", image: "https://x.test/me.png", username: "sam" };
    expect(withAgeGroup(google, { verdict: "teen" })).toMatchObject({
      name: "",
      image: null,
      username: "sam",
    });
    expect(withAgeGroup(google, { verdict: "adult" })).toMatchObject(google);
  });

  it("can change its username, but not add a name, a picture, or an age", async () => {
    expect((await kid.post("/update-user", { name: "Sam" })).status).toBe(403);
    expect((await kid.post("/update-user", { image: "https://x.test/me.png" })).status).toBe(403);
    expect((await kid.post("/update-user", { ageGroup: "adult" })).status).toBe(400);
    expect(saved()).toMatchObject({ name: "", image: null, age_group: "teen" });
    expect((await kid.post("/update-user", { username: "rocket" })).status).toBe(200);
  });

  it("becomes a full account at 18, with the same username, and forgets the month", async () => {
    expect((await switchTo()).status).toBe(403);
    expect(saved()).toMatchObject({ name: "", age_group: "teen", adult_from: "2999-01" });
    turn18();
    expect((await switchTo(" ")).status).toBe(400);
    expect((await switchTo()).status).toBe(200);
    expect(saved()).toMatchObject({
      name: "Sam",
      age_group: "adult",
      handle: "comet",
      adult_from: null,
    });
    expect((await kid.post("/update-user", { name: "Samira" })).status).toBe(200);
    expect((await switchTo()).status).toBe(400);
  });

  it("can't change the month it turns 18, or see it in the session", async () => {
    expect((await kid.post("/update-user", { adultFrom: "2000-01" })).status).toBe(400);
    expect(JSON.stringify((await kid.fetch("/get-session")).json)).not.toContain("2999-01");
  });
});

it("keeps the month someone turns 18 only when they're under 18", () => {
  const today = new Date("2026-12-23");
  expect(answerFor(2013, 5, today)).toEqual({ verdict: "teen", adultFrom: "2031-06" });
  expect(adultFrom(2012, 12)).toBe("2031-01");
  expect(answerFor(2000, 5, today)).toEqual({ verdict: "adult" });
  expect(answerFor(2020, 5, today)).toEqual({ verdict: "under", adultFrom: "2038-06" });
});

it("doesn't keep Google's token, which has the name in it", async () => {
  const { internalAdapter } = await site.auth.$context;
  const { id } = saved() as { id: string };
  const made = await internalAdapter.linkAccount({
    userId: id,
    providerId: "google",
    accountId: "7",
    idToken: "secret",
  });
  await internalAdapter.updateAccount(made.id, { idToken: "secret", scope: "email" });
  expect(site.get("account", "provider_id = 'google'")[0]).toMatchObject({
    id_token: null,
    scope: "email",
  });
});

it("refuses a name for a teen from a token too", async () => {
  const teens = new Site();
  teens.age = { verdict: "teen", adultFrom: "2999-01" };
  await new Browser(teens).signUp("tess");
  const token = (await new Browser(teens).signIn("tess")).headers.get("set-auth-token");
  const reply = await new Browser(teens).fetch("/update-user", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: "Tess Realname" }),
  });
  expect(reply.status).toBe(403);
  expect(teens.get("user")[0]).toMatchObject({ name: "" });
});
