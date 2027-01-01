import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { betterAuth } from "better-auth";
import { bearer } from "better-auth/plugins";
import { memoryAdapter } from "better-auth/adapters/memory";
import { createAuthMiddleware } from "better-auth/api";
import { describe, expect, it } from "vite-plus/test";
import { usernameProblem } from "../src/lib/account/username.ts";
import { Browser, PASSWORD, Site } from "./account.ts";
import {
  afterRename,
  checkUsernameBody,
  nameProblem,
  newUsername,
  USERNAME_PATHS_OFF,
  usernames,
  withUsername,
} from "../src/lib/server/usernames.ts";

describe("username rules", () => {
  it("takes plain names and turns down the rest", () => {
    for (const good of ["ana", "Comet_42", " @blockfan ", newUsername()])
      expect(usernameProblem(good), good).toBeUndefined();
    for (const bad of ["ab", "a".repeat(17), "two words", "a.b.c", "é_dot", "12345", "___"])
      expect(usernameProblem(bad), bad).toBeDefined();
  });

  it("says the same about a rude name and a reserved one, which only staff can take", () => {
    const reserved = [
      "admin",
      "administrator",
      "ad_min",
      "adm1n",
      "moderator",
      "root",
      "security",
      "support",
      "system",
      "team",
      "anonymous",
      "everyone",
      "here",
      "invalid",
      "Sprocket_Team",
      "spr0cket",
      "EthenTseggai",
      "3thentseggai",
      "emiliano",
    ];
    for (const bad of [...reserved, "Sh1t_head"])
      expect(nameProblem(bad), bad).toBe("That username isn't available.");
    for (const name of reserved) expect(nameProblem(name, true), name).toBeUndefined();
    expect(nameProblem("Sh1t_head", true)).toBeDefined();
    for (const fine of ["ethen", "Ethen", "ethens_fan", "sprocket_fan"])
      expect(nameProblem(fine), fine).toBeUndefined();
  });
});

