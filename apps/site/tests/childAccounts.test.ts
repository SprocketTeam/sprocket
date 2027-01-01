import { beforeEach, describe, expect, it } from "vite-plus/test";
import { teenFrom } from "../src/lib/server/childAccounts.ts";
import { Browser, PASSWORD, Site } from "./account.ts";

const PARENT = "parent@example.com";
let site: Site;
let kid: Browser;
let parent: Browser;

const ask = (username = "comet", email = PARENT, password = PASSWORD) =>
  kid.post("/child/request", { username, password, email });
const tokenIn = (at = -1) => /\/parents#([\w-]{43})/.exec(site.mail.at(at)!.text)![1]!;
const answer = (allow = true, token = tokenIn()) => parent.post("/child/answer", { token, allow });
const signIn = (password = PASSWORD, username = "comet") =>
  kid.post("/child/sign-in", { username, password });
const child = () => site.get("user", "handle = 'comet'")[0] as Record<string, unknown>;

/** Asks, and the parent allows it. Gives back the link that manages the account. */
async function allowed() {
  await ask();
  await answer();
  return tokenIn();
}

beforeEach(() => {
  site = new Site();
  site.age = { verdict: "under", adultFrom: "2999-01" };
  kid = new Browser(site);
  parent = new Browser(site);
});

describe("asking a parent", () => {
  it("makes no account until they allow it", async () => {
    expect((await ask()).status).toBe(200);
    expect(site.get("user")).toEqual([]);
    expect((await signIn()).status).toBe(400);
    expect(site.mail[0]).toMatchObject({ to: PARENT });
    expect(JSON.stringify(site.get("child_request"))).not.toContain(PASSWORD);
    expect(JSON.stringify(site.get("child_request"))).not.toContain(tokenIn());

    expect((await answer()).status).toBe(200);
    expect(child()).toMatchObject({ name: "", image: null, age_group: "child" });
    expect(child().email).toMatch(/@child\.invalid$/);
    expect(site.get("child_request")).toEqual([]);
    expect(site.mail).toHaveLength(2);
    expect((await signIn()).status).toBe(200);
    expect((await kid.session())?.user.id).toBe(child().id);
  });

  it("takes a username that differs only in capitals as taken", async () => {
    expect((await ask("Comet")).status).toBe(200);
    expect((await ask("comet", "other@example.com")).json.message).toMatch(/taken/);
  });

  it("deletes everything when they say no, and doesn't ask them again", async () => {
    await ask();
    expect((await answer(false)).status).toBe(200);
    expect(site.get("child_request")).toEqual([]);
    expect(site.get("user")).toEqual([]);
    expect((await ask("rocket")).status).toBe(403);
    expect(site.mail).toHaveLength(1);
    expect(JSON.stringify(site.get("verification"))).not.toContain(PARENT);
  });

  it("needs the under-13 answer, and is off when it's closed", async () => {
    site.age = { verdict: "adult" };
    expect((await ask()).status).toBe(403);
    site.age = { verdict: "under", adultFrom: "2999-01" };
    site.childrenOpen = false;
    expect((await ask()).status).toBe(403);
    site.childrenOpen = true;
    await ask();
    site.childrenOpen = false;
    expect((await answer()).status).toBe(403);
    expect(site.get("user")).toEqual([]);
  });

  it("runs out after a week", async () => {
    await ask();
    site.sqlite.exec("update child_request set expires_at = 1");
    expect((await answer()).status).toBe(404);
    await ask("rocket", "other@example.com");
    expect(site.get("child_request")).toHaveLength(1);
  });

  it("refuses a teen's email, bad names and passwords, and too many emails", async () => {
    site.age = { verdict: "teen", adultFrom: "2999-01" };
    await new Browser(site).signUp("sibling");
    site.age = { verdict: "under", adultFrom: "2999-01" };
    expect((await ask("comet", "sibling@example.com")).status).toBe(400);
    expect((await ask("big_fuck")).status).toBe(400);
    expect((await ask("sibling")).status).toBe(400);
    expect((await ask("comet", PARENT, "short")).status).toBe(400);
    expect((await ask("comet", PARENT, "comet12345")).status).toBe(400);
    for (const name of ["one_kid", "two_kid", "three_kid"])
      expect((await ask(name)).status, name).toBe(200);
    expect((await ask("four_kid")).status).toBe(403);
    expect(site.mail).toHaveLength(3);
  });

  it("keeps nothing when an email can't be sent", async () => {
    site.mailFails = true;
    expect((await ask()).status).toBe(400);
    expect(site.get("child_request")).toEqual([]);
    site.mailFails = false;
    await ask();
    site.mailFails = true;
    expect((await answer()).status).toBe(400);
    expect(site.get("user")).toEqual([]);
    expect(site.get("guardian")).toEqual([]);
  });
});

