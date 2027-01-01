import { createHash, randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { appProblem } from "../src/lib/account/apps/rules.ts";
import { APPS_SECRET, Browser, codeFor, ORIGIN, PASSWORD, Site } from "./account.ts";

const PROJECT = "11111111-2222-4333-8444-555555555555";
const OTHER_PROJECT = "aaaaaaaa-2222-4333-8444-555555555555";
const HOME = "https://tasks.example/app/";

let site: Site;
let owner: Browser;
let player: Browser;
let clientId: string;

const makeApp = (browser: Browser, project = PROJECT, name = "Tasks") =>
  browser.post("/apps/create", { name, project, redirects: [HOME] });

beforeEach(async () => {
  site = new Site();
  owner = new Browser(site);
  await owner.signUp("maker");
  player = new Browser(site);
  await player.signUp("player");
  clientId = (await makeApp(owner)).json.clientId;
});

const verifierOf = () => randomBytes(32).toString("base64url");
const challengeOf = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

async function authorize(browser: Browser, changes: Record<string, string | null> = {}) {
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: HOME,
    scope: "profile cloud offline_access",
    state: "abc",
    code_challenge: challengeOf("v".repeat(43)),
    code_challenge_method: "S256",
  });
  for (const [name, value] of Object.entries(changes))
    if (value === null) params.delete(name);
    else params.set(name, value);
  const { headers } = await browser.fetch(`/oauth2/authorize?${params}`);
  return new URL(headers.get("location") ?? "about:blank", ORIGIN);
}

async function allow(browser: Browser, consent: URL, accept = true) {
  expect(consent.pathname).toBe("/consent");
  const { json } = await browser.post("/oauth2/consent", {
    accept,
    oauth_query: consent.search.slice(1),
  });
  return new URL(json.url);
}

// An app on another site: no cookies.
async function token(body: Record<string, string>) {
  const response = await site.auth.handler(
    new Request(`${ORIGIN}/api/auth/oauth2/token`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: new URL(HOME).origin,
      },
      body: new URLSearchParams(body),
    }),
  );
  // oxlint-disable-next-line typescript/no-explicit-any
  return { status: response.status, json: (await response.json()) as any };
}

const trade = (code: string, changes: Record<string, string> = {}) =>
  token({
    grant_type: "authorization_code",
    client_id: clientId,
    redirect_uri: HOME,
    code_verifier: "v".repeat(43),
    code,
    ...changes,
  });

async function signIn(browser = player, changes: Record<string, string | null> = {}) {
  const verifier = verifierOf();
  let url = await authorize(browser, { code_challenge: challengeOf(verifier), ...changes });
  if (url.pathname === "/consent") url = await allow(browser, url);
  const { json } = await trade(url.searchParams.get("code")!, { code_verifier: verifier });
  return json as { access_token: string; refresh_token: string; scope: string };
}

const withToken = (access: string, path: string, init: RequestInit = {}) =>
  new Browser(site).fetch(path, {
    ...init,
    headers: { ...(init.headers as object), authorization: `Bearer ${access}` },
  });

const check = (access: string, secret = APPS_SECRET) =>
  new Browser(site).fetch("/apps/check", {
    method: "POST",
    headers: { "content-type": "application/json", "x-sprocket-apps-secret": secret },
    body: JSON.stringify({ token: access }),
  });

describe("app details", () => {
  const app = { name: "Tasks", redirects: [HOME], project: PROJECT };
  it("takes full https addresses, and http only on this computer", () => {
    expect(appProblem(app)).toBeUndefined();
    expect(appProblem({ ...app, redirects: ["http://localhost:8080/"] })).toBeUndefined();
    for (const bad of [
      "http://tasks.example/",
      "https://*.example/",
      "https://tasks.example/#top",
      "https://user@tasks.example/",
      "javascript:alert(1)",
      "file:///index.html",
      "tasks.example",
      "https://tasks.example",
    ])
      expect(appProblem({ ...app, redirects: [bad] }), bad).toBeDefined();
  });

  it("can't look like it's from Sprocket, or hide characters", () => {
    for (const name of [
      "Sprocket",
      "S p r o c k e t Login",
      "Ｓｐｒｏｃｋｅｔ",
      "Ta\u202Esks",
      "",
      "a".repeat(41),
    ])
      expect(appProblem({ ...app, name }), name).toBeDefined();
  });
});

describe("making an app", () => {
  it("needs an account", async () => {
    expect((await makeApp(new Browser(site))).status).toBe(401);
  });

  it("can't take a project someone else has an app for", async () => {
    expect((await makeApp(player)).status).toBe(409);
    expect((await makeApp(player, OTHER_PROJECT)).status).toBe(200);
    expect((await makeApp(owner)).status).toBe(200);
  });

  it("is only for its owner to change or delete", async () => {
    const change = { clientId, name: "Mine now", redirects: ["https://evil.example/"] };
    expect((await player.post("/apps/update", change)).status).toBe(404);
    expect((await player.post("/apps/delete", { clientId })).status).toBe(404);
    expect((await owner.post("/apps/update", { ...change, name: "Tasks 2" })).status).toBe(200);
  });

  it("isn't for people who can't use it", async () => {
    site.refused.add("player@example.com");
    expect((await makeApp(player, OTHER_PROJECT)).status).toBe(403);
  });

  it("has no other way in", async () => {
    const body = { redirect_uris: ["https://evil.example/"], token_endpoint_auth_method: "none" };
    for (const path of [
      "/oauth2/register",
      "/oauth2/create-client",
      "/oauth2/update-client",
      "/oauth2/introspect",
      "/oauth2/userinfo",
    ])
      expect((await owner.post(path, body)).status, path).toBe(404);
    expect((await owner.fetch("/oauth2/get-clients")).status).toBe(404);
  });
});