describe("accounts", () => {
  const renames: string[][] = [];
  function site() {
    const db = { user: [], session: [], account: [], verification: [] } as Record<string, never[]>;
    return betterAuth({
      secret: "a-secret-only-for-tests-0123456789",
      baseURL: "http://localhost:3000",
      database: memoryAdapter(db),
      emailAndPassword: { enabled: true },
      disabledPaths: USERNAME_PATHS_OFF,
      databaseHooks: {
        user: { create: { before: async (user) => ({ data: withUsername(user) }) } },
      },
      hooks: {
        before: createAuthMiddleware(async (ctx) => checkUsernameBody(ctx.path, ctx.body)),
        after: afterRename(async (id, username) => void renames.push([id, username])),
      },
      plugins: [usernames(), bearer()],
    });
  }
  type Memory = ReturnType<typeof site>;

  async function post(auth: Memory, path: string, body: object, cookie?: string) {
    const response = await auth.handler(
      new Request(`http://localhost:3000/api/auth${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          ...(cookie && { cookie }),
        },
        body: JSON.stringify(body),
      }),
    );
    const json = (await response.json().catch(() => null)) as { message?: string } | null;
    return {
      status: response.status,
      json,
      cookie: response.headers.getSetCookie().join("; "),
      token: response.headers.get("set-auth-token"),
    };
  }
  const signUp = (auth: Memory, who: string, username?: unknown) =>
    post(auth, "/sign-up/email", {
      name: who,
      email: `${who}@example.com`,
      password: "for-this-test-only",
      ...(username !== undefined && { username }),
    });
  const nameOf = async (auth: Memory, cookie: string) =>
    (await auth.api.getSession({ headers: new Headers({ cookie }) }))?.user.username;

  it("tells about a rename made with a token too", async () => {
    const auth = site();
    const made = await signUp(auth, "tia", "comet");
    renames.length = 0;
    const reply = await auth.handler(
      new Request("http://localhost:3000/api/auth/update-user", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          authorization: `Bearer ${made.token}`,
        },
        body: JSON.stringify({ username: "rocket" }),
      }),
    );
    expect(reply.status).toBe(200);
    expect(renames.map(([, username]) => username)).toEqual(["rocket"]);
    renames.length = 0;
  });

  it("makes one up without giving away the name", async () => {
    const auth = site();
    const { cookie } = await signUp(auth, "cy");
    expect(await nameOf(auth, cookie)).toMatch(/^player_[0-9a-f]{8}$/);
  });

  it("can be changed, but not to a bad one, someone else's, or none", async () => {
    const auth = site();
    await signUp(auth, "ana", "comet");
    const { cookie } = await signUp(auth, "ben", "rocket");
    for (const username of ["comet", "admin", "fuck_you", "", null, 5])
      expect((await post(auth, "/update-user", { username }, cookie)).status).toBe(400);
    expect(await nameOf(auth, cookie)).toBe("rocket");
    expect((await post(auth, "/update-user", { username: "Rocket_2" }, cookie)).status).toBe(200);
    expect(await nameOf(auth, cookie)).toBe("Rocket_2");
    // Only the one that worked.
    expect(renames).toEqual([[expect.any(String), "Rocket_2"]]);
  });

  it("can't be used to look for people", async () => {
    const auth = site();
    await signUp(auth, "ana", "comet");
    for (const path of USERNAME_PATHS_OFF)
      expect((await post(auth, path, { username: "comet" })).status).toBe(404);
  });
});

describe("usernames in the database", () => {
  const signUp = (site: Site, email: string, username: string) =>
    new Browser(site).post("/sign-up/email", { name: "x", username, email, password: PASSWORD });
  const signIn = (site: Site, username: string, password = PASSWORD) =>
    new Browser(site).post("/sign-in/username", { username, password });

  it("keep their capitals, and are taken without them", async () => {
    const site = new Site();
    const ana = new Browser(site);
    await ana.post("/sign-up/email", {
      name: "x",
      username: "Comet_42",
      email: "ana@example.com",
      password: PASSWORD,
    });
    const name = async () => (await ana.fetch("/get-session")).json.user.username;
    expect(await name()).toBe("Comet_42");
    const ben = await signUp(site, "ben@example.com", "COMET_42");
    expect(ben.status).toBe(400);
    expect(ben.json.message).toMatch(/taken/);
    expect(() =>
      site.sqlite.exec(
        "insert into user (id, name, email, handle, created_at, updated_at) values ('b', '', 'b', 'comet_42', 1, 1)",
      ),
    ).toThrow(/UNIQUE/);
    // Their own name with other capitals isn't taken.
    expect((await ana.post("/update-user", { username: "cOmEt_42" })).status).toBe(200);
    expect(await name()).toBe("cOmEt_42");
  });

  it("change twice in two weeks, and not a third time until the first is old enough", async () => {
    const site = new Site();
    const ana = new Browser(site);
    await ana.signUp("ana");
    const rename = (username: string) => ana.post("/update-user", { username });
    expect((await rename("comet")).status).toBe(200);
    // One that didn't work doesn't count.
    expect((await rename("admin")).status).toBe(400);
    expect((await rename("rocket")).status).toBe(200);
    const third = await rename("meteor");
    expect(third.status).toBe(400);
    expect(third.json.message).toMatch(/^You can change your username again on \w+ \d+, \d{4}\.$/);
    // Saving the same name again isn't a change.
    expect((await rename("rocket")).status).toBe(200);
    // Everything else on the account can still change.
    expect((await ana.post("/update-user", { name: "Ana" })).status).toBe(200);
    site.sqlite.exec("update verification set expires_at = 1");
    expect((await rename("meteor")).status).toBe(200);
  });

  it("the same username, or only other capitals, doesn't count as a change", async () => {
    const site = new Site();
    const ana = new Browser(site);
    await ana.post("/sign-up/email", {
      name: "x",
      username: "comet",
      email: "ana@example.com",
      password: PASSWORD,
    });
    const rename = async (username: string) =>
      (await ana.post("/update-user", { username, name: "Ana" })).status;
    for (const same of ["comet", "Comet", "COMET", "coMet"]) expect(await rename(same)).toBe(200);
    expect((await ana.fetch("/get-session")).json.user.username).toBe("coMet");
    expect(await rename("rocket")).toBe(200);
    expect(await rename("meteor")).toBe(200);
    expect(await rename("nova")).toBe(400);
    expect(await rename("METEOR")).toBe(200);
  });

  it("sign in only an account that turned it on, and never a child's here", async () => {
    const site = new Site();
    await signUp(site, "ana@example.com", "Comet");
    const off = await signIn(site, "comet");
    const nobody = await signIn(site, "nobody");
    expect([off.status, off.json]).toEqual([nobody.status, nobody.json]);
    expect(off.status).toBe(401);
    site.sqlite.exec("update user set username_sign_in = 1");
    expect((await signIn(site, " @COMET ")).status).toBe(200);
    const wrong = await signIn(site, "comet", "not-the-password");
    // So nobody learns which usernames can sign in.
    expect([wrong.status, wrong.json]).toEqual([nobody.status, nobody.json]);
    site.sqlite.exec("update user set age_group = 'child'");
    expect((await signIn(site, "comet")).status).toBe(401);
  });

  it("don't sign in someone whose organization turned that off, with the same answer as nobody", async () => {
    const site = new Site();
    await signUp(site, "ana@example.com", "Comet");
    site.sqlite.exec("update user set username_sign_in = 1");
    site.sqlite.exec(
      "insert into organization (id, name, slug, username_sign_in, created_at) values ('o', 'Team', 'team', 1, 1)",
    );
    // Every role, because the ones who run it are the ones to protect.
    site.sqlite.exec(
      "insert into member (id, organization_id, user_id, role, created_at) select 'm', 'o', id, 'owner', 1 from user",
    );
    expect((await signIn(site, "comet")).status).toBe(200);
    site.sqlite.exec("update organization set username_sign_in = 0");
    const refused = await signIn(site, "comet");
    const nobody = await signIn(site, "nobody");
    expect([refused.status, refused.json]).toEqual([nobody.status, nobody.json]);
    // The email still works, and so does the username after they leave.
    const email = { email: "ana@example.com", password: PASSWORD };
    expect((await new Browser(site).post("/sign-in/email", email)).status).toBe(200);
    site.sqlite.exec("delete from member");
    expect((await signIn(site, "comet")).status).toBe(200);
  });

  it("come with Sprocket's own account, which has no password", () => {
    const sqlite = new DatabaseSync(":memory:");
    const folder = new URL("../db/migrations/", import.meta.url);
    for (const file of readdirSync(folder).sort())
      if (file.endsWith(".sql")) sqlite.exec(readFileSync(new URL(file, folder), "utf8"));
    expect(sqlite.prepare("select handle, email from user").all()).toEqual([
      { handle: "Sprocket", email: "postmaster@sprocket.ethen.net" },
    ]);
    expect(sqlite.prepare("select id from account").all()).toEqual([]);
  });
});
