import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { activeBan, IDENTITY_BANNED, WEEK } from "../src/lib/server/bans.ts";
import { identityHash, tidyEmail } from "../src/lib/server/bansIdentity.ts";
import { challengeOf } from "../src/lib/server/pkce.ts";
import { Browser, ORIGIN, PASSWORD, Site } from "./account.ts";

type Kind = "sharing" | "account";

class Banning extends Site {
  /** What the studio has, by user. */
  readonly hidden = new Map<string, number | null>();
  /** Users the studio doesn't answer about. */
  readonly unreachable = new Set<string>();
  beforeTold: (() => Promise<unknown>) | undefined;

  async studio(userId: string, ban: { until: Date | null } | null): Promise<boolean> {
    const first = this.beforeTold;
    this.beforeTold = undefined;
    await first?.();
    if (this.unreachable.has(userId)) return false;
    if (ban) this.hidden.set(userId, ban.until?.getTime() ?? null);
    else this.hidden.delete(userId);
    return true;
  }
}

let site: Banning;
let staff: Browser;
let ana: Browser;
let anaId: string;

const cookies = (browser: Browser) =>
  new Headers({ cookie: [...browser.cookies].map(([k, v]) => `${k}=${v}`).join("; ") });
const give = (kind: Kind, userId = anaId, by = staff, reason = "You shared a rude picture.") =>
  site.auth.api.giveBan({ headers: cookies(by), body: { userId, kind, reason } });
const lift = (id: string, by = staff) =>
  site.auth.api.liftBan({ headers: cookies(by), body: { id } });
const review = (userIds: string[] = [], by = staff) =>
  site.auth.api.reviewBans({ headers: cookies(by), body: { userIds } });
const now = async (userId = anaId) => activeBan((await site.auth.$context).adapter, userId);
const verify = () => site.sqlite.exec("update user set email_verified = 1");
const signUp = (email: string, username: string) =>
  new Browser(site).post("/sign-up/email", { name: "x", username, email, password: PASSWORD });

/** Signs in with Google or GitHub, which answers with this person. */
async function social(accountId: string, email: string, provider = "github") {
  const context = await site.auth.$context;
  context.socialProviders = [
    {
      id: provider,
      name: provider,
      options: { verifyIdToken: async () => true },
      accountSubject: () => accountId,
      getUserInfo: async () => ({
        user: { id: accountId, email, emailVerified: true, name: "x" },
        data: { id: accountId, sub: accountId },
      }),
    } as never,
  ];
  return new Browser(site).post("/sign-in/social", { provider, idToken: { token: "x" } });
}

beforeEach(async () => {
  site = new Banning();
  staff = new Browser(site);
  await staff.signUp("staffer");
  ana = new Browser(site);
  anaId = (await ana.signUp("ana")).id;
  verify();
  site.mail.length = 0;
  // `auth.ts` turns it on, and the shared test server doesn't.
  Object.assign((await site.auth.$context).options, { user: { deleteUser: { enabled: true } } });
});

describe("a week without sharing", () => {
  it("starts in the studio and here, says so by email, and ends by time alone", async () => {
    expect(await give("sharing")).toEqual({ emailed: true, accounts: 1 });
    const ban = await now();
    expect(ban).toMatchObject({ kind: "sharing", reason: "You shared a rude picture." });
    expect(Math.abs(ban!.until!.getTime() - Date.now() - WEEK)).toBeLessThan(5000);
    expect(site.hidden.get(anaId)).toBe(ban!.until!.getTime());
    const [mail] = site.mail;
    expect(mail).toMatchObject({ to: "ana@example.com", kind: "notice" });
    for (const part of ["rude picture", "support@", "UTC", "until"])
      expect(mail!.text).toContain(part);
    site.sqlite.prepare("update ban set until = ?").run(Date.now() - 1);
    expect(await now()).toBeNull();
    expect((await review([anaId])).active).toEqual([]);
    expect((await review([anaId])).owners[0]).toMatchObject({
      now: null,
      week: expect.any(Number),
    });
    expect((await signUp("a.new@example.com", "newer")).status).toBe(200);
  });

  it("leaves the rest of the account working", async () => {
    await give("sharing");
    expect((await ana.post("/update-user", { username: "anna" })).status).toBe(200);
    expect(await now()).toMatchObject({ kind: "sharing" });
  });
});