describe("signing in to an app", () => {
  it("gives the app an id of its own and the username, never the name or email", async () => {
    const tokens = await signIn();
    const { json } = await withToken(tokens.access_token, "/apps/me");
    expect(Object.keys(json).sort()).toEqual(["id", "username"]);
    expect(json.username).toBe("player");
    expect(json.id).not.toBe((await player.session())!.user.id);
    expect(JSON.stringify(tokens)).not.toMatch(/realname|example\.com/);

    clientId = (await makeApp(owner, OTHER_PROJECT, "Other")).json.clientId;
    const other = await withToken((await signIn()).access_token, "/apps/me");
    expect(other.json.id).not.toBe(json.id);
  });

  it("asks someone signed out to sign in, and asks everyone the first time", async () => {
    expect((await authorize(new Browser(site))).pathname).toBe("/signin");
    expect((await authorize(player)).pathname).toBe("/consent");
    await signIn();
    expect((await authorize(player)).origin).toBe(new URL(HOME).origin);
  });

  it("goes back without a code when they cancel", async () => {
    const url = await allow(player, await authorize(player), false);
    expect(url.href.startsWith(HOME)).toBe(true);
    expect(url.searchParams.get("error")).toBe("access_denied");
    expect(url.searchParams.has("code")).toBe(false);
  });

  it("describes the request, unless someone changed it", async () => {
    const consent = await authorize(player);
    const describeIt = (request: string) => site.auth.api.describeRequest({ query: { request } });
    expect(await describeIt(consent.search.slice(1))).toEqual({
      name: "Tasks",
      site: "tasks.example",
      maker: "maker",
      scopes: ["profile", "cloud", "offline_access"],
    });
    consent.searchParams.set("scope", "profile");
    expect(await describeIt(consent.search.slice(1))).toBeNull();
  });

  it("only goes back to an address the app listed", async () => {
    for (const redirect_uri of [
      "https://evil.example/",
      `${HOME}more`,
      `${HOME}?next=evil`,
      "https://tasks.example/app",
      "https://tasks.example:8443/app/",
    ]) {
      const url = await authorize(player, { redirect_uri });
      expect(url.origin, redirect_uri).toBe(ORIGIN);
      expect(url.pathname).toBe("/signin");
      expect(url.searchParams.get("error")).toBe("invalid_redirect");
    }
  });

  it("matches the port on localhost too", async () => {
    const redirects = ["http://localhost:8080/"];
    await owner.post("/apps/update", { clientId, name: "Tasks", redirects });
    const at = (redirect_uri: string) => authorize(player, { redirect_uri });
    expect((await at("http://localhost:8080/")).pathname).toBe("/consent");
    expect((await at("http://localhost:9999/")).searchParams.get("error")).toBe("invalid_redirect");
  });

  it("needs PKCE", async () => {
    for (const changes of <Record<string, string | null>[]>[
      { code_challenge: null, code_challenge_method: null },
      { code_challenge_method: "plain" },
    ]) {
      const url = await authorize(player, changes);
      expect(url.searchParams.get("error")).toBe("invalid_request");
      expect(url.searchParams.has("code")).toBe(false);
    }
    const url = await allow(player, await authorize(player));
    const code = url.searchParams.get("code")!;
    const wrong = await trade(code, { code_verifier: "w".repeat(43) });
    expect(wrong.status).toBeGreaterThanOrEqual(400);
    expect(wrong.json.access_token).toBeUndefined();
  });

  it("takes each code once", async () => {
    const url = await allow(player, await authorize(player));
    const code = url.searchParams.get("code")!;
    expect((await trade(code)).status).toBe(200);
    expect((await trade(code)).json.access_token).toBeUndefined();
  });

  it("turns down scopes that don't exist", async () => {
    for (const scope of ["openid", "email", "profile admin"]) {
      const url = await authorize(player, { scope });
      expect(url.searchParams.get("error"), scope).toBe("invalid_scope");
    }
  });

  it("asks for the two-factor code first, like any sign-in", async () => {
    const { json } = await player.post("/two-factor/enable", { password: PASSWORD });
    await player.post("/two-factor/verify-totp", { code: codeFor(json.totpURI) });
    const other = new Browser(site);
    await other.signIn("player");
    expect((await authorize(other)).pathname).toBe("/signin");
    await other.post("/two-factor/verify-totp", { code: codeFor(json.totpURI) });
    expect((await authorize(other)).pathname).toBe("/consent");
  });

  it("isn't for people who can't use it", async () => {
    const consent = await authorize(player);
    site.refused.add("player@example.com");
    const { status } = await player.post("/oauth2/consent", {
      accept: true,
      oauth_query: consent.search.slice(1),
    });
    expect(status).toBe(403);
  });

  it("is off without its secret", async () => {
    site = new Site(false);
    const browser = new Browser(site);
    await browser.signUp("maker");
    expect((await makeApp(browser)).status).toBe(404);
    expect((await browser.fetch("/oauth2/authorize")).status).toBe(404);
  });
});

