import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface Call {
  method: string;
  url: string;
  headers: Headers;
}

const git = (args: string[], input?: Uint8Array) => {
  const result = spawnSync("git", args, {
    input,
    maxBuffer: 1 << 28,
    env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
  });
  if (result.status !== 0 && !args.includes("receive-pack"))
    throw new Error(`git ${args[0]}: ${String(result.stderr)}`);
  return new Uint8Array(result.stdout);
};

/** github.com and its API, answered by real git on bare repos in a temporary folder. */
export class FakeGitHub {
  readonly root = fs.mkdtempSync(path.join(os.tmpdir(), "sprocket-github-"));
  readonly calls: Call[] = [];
  readonly repos = new Map<string, { private: boolean }>();
  /** Access tokens that work now, and whose they are. */
  readonly tokens = new Map<string, string>();
  readonly refreshTokens = new Map<string, string>();
  readonly revoked: string[] = [];
  installed = true;
  canCreate = true;
  down = false;
  redirectTo?: string;
  expiresIn = 28_800;
  private issued = 0;

  close() {
    fs.rmSync(this.root, { recursive: true, force: true });
  }

  dir(fullName: string) {
    return path.join(this.root, `${fullName}.git`);
  }

  addRepo(fullName: string, isPrivate = true) {
    git(["init", "--bare", "-q", "-b", "main", this.dir(fullName)]);
    this.repos.set(fullName, { private: isPrivate });
  }

