import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { projectStorage, readKept, setExportedNamespace } from "../src/editor/projects/storage.ts";
import { beforeRun } from "../src/extensions/variables.ts";
import type { Project } from "../src/project/model.ts";
import { store } from "../src/project/store.ts";
import { CloudSync } from "../src/player/cloudSync.ts";
import { canSignIn, SprocketSignIn } from "../src/player/signIn.ts";

const APP = "99999999-2222-4333-8444-555555555555";
const PROJECT = "11111111-2222-4333-8444-555555555555";
const KEY = "$cloud:Tasks.list";
const PAGE = "https://tasks.example/app/?theme=dark#top";

/** Like a browser's: its keys are its own properties. */
class BrowserStorage {
  [key: string]: unknown;
  getItem(key: string) {
    return Object.hasOwn(this, key) ? this[key] : null;
  }
  setItem(key: string, value: string) {
    this[key] = value;
  }
  removeItem(key: string) {
    delete this[key];
  }
}

/** Sprocket's servers, with each person's values by their refresh token. */
function sprocket() {
  const people: Record<string, { username: string; values: Record<string, string> }> = {
    ana: { username: "ana_1", values: {} },
    ben: { username: "ben_1", values: {} },
  };
  const live = new Map<string, string>();
  let made = 0;
  const state = { people, live, online: true, asked: [] as string[] };
  const issue = (who: string) => {
    const access = `sprocket_at_${++made}`;
    const refresh = `sprocket_rt_${made}`;
    live.set(access, who);
    live.set(refresh, who);
    return Response.json({ access_token: access, refresh_token: refresh, expires_in: 3600 });
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      if (!state.online) throw new TypeError("offline");
      expect(init.credentials).toBe("omit");
      state.asked.push(url);
      const form = init.body as URLSearchParams;
      if (url.endsWith("/oauth2/token")) {
        const code = form.get("code");
        if (code) return issue(code);
        const refresh = form.get("refresh_token")!;
        const who = live.get(refresh);
        live.delete(refresh);
        return who ? issue(who) : new Response("{}", { status: 400 });
      }
      if (url.endsWith("/oauth2/revoke")) {
        const who = live.get(form.get("token")!);
        for (const [token, owner] of live) if (owner === who) live.delete(token);
        return Response.json({});
      }
      const who = live.get(
        new Headers(init.headers).get("authorization")?.replace("Bearer ", "") ?? "",
      );
      if (!who) return new Response("{}", { status: 401 });
      if (url.endsWith("/apps/me"))
        return Response.json({ id: `id-${who}`, username: people[who]!.username });
      expect(url).toBe(`https://studio.example/api/x/sprocket.cloud-blocks/${PROJECT}`);
      const { values } = people[who]!;
      if (init.method !== "POST") return Response.json({ values });
      const changes = (JSON.parse(init.body as string) as { values: Record<string, string | null> })
        .values;
      for (const [key, value] of Object.entries(changes))
        if (value === null) delete values[key];
        else values[key] = value;
      return Response.json({ ok: true });
    }),
  );
  return state;
}

const replaceState = vi.fn();

function openPage(href = PAGE) {
  const url = new URL(href);
  const place = {
    href: url.href,
    protocol: url.protocol,
    origin: url.origin,
    pathname: url.pathname,
    search: url.search,
    assign: vi.fn(),
  };
  vi.stubGlobal("location", place);
  vi.stubGlobal("history", { state: null, replaceState });
  return place;
}

const options = { app: APP, site: "https://site.example" };

/** Presses Sign In and comes back from Sprocket as `who`. */
async function signInAs(who: string, sync: { signIn: SprocketSignIn; start(): Promise<void> }) {
  const page = openPage();
  await sync.signIn.signIn();
  const asked = new URL(page.assign.mock.calls[0]![0] as string);
  openPage(`https://tasks.example/app/?code=${who}&state=${asked.searchParams.get("state")}`);
  await sync.start();
  return asked;
}

let server: ReturnType<typeof sprocket>;
beforeEach(() => {
  vi.stubGlobal("localStorage", new BrowserStorage());
  vi.stubGlobal("sessionStorage", new BrowserStorage());
  server = sprocket();
  openPage();
  setExportedNamespace("w1");
});
afterEach(() => void vi.unstubAllGlobals());

