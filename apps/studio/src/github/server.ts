import {
  GITHUB,
  parseRepo,
  repoUrl,
  type GitHubProblem,
  type GitHubRepo,
  type GitHubStatus,
  type RepoList,
} from "./names.ts";
import { open, seal } from "./seal.ts";

// Server only: `/api/github/*`, a signed-in person's GitHub connection (ADR 0064). It holds the
// token and talks to GitHub for them, only on the paths below. `serve.ts` gives it the database.

export interface GitHubConfig {
  clientId: string;
  clientSecret: string;
  /** The app's name in `github.com/apps/<slug>`. */
  slug: string;
  key: Uint8Array<ArrayBuffer>;
}

export interface Connection {
  login: string;
  /** Sealed. */
  accessToken: string;
  /** Sealed; null when the app's tokens don't expire. */
  refreshToken: string | null;
  accessExpiresAt: number | null;
}

export interface GitHubDeps {
  config: GitHubConfig | undefined;
  /** The signed-in account's id, null when signed out. Throws when the account server can't be reached. */
  userOf(request: Request): Promise<string | null>;
  signInUrl(next: string): string;
  connections: {
    get(userId: string): Promise<Connection | undefined>;
    set(userId: string, connection: Connection): Promise<void>;
    delete(userId: string): Promise<void>;
  };
  /** Counts one request; true once `key` is past `limit` this hour. */
  overLimit(key: string, limit: number): Promise<boolean>;
  fetch: typeof fetch;
}

export const GITHUB_LIMITS = {
  requestsPerHour: 600,
  connectsPerHour: 20,
  createsPerHour: 20,
  pushBytes: 50 * 1024 * 1024,
  pullBytes: 100 * 1024 * 1024,
  /** What a fetch asks for: a list of commits, never files. */
  wantBytes: 1024 * 1024,
  bodyBytes: 4096,
};

const API = "https://api.github.com";
const REST_TIMEOUT_MS = 15_000;
const PAGE = 100;
const MAX_PAGES = 3;
const MAX_INSTALLATIONS = 10;
const REFRESH_EARLY_MS = 5 * 60 * 1000;
const STATE_SECONDS = 10 * 60;

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });
const fail = (error: string, status: number, problem?: GitHubProblem) =>
  reply({ error, ...(problem && { problem }) }, status);

/** An answer that ends the request early. */
class Stop extends Error {
  constructor(readonly response: Response) {
    super("stopped");
  }
}
const stop = (error: string, status: number, problem?: GitHubProblem) =>
  new Stop(fail(error, status, problem));

const reconnect = () =>
  stop("Your GitHub connection expired. Connect GitHub again.", 409, "connect");
const noAccess = (repo: string) =>
  stop(
    `Sprocket can't use ${repo}. Check that it exists, and choose it for Sprocket on GitHub.`,
    409,
    "access",
  );
const unreachable = () => stop("Couldn't reach GitHub. Try again in a while.", 502);