describe("a ban", () => {
  it("has no end, and takes over from the week", async () => {
    await give("sharing");
    await give("account");
    expect(await now()).toMatchObject({ kind: "account", until: null });
    expect(site.hidden.get(anaId)).toBeNull();
    expect((await review([anaId])).active).toHaveLength(1);
    const { active, owners } = await review([anaId]);
    expect(owners[0]).toMatchObject({ now: "account", week: expect.any(Number) });
    await lift(active[0]!.id);
    expect(await now()).toBeNull();
    expect(site.hidden.has(anaId)).toBe(false);
  });

  it("refuses everything that isn't on the list, for a cookie and for a bearer token", async () => {
    await give("account");
    // Some of them end sessions, so it's put back before each one.
    site.sqlite.exec("create temp table kept as select * from session");
    const cookie = [...ana.cookies].find(([name]) => name.endsWith("session_token"))!;
    const reaches = async (path: string, method: string, as: "cookie" | "signed" | "plain") => {
      site.sqlite.exec("insert or ignore into session select * from kept");
      const browser = new Browser(site);
      const headers = new Headers();
      if (method === "POST") headers.set("content-type", "application/json");
      if (as === "cookie") browser.cookies.set(...cookie);
      else {
        const plain = decodeURIComponent(cookie[1]).split(".")[0]!;
        headers.set("authorization", `Bearer ${as === "signed" ? cookie[1] : plain}`);
      }
      const reply = await browser.fetch(path.replaceAll(/:\w+/g, "github"), {
        method,
        headers,
        ...(method === "POST" && { body: "{}" }),
      });
      // 404 is turned off for everyone.
      return reply.json?.code !== "BANNED" && reply.status !== 404;
    };
    const endpoints = Object.values(site.auth.api) as {
      path?: string;
      options?: { method?: string | string[] };
    }[];
    const open: Record<string, string[]> = { cookie: [], signed: [], plain: [] };
    for (const { path, options } of endpoints)
      if (path && path !== "/delete-user")
        for (const as of ["cookie", "signed", "plain"] as const)
          if (await reaches(path, [options?.method ?? "GET"].flat()[0]!, as)) open[as]!.push(path);
    expect(open.cookie!.sort()).toMatchInlineSnapshot(`
      [
        "/.well-known/oauth-authorization-server",
        "/callback/:id",
        "/child/sign-in",
        "/get-session",
        "/oauth2/revoke",
        "/oauth2/token",
        "/passkey/generate-authenticate-options",
        "/passkey/verify-authentication",
        "/password/forgot",
        "/password/reset",
        "/sign-in/email",
        "/sign-in/social",
        "/sign-in/sso",
        "/sign-in/username",
        "/sign-out",
        "/sso/callback",
        "/sso/callback/:providerId",
        "/sso/saml2/sp/acs/:providerId",
        "/two-factor/verify-backup-code",
        "/two-factor/verify-totp",
      ]
    `);
    expect(open.signed!.sort()).toEqual(open.cookie);
    expect(open.plain!.sort()).toEqual(open.cookie);
  });

  it("sends a browser that opens a page of the server to the page that says why", async () => {
    await give("account");
    const reply = await ana.fetch("/oauth2/authorize?client_id=x", {
      headers: { accept: "text/html" },
    });
    expect(reply.status).toBe(302);
    expect(reply.headers.get("location")).toBe(`${ORIGIN}/banned`);
  });

  it("lets them sign in and out", async () => {
    await give("account");
    expect((await ana.post("/sign-out")).status).toBe(200);
    expect((await ana.signIn("ana")).status).toBe(200);
    expect((await ana.signIn("ana")).status).toBe(200);
    expect((await ana.post("/update-user", { username: "anna" })).json.code).toBe("BANNED");
  });
});

