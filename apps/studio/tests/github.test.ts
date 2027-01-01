import { repoFrom } from "../src/github/names.ts";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as git from "isomorphic-git";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { gitHttp } from "../src/github/client.ts";
import { open, readKey, seal } from "../src/github/seal.ts";
import {
  createGitHub,
  GITHUB_LIMITS,
  type Connection,
  type GitHubDeps,
} from "../src/github/server.ts";
import { Repo, type GitFs } from "../src/project/git/repo.ts";
import { isProjectFile } from "../src/project/git/tree.ts";
import { FakeGitHub } from "./fakeGitHub.ts";

const STUDIO = "http://localhost:3001";
const key = readKey(btoa("k".repeat(32)))!;
const project = {
  "sprocket.json": '{ "name": "Hop" }\n',
  "scenes/Main/scene.json": '{ "a": 1 }\n',
};

let hub: FakeGitHub;
let saved: Map<string, Connection>;
let counts: Map<string, number>;
let user: string | null;
let deps: GitHubDeps;
const dirs: string[] = [];

const serve = (path: string, init: RequestInit = {}) =>
  createGitHub(deps).serve(
    new Request(`${STUDIO}/api/github/${path}`, init),
    path.replace(/\?.*/, ""),
  );
const json = async (response: Response) => (await response.json()) as Record<string, unknown>;

async function link(userId = "u1", expiresAt = Date.now() + 8 * 3600_000) {
  const token = hub.issue("octocat");
  saved.set(userId, {
    login: "octocat",
    accessToken: await seal(key, userId, token.access_token),
    refreshToken: await seal(key, userId, token.refresh_token),
    accessExpiresAt: expiresAt,
  });
  return token;
}

async function newRepo(remote?: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sprocket-git-"));
  dirs.push(dir);
  const repo = new Repo(git, fs as unknown as GitFs, dir, isProjectFile);
  await repo.init();
  if (remote) await repo.setRemote(remote);
  return repo;
}