describe("a child's account", () => {
  beforeEach(async () => {
    await allowed();
    await signIn();
  });

  it("can only do what's on the list", async () => {
    for (const [path, body] of [
      ["/link-social", { provider: "github" }],
      ["/full-account", { name: "Sam" }],
      ["/two-factor/enable", { password: PASSWORD }],
    ] as const)
      expect((await kid.post(path, body)).status, path).toBe(403);
    expect((await kid.fetch("/passkey/generate-register-options")).status).toBe(403);
    expect((await kid.post("/update-user", { name: "Sam" })).status).toBe(403);
    expect((await kid.post("/update-user", { ageGroup: "adult" })).status).toBe(400);
    expect((await kid.post("/update-user", { username: "rocket" })).status).toBe(200);
  });

  it("locks after ten wrong passwords, until the parent sets a new one", async () => {
    for (let i = 0; i < 10; i++) expect((await signIn("wrong password")).status).toBe(400);
    expect((await signIn()).status).toBe(400);
    const password = "a much better one";
    const token = tokenIn();
    expect((await parent.post("/child/parent-password", { token, password })).status).toBe(200);
    expect(await kid.session()).toBeNull();
    expect((await signIn()).status).toBe(400);
    expect((await signIn(password)).status).toBe(200);
  });

  it("isn't how anyone else signs in", async () => {
    site.age = { verdict: "adult" };
    await new Browser(site).signUp("grown_up");
    expect((await signIn(PASSWORD, "grown_up")).status).toBe(400);
  });

  it("becomes a teen's at 13, and forgets the parent", async () => {
    const mine = { email: "comet@example.com", password: PASSWORD };
    expect(teenFrom("2031-05")).toBe("2026-05");
    expect((await kid.post("/child/teen-account", mine)).status).toBe(403);
    site.sqlite.exec("update user set adult_from = '2031-01'");
    expect((await kid.post("/child/teen-account", { ...mine, password: "nope" })).status).toBe(400);
    expect((await kid.post("/child/teen-account", mine)).status).toBe(200);
    expect(child()).toMatchObject({ age_group: "teen", email: mine.email, adult_from: "2031-01" });
    expect(site.get("guardian")).toEqual([]);
    expect((await signIn()).status).toBe(400);
    expect((await new Browser(site).signIn("comet")).status).toBe(200);
  });
});

describe("a parent's link", () => {
  it("shows what it's for, and deletes the account with the studio's data", async () => {
    await ask();
    const first = tokenIn();
    const open = (token: string) => parent.post("/child/parent", { token });
    expect((await open(first)).json).toEqual({
      kind: "request",
      username: "comet",
      organization: null,
    });
    await answer();
    expect((await open(first)).status).toBe(404);
    const token = tokenIn();
    expect((await open(token)).json).toMatchObject({ kind: "account", username: "comet" });
    await signIn();
    expect((await parent.post("/child/parent-delete", { token })).status).toBe(200);
    expect(site.forgotten).toHaveLength(1);
    for (const table of ["user", "guardian", "session", "account"])
      expect(site.get(table), table).toEqual([]);
    expect(await kid.session()).toBeNull();
    expect((await open(token)).status).toBe(404);
  });

  it("can be sent again, once an hour, and says the same for any email", async () => {
    const old = await allowed();
    const again = (email: string) => parent.post("/child/parent-links", { email });
    expect((await again("stranger@example.com")).json).toEqual((await again(PARENT)).json);
    expect(site.mail).toHaveLength(3);
    expect((await parent.post("/child/parent", { token: old })).status).toBe(404);
    expect((await parent.post("/child/parent", { token: tokenIn() })).status).toBe(200);
    await again(PARENT);
    expect(site.mail).toHaveLength(3);
  });
});

it("keeps a child's token to the same few things as their cookie", async () => {
  await allowed();
  const reply = await signIn();
  const bearer = reply.headers.get("set-auth-token")!;
  const ask = (path: string) =>
    new Browser(site).fetch(path, { headers: { authorization: `Bearer ${bearer}` } });
  expect((await ask("/get-session")).json.user.username).toBe("comet");
  expect((await ask("/list-accounts")).status).toBe(403);
});