describe("staff", () => {
  it("are the only ones who can do any of it", async () => {
    const ben = new Browser(site);
    const { id } = await ben.signUp("ben");
    for (const by of [ben, new Browser(site)]) {
      await expect(give("account", anaId, by)).rejects.toThrow();
      await expect(review([], by)).rejects.toThrow();
    }
    await give("account", id);
    const [ban] = (await review()).active;
    await expect(lift(ban!.id, ben)).rejects.toThrow("Nothing here.");
    await expect(lift(ban!.id, ana)).rejects.toThrow("Nothing here.");
    expect(await now(id)).not.toBeNull();
    expect(await now()).toBeNull();
    expect((await staff.post("/give-ban", {})).status).toBe(404);
  });

  it("can't be banned, and have to give a reason", async () => {
    const { user } = (await staff.session())!;
    await expect(give("sharing", user.id)).rejects.toThrow("staff");
    await expect(give("sharing", anaId, staff, "  ")).rejects.toThrow("reason");
    await expect(give("sharing", "nobody")).rejects.toThrow("doesn't exist");
    expect(site.get("ban")).toEqual([]);
  });

  it("can't give the same one twice, or a week to a banned account", async () => {
    await give("sharing");
    await expect(give("sharing")).rejects.toThrow("already");
    await give("account");
    await expect(give("sharing")).rejects.toThrow("already");
    await expect(give("account")).rejects.toThrow("already");
    expect(site.get("ban")).toHaveLength(2);
  });

  it("hear that nothing was saved when the studio doesn't answer", async () => {
    site.unreachable.add(anaId);
    await expect(give("sharing")).rejects.toThrow("nothing changed");
    expect(site.get("ban")).toEqual([]);
    expect(site.mail).toEqual([]);
    site.unreachable.clear();
    await give("account");
    site.unreachable.add(anaId);
    const [ban] = (await review()).active;
    await expect(lift(ban!.id)).rejects.toThrow("nothing changed");
    expect(await now()).toMatchObject({ kind: "account" });
  });

  it("hear that the email wasn't sent, and the ban still counts", async () => {
    site.mailFails = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await give("account")).toMatchObject({ emailed: false });
    expect(await now()).toMatchObject({ kind: "account" });
  });

  it("don't email an account that has no address", async () => {
    site.sqlite
      .prepare("update user set email = 'x@child.invalid', age_group = 'child' where id = ?")
      .run(anaId);
    expect(await give("account")).toMatchObject({ emailed: null });
    expect(site.mail).toEqual([]);
    expect(site.get("banned_identity")).toEqual([]);
  });

  it("leave one row and one answer when two act at once", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    site.beforeTold = () => give("account");
    await expect(give("sharing")).rejects.toThrow("Someone else");
    expect((await review()).active).toHaveLength(1);
    expect(await now()).toMatchObject({ kind: "account" });
    expect(site.hidden.get(anaId)).toBeNull();
  });

  it("agree with the studio when one lifts a week while another bans", async () => {
    await give("sharing");
    const [week] = (await review()).active;
    site.beforeTold = () => give("account");
    await lift(week!.id);
    expect(await now()).toMatchObject({ kind: "account" });
    expect(site.hidden.get(anaId)).toBeNull();
    expect((await review()).active).toHaveLength(1);
  });

  it("can lift one once", async () => {
    await give("account");
    const [ban] = (await review()).active;
    await lift(ban!.id);
    await expect(lift(ban!.id)).rejects.toThrow("already");
    expect((await signUp("ana+2@example.com", "ana2")).status).toBe(200);
    expect((await ana.post("/update-user", { username: "anna" })).status).toBe(200);
  });
});