  /** Commits files on GitHub's side, as its website does. */
  commit(fullName: string, files: Record<string, string>, branch = "main") {
    const work = fs.mkdtempSync(path.join(this.root, "work-"));
    const at = ["-C", work, "-c", "user.name=Web", "-c", "user.email=web@example.com"];
    git(["init", "-q", "-b", branch, work]);
    git([...at, "remote", "add", "origin", this.dir(fullName)]);
    if (this.tip(fullName, branch)) {
      git([...at, "fetch", "-q", "origin"]);
      git([...at, "reset", "-q", "--hard", `origin/${branch}`]);
    }
    for (const [name, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(work, name)), { recursive: true });
      fs.writeFileSync(path.join(work, name), content);
    }
    git([...at, "add", "."]);
    git([...at, "commit", "-q", "-m", "From the web"]);
    git([...at, "push", "-q", "origin", branch]);
  }

  tip(fullName: string, branch = "main") {
    const result = spawnSync("git", [
      "-C",
      this.dir(fullName),
      "rev-parse",
      "-q",
      "--verify",
      `refs/heads/${branch}`,
    ]);
    return result.status === 0 ? String(result.stdout).trim() : undefined;
  }

  files(fullName: string, branch = "main") {
    return new TextDecoder()
      .decode(git(["-C", this.dir(fullName), "ls-tree", "-r", "--name-only", branch]))
      .trim()
      .split("\n");
  }

  issue(login: string) {
    const access = `ghu_access${++this.issued}`;
    const refresh = `ghr_refresh${this.issued}`;
    this.tokens.set(access, login);
    this.refreshTokens.set(refresh, login);
    return { access_token: access, refresh_token: refresh, expires_in: this.expiresIn };
  }

  readonly fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const method = init.method ?? "GET";
    const headers = new Headers(init.headers);
    this.calls.push({ method, url: url.href, headers });
    if (init.redirect !== "manual") throw new Error("It must not follow redirects.");
    if (this.down) throw new TypeError("fetch failed");
    if (this.redirectTo)
      return new Response(null, { status: 302, headers: { location: this.redirectTo } });
    const body = init.body
      ? new Uint8Array(await new Response(init.body as BodyInit).arrayBuffer())
      : undefined;
    const text = body && new TextDecoder().decode(body);
    if (url.origin === "https://api.github.com") return this.api(method, url, headers, text);
    if (url.origin !== "https://github.com") throw new Error(`Asked ${url.origin}.`);
    if (url.pathname === "/login/oauth/access_token") return this.token(new URLSearchParams(text));
    return this.git(url, headers, body);
  }) as typeof fetch;

  private token(fields: URLSearchParams) {
    if (fields.get("client_secret") !== "client-secret")
      return Response.json({ error: "incorrect_client_credentials" });
    if (fields.get("grant_type") === "refresh_token") {
      const login = this.refreshTokens.get(fields.get("refresh_token") ?? "");
      this.refreshTokens.delete(fields.get("refresh_token") ?? "");
      return Response.json(login ? this.issue(login) : { error: "bad_refresh_token" });
    }
    if (fields.get("code") !== "good-code" || !fields.get("code_verifier"))
      return Response.json({ error: "bad_verification_code" });
    return Response.json(this.issue("octocat"));
  }

  private api(method: string, url: URL, headers: Headers, text?: string) {
    const { pathname } = url;
    if (/^\/applications\/[^/]+\/grant$/.test(pathname) && method === "DELETE") {
      const { access_token } = JSON.parse(text!) as { access_token: string };
      this.revoked.push(access_token);
      return new Response(null, { status: this.tokens.delete(access_token) ? 204 : 422 });
    }
    const login = this.tokens.get(headers.get("authorization")?.replace("Bearer ", "") ?? "");
    if (!login) return Response.json({ message: "Bad credentials" }, { status: 401 });
    const raw = (name: string) => ({
      full_name: name,
      private: this.repos.get(name)!.private,
      default_branch: "main",
      permissions: { push: true },
      clone_token: "never-pass-this-on",
    });
    if (pathname === "/user") return Response.json({ login });
    if (pathname === "/user/installations")
      return Response.json({
        total_count: this.installed ? 1 : 0,
        installations: this.installed ? [{ id: 7 }] : [],
      });
    if (pathname === "/user/installations/7/repositories")
      return Response.json({ repositories: [...this.repos.keys()].map(raw) });
    const org = /^\/orgs\/([^/]+)\/repos$/.exec(pathname)?.[1];
    if ((org || pathname === "/user/repos") && method === "POST") {
      const owner = org ?? login;
      const { name, private: isPrivate } = JSON.parse(text!) as { name: string; private: boolean };
      if (!this.canCreate) return Response.json({}, { status: 403 });
      if (this.repos.has(`${owner}/${name}`)) return Response.json({}, { status: 422 });
      this.addRepo(`${owner}/${name}`, isPrivate);
      return Response.json(raw(`${owner}/${name}`), { status: 201 });
    }
    const name = pathname.replace("/repos/", "");
    return this.repos.has(name) ? Response.json(raw(name)) : Response.json({}, { status: 404 });
  }

  private git(url: URL, headers: Headers, body?: Uint8Array) {
    const [user, token] = atob(headers.get("authorization")?.replace("Basic ", "") ?? "").split(
      ":",
    );
    if (user !== "x-access-token" || !this.tokens.has(token ?? ""))
      return new Response("Bad credentials", { status: 401 });
    const [, name, call] = /^\/(.+?)\.git\/(.+)$/.exec(url.pathname)!;
    if (!this.repos.has(name!)) return new Response("Not Found", { status: 404 });
    const service = (url.searchParams.get("service") ?? call!).replace("git-", "");
    if (call === "info/refs") {
      const line = `# service=git-${service}\n`;
      const start = `${(line.length + 4).toString(16).padStart(4, "0")}${line}0000`;
      const refs = git([service, "--stateless-rpc", "--advertise-refs", this.dir(name!)]);
      return new Response(new Blob([start, refs as Uint8Array<ArrayBuffer>]), {
        headers: {
          "content-type": `application/x-git-${service}-advertisement`,
          "set-cookie": "github=1",
        },
      });
    }
    const out = git([service, "--stateless-rpc", this.dir(name!)], body);
    return new Response(out as Uint8Array<ArrayBuffer>, {
      headers: { "content-type": `application/x-git-${service}-result` },
    });
  }
}