beforeEach(() => {
  hub = new FakeGitHub();
  saved = new Map();
  counts = new Map();
  user = "u1";
  deps = {
    config: { clientId: "client-id", clientSecret: "client-secret", slug: "sprocket-git", key },
    fetch: hub.fetch,
    userOf: async () => user,
    signInUrl: (next) => `http://localhost:3000/signin?next=${encodeURIComponent(next)}`,
    overLimit: async (name, limit) => {
      counts.set(name, (counts.get(name) ?? 0) + 1);
      return counts.get(name)! > limit;
    },
    connections: {
      get: async (id) => saved.get(id),
      set: async (id, connection) => void saved.set(id, connection),
      delete: async (id) => void saved.delete(id),
    },
  };
  // The studio's page asks its own server, never GitHub.
  vi.stubGlobal("location", new URL(STUDIO));
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    expect(url.origin).toBe(STUDIO);
    expect(new Headers(init.headers).has("authorization")).toBe(false);
    return serve(url.pathname.replace("/api/github/", "") + url.search, init);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  hub.close();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("the server", () => {
  test("says GitHub isn't available, and nothing else, without the app's settings", async () => {
    deps.config = undefined;
    expect(await json(await serve("status"))).toEqual({
      available: false,
      signedIn: false,
      login: null,
    });
    for (const path of ["connect", "callback", "repos", "repos/a/b"])
      expect((await serve(path)).status).toBe(404);
    expect(hub.calls).toEqual([]);
  });

  test("needs a signed-in account, and a connection of its own", async () => {
    await link("someone-else");
    expect(await json(await serve("repos"))).toMatchObject({ problem: "connect" });
    user = null;
    expect((await serve("repos")).status).toBe(401);
    expect((await serve("git/a/b.git/info/refs?service=git-upload-pack")).status).toBe(401);
    expect(hub.calls).toEqual([]);
  });

  test("only passes on git's own requests to github.com", async () => {
    await link();
    const refused = [
      "git/a/b.git/info/refs",
      "git/a/b.git/info/refs?service=git-upload-archive",
      "git/a/b.git/config",
      "git/a/b",
      "git/a/b/archive/main.zip",
      "git/../b.git/info/refs?service=git-upload-pack",
      "git/a/...git/info/refs?service=git-upload-pack",
      "git/a@evil.example/b.git/info/refs?service=git-upload-pack",
      "git/https://evil.example/b.git/info/refs?service=git-upload-pack",
      "repos/a/..",
      "repos/a/b/collaborators",
      "user",
    ];
    for (const path of refused) {
      const response = await createGitHub(deps).serve(
        new Request(`${STUDIO}/api/github/x${path.replace(/^[^?]*/, "")}`),
        path.replace(/\?.*/, ""),
      );
      expect([path, response.status]).toEqual([path, 404]);
    }
    expect((await serve("git/a/b.git/git-receive-pack")).status).toBe(405);
    expect(hub.calls).toEqual([]);
  });

  test("follows no redirects", async () => {
    await link();
    hub.addRepo("octocat/hop");
    hub.redirectTo = "https://evil.example/steal";
    for (const path of [
      "git/octocat/hop.git/info/refs?service=git-upload-pack",
      "repos/octocat/hop",
    ]) {
      const response = await serve(path);
      expect(response.status).toBe(409);
      expect(response.headers.has("location")).toBe(false);
    }
    expect(hub.calls.every((c) => new URL(c.url).hostname.endsWith("github.com"))).toBe(true);
  });

  test("never answers with a token, and keeps only encrypted ones", async () => {
    const { access_token, refresh_token } = await link();
    hub.addRepo("octocat/hop");
    const answers = await Promise.all(
      [
        "status",
        "repos",
        "repos/octocat/hop",
        "repos/octocat/none",
        "git/octocat/hop.git/info/refs?service=git-receive-pack",
      ].map((path) => serve(path)),
    );
    for (const answer of answers) {
      const all = JSON.stringify([...answer.headers]) + (await answer.text());
      expect(all).not.toMatch(/gh[ur]_|client-secret|never-pass-this-on|github=1/);
    }
    expect(JSON.stringify([...saved])).not.toMatch(/gh[ur]_/);
    const stored = saved.get("u1")!;
    expect(await open(key, "u1", stored.accessToken)).toBe(access_token);
    expect(await open(key, "u1", stored.refreshToken!)).toBe(refresh_token);
    expect(await open(key, "u2", stored.accessToken)).toBeUndefined();
  });

  test("refuses other sites, except the desktop app's bearer token", async () => {
    await link();
    const headers = { origin: "https://evil.example" };
    expect((await serve("connection", { method: "DELETE", headers })).status).toBe(403);
    expect(saved.has("u1")).toBe(true);
    const desktop = { origin: "tauri://localhost", authorization: "Bearer session" };
    expect((await serve("connection", { method: "DELETE", headers: desktop })).status).toBe(200);
  });

  test("limits requests an hour and the size of a push", async () => {
    await link();
    hub.addRepo("octocat/hop");
    const push = (size: number) =>
      serve("git/octocat/hop.git/git-receive-pack", {
        method: "POST",
        body: new ReadableStream({
          pull(controller) {
            controller.enqueue(new Uint8Array(1024 * 1024));
            if ((size -= 1024 * 1024) <= 0) controller.close();
          },
        }),
        duplex: "half",
      } as RequestInit);
    expect((await push(GITHUB_LIMITS.pushBytes + 1)).status).toBe(413);
    counts.set("github:u1", GITHUB_LIMITS.requestsPerHour);
    const asked = hub.calls.length;
    expect((await serve("repos")).status).toBe(429);
    expect(hub.calls.length).toBe(asked);
  });

  test("lists and creates repos, private unless asked", async () => {
    await link();
    const create = async (body: unknown) =>
      serve("repos", { method: "POST", body: JSON.stringify(body) });
    expect(await json(await create({ name: "hop" }))).toEqual({
      fullName: "octocat/hop",
      private: true,
      canPush: true,
      defaultBranch: "main",
    });
    expect(await json(await create({ name: "open", private: false }))).toMatchObject({
      private: false,
    });
    expect((await create({ name: "hop" })).status).toBe(409);
    expect((await create({ name: "../hop" })).status).toBe(400);
    expect((await create({ owner: "team/../x", name: "hop" })).status).toBe(400);
    expect(await json(await create({ owner: "team", name: "hop" }))).toMatchObject({
      fullName: "team/hop",
    });
    expect(await json(await create({ owner: "Octocat", name: "own" }))).toMatchObject({
      fullName: "octocat/own",
    });
    hub.canCreate = false;
    expect(await json(await create({ name: "more" }))).toMatchObject({ problem: "access" });
    expect(((await json(await serve("repos"))).repos as unknown[]).length).toBe(4);
  });
});

test("a bare name is the person's own repo", () => {
  expect(repoFrom("hop", "octocat")).toBe("octocat/hop");
  expect(repoFrom("octocat/hop", "octocat")).toBe("octocat/hop");
  expect(repoFrom("team/my game", "octocat")).toBe("team/my-game");
  for (const text of ["", "team/", "a/b/c", "hop!"])
    expect(repoFrom(text, "octocat")).toBeUndefined();
});

describe("connecting", () => {
  async function start(query = "") {
    const response = await serve(`connect${query}`);
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    return { response, cookie, to: new URL(response.headers.get("location") ?? STUDIO) };
  }

  test("goes to GitHub and back, and saves the connection", async () => {
    const { response, cookie, to } = await start("?account=u1");
    expect(response.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Lax/);
    expect(to.origin + to.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(to.searchParams.get("redirect_uri")).toBe(`${STUDIO}/api/github/callback`);
    expect(to.searchParams.has("scope")).toBe(false);
    const back = await serve(`callback?code=good-code&state=${to.searchParams.get("state")}`, {
      headers: { cookie: cookie! },
    });
    expect(back.status).toBe(200);
    expect(await back.text()).not.toMatch(/gh[ur]_/);
    expect(await json(await serve("status"))).toMatchObject({ signedIn: true, login: "octocat" });
  });

  test("sends someone without the app installed to choose repos", async () => {
    hub.installed = false;
    const { cookie, to } = await start();
    const back = await serve(`callback?code=good-code&state=${to.searchParams.get("state")}`, {
      headers: { cookie: cookie! },
    });
    expect(back.headers.get("location")).toBe(
      "https://github.com/apps/sprocket-git/installations/new",
    );
  });

  test("refuses an answer that this browser and account didn't ask for", async () => {
    const { cookie, to } = await start();
    const state = to.searchParams.get("state");
    const back = (query: string, headers: Record<string, string> = {}) =>
      serve(`callback?code=good-code&state=${query}`, { headers });
    expect((await back(state!)).status).toBe(400);
    expect((await back("other", { cookie: cookie! })).status).toBe(400);
    user = "u2";
    expect((await back(state!, { cookie: cookie! })).status).toBe(400);
    expect(saved.size).toBe(0);
  });

  test("signs in first, and refuses a browser with another account", async () => {
    expect((await start("?account=u2")).response.status).toBe(409);
    user = null;
    expect((await start()).to.origin).toBe("http://localhost:3000");
  });
});

describe("access that ends", () => {
  test("refreshes an expired token, once for requests at the same time", async () => {
    await link("u1", Date.now() - 1000);
    hub.addRepo("octocat/hop");
    const answers = await Promise.all([serve("repos/octocat/hop"), serve("repos/octocat/hop")]);
    expect(answers.map((a) => a.status)).toEqual([200, 200]);
    expect(saved.get("u1")!.accessExpiresAt).toBeGreaterThan(Date.now());
  });

  test("asks to connect again after GitHub ended it, and forgets the tokens", async () => {
    await link();
    hub.tokens.clear();
    hub.refreshTokens.clear();
    expect(await json(await serve("repos"))).toMatchObject({ problem: "connect" });
    expect(saved.size).toBe(0);
  });

  test("keeps the connection when GitHub can't be reached", async () => {
    await link("u1", Date.now() - 1000);
    hub.down = true;
    expect((await serve("repos")).status).toBe(502);
    expect(saved.size).toBe(1);
  });

  test("disconnecting ends it on GitHub too, and works when GitHub is down", async () => {
    const { access_token } = await link();
    expect(await json(await serve("connection", { method: "DELETE" }))).toEqual({ revoked: true });
    expect(hub.revoked).toEqual([access_token]);
    expect(saved.size).toBe(0);
    await link();
    hub.down = true;
    expect(await createGitHub(deps).forget("u1")).toBe(false);
    expect(saved.size).toBe(0);
  });
});

// Each test starts many git processes, which are slow while the whole suite runs.
describe("a linked repo", { timeout: 30_000 }, () => {
  beforeEach(async () => {
    await link();
    hub.addRepo("octocat/hop");
  });

  test("pushes to an empty repo, and counts what's ahead", async () => {
    const repo = await newRepo("octocat/hop");
    await repo.writeTree(project);
    await repo.commit("First");
    expect(await repo.remoteState()).toMatchObject({ ahead: 1, behind: 0, published: false });
    await repo.push(gitHttp);
    expect(hub.tip("octocat/hop")).toBe(await repo.head());
    expect(hub.files("octocat/hop")).toEqual(Object.keys(project).sort());
    expect(await repo.remoteState()).toMatchObject({ ahead: 0, behind: 0, published: true });
    await repo.writeTree({ ...project, "sprocket.json": '{ "name": "Hop 2" }\n' });
    await repo.commit("Second");
    expect(await repo.remoteState()).toMatchObject({ ahead: 1, behind: 0 });
    await repo.push(gitHttp);
    expect(hub.tip("octocat/hop")).toBe(await repo.head());
  });

  test("never overwrites newer commits: it says to pull, then merges", async () => {
    const repo = await newRepo("octocat/hop");
    await repo.writeTree(project);
    await repo.commit("First");
    await repo.push(gitHttp);
    hub.commit("octocat/hop", { "scenes/Main/scene.json": '{ "a": 2 }\n' });
    const theirs = hub.tip("octocat/hop");
    const mine = { ...project, "sprocket.json": '{ "name": "Hop 2" }\n' };
    await repo.writeTree(mine);
    await repo.commit("Second");
    await expect(repo.push(gitHttp)).rejects.toThrow("Pull first, then push.");
    expect(hub.tip("octocat/hop")).toBe(theirs);
    expect(await repo.remoteState()).toMatchObject({ ahead: 1, behind: 1 });
    expect(await repo.pull(gitHttp)).toEqual({
      ...mine,
      "scenes/Main/scene.json": '{ "a": 2 }\n',
    });
    expect(await repo.status()).toEqual([]);
    expect(await repo.remoteState()).toMatchObject({ ahead: 2, behind: 0 });
    await repo.push(gitHttp);
    expect(hub.tip("octocat/hop")).toBe(await repo.head());
  });

  test("a pull that conflicts, or isn't a project, changes nothing", async () => {
    const repo = await newRepo("octocat/hop");
    await repo.writeTree(project);
    await repo.commit("First");
    await repo.push(gitHttp);
    hub.commit("octocat/hop", { "sprocket.json": "not json\n" });
    const before = await repo.head();
    await expect(
      repo.pull(gitHttp, (files) => void JSON.parse(files["sprocket.json"] as string)),
    ).rejects.toThrow("can't open the project in octocat/hop");
    expect(await repo.head()).toBe(before);
    expect(await repo.readTree()).toEqual(project);
    await repo.writeTree({ ...project, "sprocket.json": '{ "name": "Mine" }\n' });
    await repo.commit("Mine");
    await expect(repo.pull(gitHttp)).rejects.toThrow("Both branches changed sprocket.json");
    expect(await repo.status()).toEqual([]);
    expect((await repo.readTree())["sprocket.json"]).toBe('{ "name": "Mine" }\n');
  });

  test("keeps a README from GitHub beside the project", async () => {
    hub.commit("octocat/hop", { "README.md": "# Hop\n", "docs/files/a.txt": "a\n" });
    const repo = await newRepo("octocat/hop");
    await repo.writeTree(project);
    await repo.commit("First");
    await expect(repo.push(gitHttp)).rejects.toThrow("Pull first");
    await repo.pull(gitHttp);
    await repo.writeTree(project);
    expect(await repo.status()).toEqual([]);
    await repo.push(gitHttp);
    expect(hub.files("octocat/hop")).toEqual([
      "README.md",
      "docs/files/a.txt",
      "scenes/Main/scene.json",
      "sprocket.json",
    ]);
  });

  test("with no commits here, starts from GitHub's", async () => {
    hub.commit("octocat/hop", { "README.md": "# Hop\n" });
    const repo = await newRepo("octocat/hop");
    await repo.writeTree(project);
    expect(await repo.pull(gitHttp)).toBeUndefined();
    await repo.writeTree(project);
    expect((await repo.status()).map((c) => [c.path, c.kind])).toEqual([
      ["scenes/Main/scene.json", "added"],
      ["sprocket.json", "added"],
    ]);
    await repo.commit("Add the project");
    await repo.push(gitHttp);

    const second = await newRepo("octocat/hop");
    await second.writeTree({ "sprocket.json": "{}\n", "files/Old.blocks.json": "{}\n" });
    const files = await second.pull(gitHttp);
    expect(files).toEqual({ ...project, "README.md": "# Hop\n" });
    await second.writeTree(project);
    expect(await second.status()).toEqual([]);
    expect(await second.remoteState()).toMatchObject({ ahead: 0, behind: 0 });
  });

  test("won't mix two different projects", async () => {
    hub.commit("octocat/hop", { "sprocket.json": '{ "name": "Other" }\n' });
    const repo = await newRepo("octocat/hop");
    await repo.writeTree(project);
    await repo.commit("First");
    await expect(repo.pull(gitHttp)).rejects.toThrow("has a different project");
  });

  test("shows branches from GitHub, and forgets them with the repo", async () => {
    hub.commit("octocat/hop", project);
    const repo = await newRepo("octocat/hop");
    await repo.pull(gitHttp);
    hub.commit("octocat/hop", { ...project, "README.md": "idea\n" }, "idea");
    await repo.fetch(gitHttp);
    expect((await repo.remoteState())!.branches).toEqual(["idea"]);
    expect(await repo.checkout("idea")).toHaveProperty(["README.md"], "idea\n");
    expect(await repo.remoteState()).toMatchObject({ ahead: 0, behind: 0, branches: [] });
    await repo.markPublicOk("octocat/hop");
    expect(await repo.publicOk("octocat/hop")).toBe(true);
    await repo.setRemote(undefined);
    expect(await repo.remoteState()).toBeUndefined();
    expect(await repo.publicOk("octocat/hop")).toBe(false);
    expect((await repo.log()).length).toBe(1);
  });

  test("stays usable when GitHub is down or the repo is gone", async () => {
    const repo = await newRepo("octocat/gone");
    await repo.writeTree(project);
    await repo.commit("First");
    await expect(repo.push(gitHttp)).rejects.toThrow("Sprocket can't use octocat/gone");
    hub.down = true;
    await expect(repo.fetch(gitHttp)).rejects.toThrow("Couldn't reach GitHub");
    expect((await repo.log()).length).toBe(1);
  });
});