describe.each(["sharing", "account"] as const)("starting again (%s)", (kind) => {
  const link = async (userId: string, accountId: string, providerId = "github") => {
    const { internalAdapter } = await site.auth.$context;
    return internalAdapter.linkAccount({ userId, providerId, accountId });
  };

  it("is refused with the same email, also after the account is deleted", async () => {
    await give(kind);
    const again = async () => {
      for (const [i, email] of ["ANA+new@example.com", "ana+x+y@Example.com"].entries()) {
        const reply = await signUp(email, `again${i}`);
        expect(reply).toMatchObject({ status: 403, json: { code: IDENTITY_BANNED } });
      }
    };
    await again();
    expect((await ana.post("/delete-user")).status).toBe(200);
    expect(site.get("user", `id = '${anaId}'`)).toEqual([]);
    await again();
    expect((await signUp("ana@example.com", "ana")).status).toBe(403);
    expect((await signUp("anabel@example.com", "anabel")).status).toBe(200);
    expect((await review()).active).toMatchObject([{ username: "ana", deleted: true }]);
  });

  it("is refused with the same GitHub account, and leaves nothing behind", async () => {
    await link(anaId, "7");
    await give(kind);
    expect((await social("7", "other@example.com")).status).toBe(200);
    await ana.post("/delete-user");
    expect((await social("7", "other@example.com")).json.code).toBe(IDENTITY_BANNED);
    expect(site.get("user", "email = 'other@example.com'")).toEqual([]);
    expect((await social("8", "ana@example.com")).json.code).toBe(IDENTITY_BANNED);
    expect((await social("7", "other@example.com", "google")).status).toBe(200);
  });

  it("is refused by connecting the GitHub account to another account", async () => {
    await link(anaId, "7");
    await give(kind);
    await ana.post("/delete-user");
    const { id } = await new Browser(site).signUp("ben");
    await expect(link(id, "7")).rejects.toMatchObject({ body: { code: IDENTITY_BANNED } });
    expect(site.get("user", `id = '${id}'`)).toHaveLength(1);
    verify();
    expect((await social("7", "ben@example.com")).json.code).toBe(IDENTITY_BANNED);
  });

  it("covers another account with the same inbox, and lifting covers both", async () => {
    const second = new Browser(site);
    const { user } = (
      await second.post("/sign-up/email", {
        name: "x",
        username: "second",
        email: "ana+2@example.com",
        password: PASSWORD,
      })
    ).json;
    expect(await give(kind)).toMatchObject({ accounts: 2 });
    expect(await now(user.id)).toMatchObject({ kind });
    expect(site.hidden.has(user.id)).toBe(true);
    const { active } = await review();
    expect(active).toHaveLength(2);
    await lift(active[0]!.id);
    expect([await now(user.id), await now()]).toEqual([null, null]);
    expect(site.hidden.size).toBe(0);
  });

  it("doesn't let someone get another person banned by typing their address", async () => {
    const { json } = await signUp("ana+evil@example.com", "evil");
    await give(kind, json.user.id);
    expect(await now()).toBeNull();
  });

  it("isn't helped by a new username", async () => {
    if (kind === "sharing") await ana.post("/update-user", { username: "renamed" });
    await give(kind);
    site.sqlite.prepare("update user set handle = 'other' where id = ?").run(anaId);
    expect(await now()).toMatchObject({ kind });
    expect((await review()).active[0]).toMatchObject({ username: "other" });
  });

  it("keeps no address or account id", async () => {
    await link(anaId, "7654321");
    await give(kind);
    const kept = JSON.stringify([site.get("ban"), site.get("banned_identity")]);
    expect(site.get("banned_identity")).toHaveLength(2);
    expect(kept).not.toMatch(/ana@|example\.com|7654321/);
  });
});

it("remembers a GitHub account that was connected during the week", async () => {
  await give("sharing");
  const { internalAdapter } = await site.auth.$context;
  const made = await internalAdapter.linkAccount({
    userId: anaId,
    providerId: "github",
    accountId: "7",
  });
  await internalAdapter.deleteAccount(made.id);
  await internalAdapter.linkAccount({ userId: anaId, providerId: "github", accountId: "7" });
  await ana.post("/delete-user");
  expect((await social("7", "other@example.com")).json.code).toBe(IDENTITY_BANNED);
});

it("reads one inbox from every way to write it", async () => {
  expect(tidyEmail(" A.N.A+x@GoogleMail.com ")).toBe("ana@gmail.com");
  expect(tidyEmail("a.na+x@example.com")).toBe("a.na@example.com");
  expect(tidyEmail("+x@example.com")).toBe("+x@example.com");
  expect(await identityHash("one", "email", "ana@x.test")).not.toBe(
    await identityHash("two", "email", "ana@x.test"),
  );
  site.sqlite.prepare("update user set email = 'a.na@gmail.com' where id = ?").run(anaId);
  await give("account");
  for (const email of ["ana@gmail.com", "an.a+b@googlemail.com"])
    expect((await signUp(email, "again")).json.code).toBe(IDENTITY_BANNED);
});

it("doesn't change an account's email to a banned one", async () => {
  await give("account");
  const { id } = await new Browser(site).signUp("ben");
  const { internalAdapter } = await site.auth.$context;
  await expect(internalAdapter.updateUser(id, { email: "ana+b@example.com" })).rejects.toThrow();
});

it("doesn't sign in the desktop app, even when it was approved before the ban", async () => {
  const { desktopSignIn } = await import("../src/lib/server/desktopSignIn.ts");
  const { internalAdapter } = await site.auth.$context;
  const verifier = "v".repeat(43);
  await internalAdapter.createVerificationValue({
    identifier: `desktop-signin:${await challengeOf(verifier)}`,
    value: anaId,
    expiresAt: new Date(Date.now() + 60_000),
  });
  await give("account");
  const { dispatchAuthEndpoint } = await import("better-auth/api");
  const context = await site.auth.$context;
  const exchange = desktopSignIn().endpoints.exchangeDesktopSignIn;
  await expect(
    dispatchAuthEndpoint(exchange as never, { context, body: { verifier } } as never),
  ).rejects.toMatchObject({ body: { code: "BANNED" } });
  await expect(
    dispatchAuthEndpoint(
      desktopSignIn().endpoints.approveDesktopSignIn as never,
      { context, headers: cookies(ana), body: { challenge: "c".repeat(43) } } as never,
    ),
  ).rejects.toMatchObject({ body: { code: "BANNED" } });
});