describe("a token", () => {
  it("isn't a session", async () => {
    const { access_token, refresh_token } = await signIn();
    for (const bearer of [access_token, refresh_token]) {
      expect((await withToken(bearer, "/get-session")).json).toBeNull();
      for (const path of ["/passkey/list-user-passkeys", "/list-accounts"])
        expect((await withToken(bearer, path)).status, path).toBe(401);
      for (const path of ["/apps/create", "/apps/delete", "/update-user", "/delete-user"]) {
        const reply = await withToken(bearer, path, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: "x", clientId, project: PROJECT, redirects: [HOME] }),
        });
        expect(reply.status, path).toBe(401);
      }
    }
  });

  it("tells the studio whose it is and the app's one project", async () => {
    const { access_token } = await signIn();
    expect((await check(access_token)).json).toEqual({
      userId: (await player.session())!.user.id,
      project: PROJECT,
    });
    expect((await check(access_token, "wrong")).status).toBe(404);
    expect((await check(access_token, "")).status).toBe(404);
    expect((await check("sprocket_at_made-up")).status).toBe(401);
  });

  it("opens only what the app asked for", async () => {
    const { access_token } = await signIn(player, { scope: "profile" });
    expect((await check(access_token)).json.project).toBeNull();
    clientId = (await makeApp(owner, OTHER_PROJECT, "Other")).json.clientId;
    const cloudOnly = await signIn(player, { scope: "cloud" });
    expect((await withToken(cloudOnly.access_token, "/apps/me")).status).toBe(403);
    expect((await check(cloudOnly.access_token)).json.project).toBe(OTHER_PROJECT);
  });

  it("lasts an hour, and the refresh token gets another", async () => {
    const tokens = await signIn();
    site.sqlite.exec("update oauth_access_token set expires_at = 1000");
    expect((await check(tokens.access_token)).status).toBe(401);
    const refresh = { grant_type: "refresh_token", client_id: clientId };
    const next = await token({ ...refresh, refresh_token: tokens.refresh_token });
    expect((await check(next.json.access_token)).status).toBe(200);
    // Signing out of Sprocket in the browser leaves the app signed in.
    await player.post("/sign-out");
    const last = await token({ ...refresh, refresh_token: next.json.refresh_token });
    expect((await check(last.json.access_token)).status).toBe(200);
  });

  it("stops when the app is disconnected, deleted, or gives it back", async () => {
    const first = await signIn();
    expect((await player.post("/apps/disconnect", { clientId })).status).toBe(200);
    expect((await check(first.access_token)).status).toBe(401);
    const refresh = { grant_type: "refresh_token", client_id: clientId };
    const refreshed = await token({ ...refresh, refresh_token: first.refresh_token });
    expect(refreshed.json.access_token).toBeUndefined();
    expect((await authorize(player)).pathname).toBe("/consent");

    const second = await signIn();
    const revoked = await site.auth.handler(
      new Request(`${ORIGIN}/api/auth/oauth2/revoke`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: clientId, token: second.refresh_token }),
      }),
    );
    expect(revoked.status).toBe(200);
    expect((await check(second.access_token)).status).toBe(401);

    const third = await signIn();
    await owner.post("/apps/delete", { clientId });
    expect((await check(third.access_token)).status).toBe(401);
    expect(site.get("oauth_consent")).toEqual([]);
  });

  it("opens nothing from a code that outlived Disconnect", async () => {
    await signIn();
    const url = await authorize(player);
    await player.post("/apps/disconnect", { clientId });
    const { json } = await trade(url.searchParams.get("code")!);
    if (json.access_token) expect((await check(json.access_token)).status).toBe(401);
  });

  it("goes away with the account", async () => {
    const { access_token } = await signIn();
    site.sqlite.exec("delete from user where handle = 'player'");
    expect((await check(access_token)).status).toBe(401);
    expect(site.get("oauth_refresh_token")).toEqual([]);
  });
});

it("lists someone's own apps and the ones they're signed in to", async () => {
  await signIn();
  const list = async (browser: Browser) => {
    const cookie = [...browser.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    return site.auth.api.listApps({ headers: new Headers({ cookie }) });
  };
  expect(await list(owner)).toMatchObject({
    mine: [{ clientId, name: "Tasks", project: PROJECT, redirects: [HOME] }],
    connected: [],
  });
  expect(await list(player)).toMatchObject({
    mine: [],
    connected: [{ clientId, name: "Tasks", maker: "maker", cloud: true }],
  });
});