function page(title: string, detail: string, status = 200, headers: Record<string, string> = {}) {
  const safe = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${safe(title)}</title><style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;display:grid;place-content:center;min-height:100vh;margin:0;padding:1rem;box-sizing:border-box;text-align:center}h1{font-size:1.25rem;margin:0}p{margin:.25rem 0 0;opacity:.7}</style><h1>${safe(title)}</h1><p>${safe(detail)}</p></html>`,
    {
      status,
      headers: {
        ...NO_STORE,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        "Referrer-Policy": "no-referrer",
        ...headers,
      },
    },
  );
}

const DONE = () =>
  page("GitHub connection complete!", "You can close this tab and go back to Sprocket now.");

const redirect = (location: string, headers: Record<string, string> = {}) =>
  new Response(null, {
    status: 302,
    headers: { ...NO_STORE, "Referrer-Policy": "no-referrer", location, ...headers },
  });

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

// The cookie ties GitHub's answer to the browser and account that asked, so nobody can finish it for someone else.
const cookieName = (url: URL) =>
  url.protocol === "https:" ? "__Host-sprocket-github" : "sprocket-github";
const cookie = (url: URL, value: string, seconds: number) =>
  `${cookieName(url)}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${url.protocol === "https:" ? "; Secure" : ""}`;
const readCookie = (request: Request, name: string) =>
  request.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

class TooBig extends Error {}

/** Passes a body through, failing once it's past `max` bytes. */
function capped(body: ReadableStream<Uint8Array>, max: number, onOver?: () => void) {
  let size = 0;
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > max) {
          onOver?.();
          throw new TooBig();
        }
        controller.enqueue(chunk);
      },
    }),
  );
}

interface TokenAnswer {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  error?: string;
}

interface RawRepo {
  full_name: string;
  private: boolean;
  default_branch?: string;
  archived?: boolean;
  permissions?: { push?: boolean };
}

const repoOf = (raw: RawRepo): GitHubRepo => ({
  fullName: raw.full_name,
  private: raw.private,
  canPush: !!raw.permissions?.push && !raw.archived,
  defaultBranch: raw.default_branch ?? "main",
});

export function createGitHub(deps: GitHubDeps) {
  const { connections } = deps;

  async function askToken(config: GitHubConfig, fields: Record<string, string>) {
    const response = await deps
      .fetch(`${GITHUB}/login/oauth/access_token`, {
        method: "POST",
        redirect: "manual",
        headers: {
          accept: "application/json",
          "content-type": "application/x-www-form-urlencoded",
          "user-agent": "Sprocket",
        },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          ...fields,
        }).toString(),
        signal: AbortSignal.timeout(REST_TIMEOUT_MS),
      })
      .catch(() => undefined);
    if (!response || response.status >= 500 || response.status === 429) throw unreachable();
    return (await response.json().catch(() => ({ error: "unreadable" }))) as TokenAnswer;
  }

  async function save(config: GitHubConfig, userId: string, login: string, answer: TokenAnswer) {
    await connections.set(userId, {
      login,
      accessToken: await seal(config.key, userId, answer.access_token!),
      refreshToken: answer.refresh_token
        ? await seal(config.key, userId, answer.refresh_token)
        : null,
      accessExpiresAt: answer.expires_in ? Date.now() + answer.expires_in * 1000 : null,
    });
  }

  /** Ends Sprocket's access on GitHub's side, for every token this person gave it. */
  async function revoke(config: GitHubConfig, token: string): Promise<boolean> {
    const response = await deps
      .fetch(`${API}/applications/${config.clientId}/grant`, {
        method: "DELETE",
        redirect: "manual",
        headers: {
          ...REST_HEADERS,
          authorization: `Basic ${btoa(`${config.clientId}:${config.clientSecret}`)}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ access_token: token }),
        signal: AbortSignal.timeout(REST_TIMEOUT_MS),
      })
      .catch(() => undefined);
    return response?.status === 204;
  }

  // GitHub takes a refresh token once. When two requests race, the loser finds the winner's token saved.
  async function refresh(config: GitHubConfig, userId: string, used: Connection): Promise<string> {
    const refreshToken = used.refreshToken && (await open(config.key, userId, used.refreshToken));
    const answer: TokenAnswer = refreshToken
      ? await askToken(config, { grant_type: "refresh_token", refresh_token: refreshToken })
      : {};
    if (answer.access_token) {
      await save(config, userId, used.login, answer);
      return answer.access_token;
    }
    if (refreshToken && answer.error !== "bad_refresh_token") throw unreachable();
    for (const wait of [0, 500, 1500]) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      const now = await connections.get(userId);
      if (!now) break;
      if (now.accessToken === used.accessToken) {
        if (refreshToken) continue;
        break;
      }
      const token = await open(config.key, userId, now.accessToken);
      if (token) return token;
    }
    await connections.delete(userId);
    throw reconnect();
  }

  /** Sends a request as this person. `once` is for bodies that can't be sent again. */
  async function asUser(
    config: GitHubConfig,
    userId: string,
    send: (token: string) => Promise<Response>,
    once = false,
  ): Promise<Response> {
    const connection = await connections.get(userId);
    if (!connection) throw stop("Connect GitHub first.", 409, "connect");
    const stale =
      connection.accessExpiresAt !== null &&
      connection.accessExpiresAt - REFRESH_EARLY_MS < Date.now();
    const token =
      (!stale && (await open(config.key, userId, connection.accessToken))) ||
      (await refresh(config, userId, connection));
    const response = await send(token);
    if (response.status !== 401) return response;
    if (once) throw stop("GitHub didn't accept the sign-in. Try again.", 502);
    const latest = await connections.get(userId);
    if (!latest) throw reconnect();
    const again = await send(await refresh(config, userId, latest));
    if (again.status !== 401) return again;
    await connections.delete(userId);
    throw reconnect();
  }

  const REST_HEADERS = {
    accept: "application/vnd.github+json",
    "user-agent": "Sprocket",
    "x-github-api-version": "2022-11-28",
  };

  async function rest(config: GitHubConfig, userId: string, path: string, body?: unknown) {
    const response = await asUser(config, userId, (token) =>
      deps
        .fetch(`${API}${path}`, {
          method: body === undefined ? "GET" : "POST",
          redirect: "manual",
          headers: {
            ...REST_HEADERS,
            authorization: `Bearer ${token}`,
            ...(body !== undefined && { "content-type": "application/json" }),
          },
          ...(body !== undefined && { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(REST_TIMEOUT_MS),
        })
        .catch(() => {
          throw unreachable();
        }),
    );
    if (response.status >= 500) throw unreachable();
    if (response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0")
      if (!response.ok) throw stop("GitHub is getting too many requests. Try again later.", 429);
    return response;
  }

  async function connect(config: GitHubConfig, request: Request) {
    const url = new URL(request.url);
    const userId = await deps.userOf(request);
    if (!userId) return redirect(deps.signInUrl(url.href));
    // The desktop app opens this in a browser, which can be signed in to a different account.
    const wanted = url.searchParams.get("account");
    if (wanted && wanted !== userId)
      return page(
        "This browser uses another Sprocket account",
        "Sign in here with the account you use in Sprocket, then connect GitHub again.",
        409,
      );
    if (await deps.overLimit(`github-connect:${userId}`, GITHUB_LIMITS.connectsPerHour))
      return page("Too many tries", "Try again in a while.", 429);
    const state = random();
    const verifier = random();
    const challenge = base64url(
      new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))),
    );
    const to = new URL(`${GITHUB}/login/oauth/authorize`);
    to.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: `${url.origin}/api/github/callback`,
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      // Asks which GitHub account every time, for shared computers.
      prompt: "select_account",
    }).toString();
    return redirect(to.href, {
      "set-cookie": cookie(
        url,
        `${state}.${verifier}.${encodeURIComponent(userId)}`,
        STATE_SECONDS,
      ),
    });
  }

  async function callback(config: GitHubConfig, request: Request) {
    const url = new URL(request.url);
    const forget = { "set-cookie": cookie(url, "", 0) };
    const [state, verifier, owner] = (readCookie(request, cookieName(url)) ?? "").split(".");
    const userId = await deps.userOf(request);
    if (
      !state ||
      !verifier ||
      !userId ||
      url.searchParams.get("state") !== state ||
      owner !== encodeURIComponent(userId)
    )
      return page("Couldn't connect GitHub", "Go back to Sprocket and try again.", 400, forget);
    const code = url.searchParams.get("code");
    if (!code) return page("GitHub wasn't connected", "Close this tab to go back.", 200, forget);
    const answer = await askToken(config, {
      code,
      code_verifier: verifier,
      redirect_uri: `${url.origin}/api/github/callback`,
    });
    if (!answer.access_token)
      return page("Couldn't connect GitHub", "Go back to Sprocket and try again.", 400, forget);
    const token = answer.access_token;
    const read = (path: string) =>
      deps
        .fetch(`${API}${path}`, {
          redirect: "manual",
          headers: { ...REST_HEADERS, authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(REST_TIMEOUT_MS),
        })
        .then((r) => (r.ok ? (r.json() as Promise<Record<string, unknown>>) : undefined))
        .catch(() => undefined);
    const who = await read("/user");
    if (typeof who?.login !== "string") throw unreachable();
    const before = await connections.get(userId);
    if (before && before.login !== who.login) {
      const old = await open(config.key, userId, before.accessToken);
      if (old) await revoke(config, old);
    }
    await save(config, userId, who.login, answer);
    const installed = await read("/user/installations?per_page=1");
    if (installed?.total_count === 0) return redirect(installUrl(config), forget);
    const done = DONE();
    done.headers.set("set-cookie", forget["set-cookie"]);
    return done;
  }

  const installUrl = (config: GitHubConfig) =>
    `${GITHUB}/apps/${encodeURIComponent(config.slug)}/installations/new`;

  async function listRepos(config: GitHubConfig, userId: string): Promise<RepoList> {
    const found = await rest(config, userId, `/user/installations?per_page=${MAX_INSTALLATIONS}`);
    if (!found.ok) throw unreachable();
    const { installations, total_count } = (await found.json()) as {
      installations: { id: number; suspended_at?: string | null }[];
      total_count: number;
    };
    let more = total_count > installations.length;
    const repos: GitHubRepo[] = [];
    for (const { id, suspended_at } of installations) {
      if (suspended_at) continue;
      for (let at = 1; at <= MAX_PAGES; at++) {
        const response = await rest(
          config,
          userId,
          `/user/installations/${Number(id)}/repositories?per_page=${PAGE}&page=${at}`,
        );
        if (!response.ok) break;
        const body = (await response.json()) as { repositories: RawRepo[] };
        repos.push(...body.repositories.map(repoOf));
        if (body.repositories.length < PAGE) break;
        if (at === MAX_PAGES) more = true;
      }
    }
    return { repos, more, installed: installations.length > 0 };
  }

  async function createRepo(config: GitHubConfig, userId: string, request: Request) {
    const text = await request.text();
    if (text.length > GITHUB_LIMITS.bodyBytes) throw stop("That's too long.", 413);
    let body: { owner?: unknown; name?: unknown; private?: unknown } | null;
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = null;
    }
    const name = typeof body?.name === "string" ? body.name : "";
    const connection = await connections.get(userId);
    if (!connection) throw stop("Connect GitHub first.", 409, "connect");
    const owner = typeof body?.owner === "string" ? body.owner : connection.login;
    if (!parseRepo(`${owner}/${name}`))
      throw stop("Repo names can only have letters, numbers, hyphens, underscores, and dots.", 400);
    if (await deps.overLimit(`github-create:${userId}`, GITHUB_LIMITS.createsPerHour))
      throw stop("Too many new repos. Try again in a while.", 429);
    const own = owner.toLowerCase() === connection.login.toLowerCase();
    const response = await rest(config, userId, own ? "/user/repos" : `/orgs/${owner}/repos`, {
      name,
      // Only a plain `false` makes a public repo.
      private: body?.private !== false,
      auto_init: false,
    });
    if (response.status === 422)
      throw stop(
        `${owner}/${name} already exists. If it isn't in the list, choose it for Sprocket on GitHub.`,
        409,
      );
    if (!response.ok)
      throw stop(
        `GitHub didn't let Sprocket create a repo in ${owner}. Add Sprocket to that account on GitHub first.`,
        409,
        "access",
      );
    return repoOf((await response.json()) as RawRepo);
  }

  async function readRepo(config: GitHubConfig, userId: string, fullName: string) {
    const response = await rest(config, userId, `/repos/${fullName}`);
    // A renamed repo answers with a redirect, which isn't followed.
    if (!response.ok) throw noAccess(fullName);
    return repoOf((await response.json()) as RawRepo);
  }

  /** Git's own protocol, passed on to github.com. */
  async function proxyGit(
    config: GitHubConfig,
    userId: string,
    request: Request,
    repo: string,
    call: string,
  ) {
    const discover = call === "info/refs";
    if (request.method !== (discover ? "GET" : "POST")) throw stop("Nothing here.", 405);
    const service = discover ? new URL(request.url).searchParams.get("service") : call;
    if (service !== "git-upload-pack" && service !== "git-receive-pack")
      throw stop("Nothing here.", 404);
    const push = service === "git-receive-pack";
    const max = push ? GITHUB_LIMITS.pushBytes : GITHUB_LIMITS.wantBytes;
    const tooBig = () => stop("This project is too big to push from Sprocket.", 413);
    if (Number(request.headers.get("content-length") ?? 0) > max) throw tooBig();
    let over = false;
    const response = await asUser(
      config,
      userId,
      (token) =>
        deps
          .fetch(
            discover
              ? `${repoUrl(repo)}/info/refs?service=${service}`
              : `${repoUrl(repo)}/${service}`,
            {
              method: request.method,
              redirect: "manual",
              headers: {
                "user-agent": "git/sprocket",
                authorization: `Basic ${btoa(`x-access-token:${token}`)}`,
                ...(!discover && {
                  accept: `application/x-${service}-result`,
                  "content-type": `application/x-${service}-request`,
                }),
              },
              ...(!discover &&
                request.body && {
                  body: capped(request.body, max, () => (over = true)),
                  duplex: "half",
                }),
            } as RequestInit,
          )
          .catch(() => {
            throw over ? tooBig() : unreachable();
          }),
      !discover,
    );
    if (response.status >= 500) throw unreachable();
    if (response.status === 429)
      throw stop("GitHub is getting too many requests. Try again later.", 429);
    if (response.status !== 200) throw noAccess(repo);
    const type = `application/x-${service}-${discover ? "advertisement" : "result"}`;
    if (response.headers.get("content-type") !== type) throw unreachable();
    if (Number(response.headers.get("content-length") ?? 0) > GITHUB_LIMITS.pullBytes)
      throw stop("That repo is too big to open in Sprocket.", 413);
    return new Response(response.body && capped(response.body, GITHUB_LIMITS.pullBytes), {
      headers: { ...NO_STORE, "Content-Type": type },
    });
  }

  /** Forgets someone's connection, on GitHub too when it can. True once GitHub agreed. */
  async function forget(userId: string): Promise<boolean> {
    const { config } = deps;
    const connection = await connections.get(userId);
    if (!connection) return true;
    let revoked = false;
    if (config) {
      const expired = (connection.accessExpiresAt ?? Infinity) < Date.now();
      const token = expired
        ? await refresh(config, userId, connection).catch(() => undefined)
        : await open(config.key, userId, connection.accessToken);
      revoked = !!token && (await revoke(config, token));
    }
    await connections.delete(userId);
    return revoked;
  }

  async function route(request: Request, path: string): Promise<Response> {
    const { config } = deps;
    if (path === "status" && request.method === "GET") {
      const none: GitHubStatus = { available: !!config, signedIn: false, login: null };
      if (!config) return reply(none);
      const userId = await deps.userOf(request);
      if (!userId) return reply(none);
      const connection = await connections.get(userId);
      const status: GitHubStatus = {
        available: true,
        signedIn: true,
        login: connection?.login ?? null,
        installUrl: installUrl(config),
      };
      return reply(status);
    }
    if (!config) throw stop("GitHub isn't set up here.", 404);
    if (request.method === "GET") {
      if (path === "connect") return connect(config, request);
      if (path === "callback") return callback(config, request);
      if (path === "installed") return DONE();
    }

    const origin = request.headers.get("origin");
    if (request.method !== "GET" && origin && origin !== new URL(request.url).origin) {
      // The desktop app sends a bearer token, never cookies, so its origin is fine (server.ts).
      if (!request.headers.get("authorization")) throw stop("Not allowed from another site.", 403);
    }
    const userId = await deps.userOf(request);
    if (!userId) throw stop("Sign in to use GitHub.", 401);
    if (await deps.overLimit(`github:${userId}`, GITHUB_LIMITS.requestsPerHour))
      throw stop("Too many requests. Try again in a while.", 429);

    if (path === "connection" && request.method === "DELETE")
      return reply({ revoked: await forget(userId) });
    if (path === "repos" && request.method === "GET") return reply(await listRepos(config, userId));
    if (path === "repos" && request.method === "POST")
      return reply(await createRepo(config, userId, request));
    const match =
      /^(repos|git)\/([^/]+\/[^/]+?)(?:\.git\/(info\/refs|git-upload-pack|git-receive-pack))?$/.exec(
        path,
      );
    const [, kind, repo, call] = match ?? [];
    if (repo && parseRepo(repo)) {
      if (kind === "repos" && !call && request.method === "GET")
        return reply(await readRepo(config, userId, repo));
      if (kind === "git" && call) return proxyGit(config, userId, request, repo, call);
    }
    throw stop("Nothing here.", 404);
  }

  return {
    forget,
    async serve(request: Request, path: string): Promise<Response> {
      try {
        return await route(request, path);
      } catch (error) {
        if (error instanceof Stop) {
          const { response } = error;
          // Connecting happens in a browser tab, which should show words, not JSON.
          if (path !== "connect" && path !== "callback") return response;
          const { error: text } = (await response.json()) as { error: string };
          return page("Couldn't connect GitHub", text, response.status);
        }
        throw error;
      }
    },
  };
}