describe("signing in from a page", () => {
  test("asks with PKCE and the page's own address, then puts the address back", async () => {
    const signIn = new SprocketSignIn(options);
    const asked = await signInAs("ana", { signIn, start: () => signIn.finish() });
    expect(asked.origin + asked.pathname).toBe("https://site.example/api/auth/oauth2/authorize");
    expect(Object.fromEntries(asked.searchParams)).toMatchObject({
      client_id: APP,
      response_type: "code",
      redirect_uri: "https://tasks.example/app/",
      scope: "profile cloud offline_access",
      code_challenge_method: "S256",
    });
    expect(replaceState).toHaveBeenCalledWith(null, "", PAGE);
    expect(signIn.user).toEqual({ id: "id-ana", username: "ana_1" });
  });

  test("ignores a code it didn't ask for", async () => {
    const signIn = new SprocketSignIn(options);
    await signIn.signIn();
    openPage("https://tasks.example/app/?code=ben&state=made-up");
    await signIn.finish();
    expect(signIn.user).toBeNull();
    expect(server.asked).toEqual([]);
  });

  test("gets a new token when the old one runs out, and signs out when Sprocket says no", async () => {
    const signIn = new SprocketSignIn(options);
    await signInAs("ana", { signIn, start: () => signIn.finish() });
    const url = `https://studio.example/api/x/sprocket.cloud-blocks/${PROJECT}`;
    for (const token of server.live.keys())
      if (token.startsWith("sprocket_at_")) server.live.delete(token);
    const both = await Promise.all([signIn.fetch(url), signIn.fetch(url)]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    server.live.clear();
    expect((await signIn.fetch(url)).status).toBe(401);
    expect(signIn.user).toBeNull();
  });

  test("stays signed in while offline", async () => {
    const signIn = new SprocketSignIn(options);
    await signInAs("ana", { signIn, start: () => signIn.finish() });
    server.online = false;
    await expect(signIn.fetch("https://studio.example/")).rejects.toThrow("connection");
    await expect(signIn.signOut()).rejects.toThrow("connection");
    expect(signIn.user).not.toBeNull();
  });

  test("isn't for a file on disk or a frame", () => {
    vi.stubGlobal("window", { top: null });
    expect(canSignIn()).toBe(false);
    const top = {} as { top?: unknown };
    top.top = top;
    vi.stubGlobal("window", top);
    expect(canSignIn()).toBe(true);
    openPage("file:///Users/ana/tasks.html");
    expect(canSignIn()).toBe(false);
  });
});

describe("Cloud variables in an exported page", () => {
  const app = {
    id: APP,
    project: PROJECT,
    site: "https://site.example",
    studio: "https://studio.example",
  };
  const usesCloud = {
    ...store.state.project,
    files: [
      {
        id: "s1",
        name: "Tasks",
        program: { globals: [{ saved: true, storage: "cloud" }], main: [], functions: [] },
      },
    ],
  } as unknown as Project;
  const run = () => beforeRun(usesCloud);
  const save = async (value: unknown) => {
    projectStorage().set(KEY, value as never);
    await vi.waitFor(() =>
      expect(localStorage.getItem(`sprocket:app:${APP}:pending:${PROJECT}`)).toContain(KEY),
    );
  };
  const mine = () => readKept("cloud")[KEY];

  test("go up and come down once signed in", async () => {
    server.people.ana!.values[KEY] = "[1]";
    const sync = new CloudSync(app);
    await signInAs("ana", sync);
    await run();
    expect(mine()).toBe("[1]");
    await save([1, 2]);
    await run();
    expect(server.people.ana!.values[KEY]).toBe("[1,2]");
  });

  test("stay on the device signed out, and go to the account that signs in", async () => {
    const sync = new CloudSync(app);
    await save(["mine"]);
    await run();
    expect(mine()).toBe('["mine"]');
    await signInAs("ana", sync);
    await run();
    expect(server.people.ana!.values[KEY]).toBe('["mine"]');
  });

  test("keep the account's own when both have one", async () => {
    server.people.ana!.values[KEY] = "[1]";
    const sync = new CloudSync(app);
    await save(["device"]);
    await signInAs("ana", sync);
    await run();
    expect(server.people.ana!.values[KEY]).toBe("[1]");
    expect(mine()).toBe("[1]");
  });

  test("never reach the next person to sign in here", async () => {
    const sync = new CloudSync(app);
    await signInAs("ana", sync);
    await save(["ana's"]);
    server.live.clear();
    await run();
    await signInAs("ben", sync);
    expect(mine()).toBeUndefined();
    await run();
    expect(server.people.ben!.values).toEqual({});
  });

  test("are sent, then leave the device, at Sign Out", async () => {
    const sync = new CloudSync(app);
    await signInAs("ana", sync);
    await save([3]);
    server.online = false;
    const stop = vi.fn();
    await expect(sync.signOut(stop)).rejects.toThrow();
    expect(stop).not.toHaveBeenCalled();
    expect(mine()).toBe("[3]");
    server.online = true;
    await sync.signOut(stop);
    expect(stop).toHaveBeenCalled();
    expect(server.people.ana!.values[KEY]).toBe("[3]");
    expect(mine()).toBeUndefined();
    expect(sync.signIn.user).toBeNull();
    expect(server.live.size).toBe(0);
  });
});