it("limits a passkey's session the same way", async () => {
  await give("account");
  const { internalAdapter } = await site.auth.$context;
  const { token } = await internalAdapter.createSession(anaId);
  const reply = await new Browser(site).fetch("/list-accounts", {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(reply.json.code).toBe("BANNED");
});

describe("Sign in with Sprocket", () => {
  const HOME = "https://tasks.example/app/";
  const verifier = "v".repeat(43);
  let clientId: string;
  const request = async () =>
    `/oauth2/authorize?${new URLSearchParams({
      client_id: clientId,
      response_type: "code",
      redirect_uri: HOME,
      scope: "profile cloud offline_access",
      state: "abc",
      code_challenge: await challengeOf(verifier),
      code_challenge_method: "S256",
    })}`;
  const goes = async (browser: Browser) =>
    new URL(
      (await browser.fetch(await request())).headers.get("location") ?? "about:blank",
      ORIGIN,
    );
  const token = async (body: Record<string, string>) => {
    const response = await site.auth.handler(
      new Request(`${ORIGIN}/api/auth/oauth2/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: clientId, ...body }),
      }),
    );
    // oxlint-disable-next-line typescript/no-explicit-any
    return { status: response.status, json: (await response.json()) as any };
  };
  const trade = (code: string) =>
    token({
      grant_type: "authorization_code",
      redirect_uri: HOME,
      code_verifier: verifier,
      code,
    });
  const me = (access: string) =>
    new Browser(site).fetch("/apps/me", { headers: { authorization: `Bearer ${access}` } });
  const allow = async () => {
    const consent = await goes(ana);
    const { json } = await ana.post("/oauth2/consent", {
      accept: true,
      oauth_query: consent.search.slice(1),
    });
    return new URL(json.url).searchParams.get("code")!;
  };

  beforeEach(async () => {
    const { json } = await staff.post("/apps/create", {
      name: "Tasks",
      project: "11111111-2222-4333-8444-555555555555",
      redirects: [HOME],
    });
    clientId = json.clientId;
  });

  it("gives an app nothing about a banned person, from before or after", async () => {
    const { json } = await trade(await allow());
    expect((await me(json.access_token)).status).toBe(200);
    await give("account");
    expect((await me(json.access_token)).status).toBe(401);
    const fresh = { grant_type: "refresh_token", refresh_token: json.refresh_token };
    expect((await token(fresh)).status).not.toBe(200);
    expect((await ana.fetch(await request())).json.code).toBe("BANNED");
  });

  it("opens nothing with a code from just before the ban", async () => {
    const code = await allow();
    await give("account");
    const { json } = await trade(code);
    if (json.access_token) expect((await me(json.access_token)).status).toBe(401);
  });

  it("doesn't go on to the app when a banned person signs in for it", async () => {
    await trade(await allow());
    await give("account");
    const browser = new Browser(site);
    const signIn = await goes(browser);
    expect(signIn.pathname).toBe("/signin");
    const reply = await browser.post("/sign-in/email", {
      email: "ana@example.com",
      password: PASSWORD,
      oauth_query: signIn.search.slice(1),
    });
    expect(JSON.stringify(reply.json)).not.toContain("code=");
    expect(reply.json.code).toBe("BANNED");
  });

  it("closes an app that a banned person made, until the ban is lifted", async () => {
    const { json } = await ana.post("/apps/create", {
      name: "Notes",
      project: "aaaaaaaa-2222-4333-8444-555555555555",
      redirects: [HOME],
    });
    clientId = json.clientId;
    await give("account");
    expect((await goes(staff)).pathname).not.toBe("/consent");
    await lift((await review()).active[0]!.id);
    expect((await goes(staff)).pathname).toBe("/consent");
  });
});

it("someone who may only look at bans can't give or lift one, and hears that it isn't there", async () => {
  await give("sharing");
  const [ban] = site.get("ban") as { id: string }[];
  site.mayStaff = ({ email }, what) => email.startsWith("staff") && what === "review";
  expect((await review([anaId])).owners[0]).toMatchObject({ now: "sharing", staff: false });
  await expect(give("account")).rejects.toMatchObject({ statusCode: 404 });
  await expect(lift(ban!.id)).rejects.toMatchObject({ statusCode: 404 });
  site.mayStaff = () => false;
  await expect(review([anaId])).rejects.toMatchObject({ statusCode: 404 });
});
