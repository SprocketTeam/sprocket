import type { HttpClient } from "isomorphic-git";
import { accountServer, authHeaders } from "../account/desktopAccount.ts";
import { errorText, getAccount, openSignIn } from "../account/client.ts";
import { isDesktop } from "../desktop/platform.ts";
import { createRequest } from "../extensions/requests.ts";
import { GitError } from "../project/git/repo.ts";
import {
  GITHUB,
  parseRepo,
  type GitHubProblem,
  type GitHubRepo,
  type GitHubStatus,
  type RepoList,
} from "./names.ts";

// GitHub, through the studio's server, which holds the token (ADR 0064).

/** Undefined until the server says; `available` is false where GitHub isn't set up. */
export const githubStatus = createRequest<GitHubStatus | undefined>(undefined);

export class GitHubError extends GitError {
  constructor(
    message: string,
    readonly problem?: GitHubProblem,
  ) {
    super(message);
  }
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`${accountServer()}/api/github/${path}`, {
    ...init,
    credentials: "same-origin",
    headers: { ...(init.headers as Record<string, string>), ...(await authHeaders()) },
  }).catch(() => {
    throw new GitHubError(
      navigator.onLine === false ? "You're offline." : "Couldn't reach Sprocket. Try again.",
    );
  });
  if (response.ok) return response;
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    problem?: GitHubProblem;
  };
  const status = githubStatus.get();
  if (body.problem === "connect" && status) githubStatus.set({ ...status, login: null });
  throw new GitHubError(body.error ?? "GitHub isn't available right now.", body.problem);
}

export async function refreshGitHub() {
  try {
    githubStatus.set((await (await call("status")).json()) as GitHubStatus);
  } catch {
    // Offline or signed out of the studio: what it last knew stays.
  }
}

export async function openPage(url: string) {
  if (!isDesktop()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await openUrl(url).catch((error: unknown) => {
    throw new GitHubError(`Couldn't open the browser: ${errorText(error, "unknown error")}`);
  });
}

/** Opens GitHub in a tab. The view asks again how it went when the studio has focus. */
export async function connectGitHub() {
  if (!githubStatus.get()?.signedIn) return openSignIn();
  const account = getAccount()?.user?.id;
  await openPage(
    `${accountServer()}/api/github/connect${account ? `?account=${encodeURIComponent(account)}` : ""}`,
  );
}

/** False when GitHub couldn't be told, so the person can remove Sprocket there. */
export async function disconnectGitHub(): Promise<boolean> {
  const response = await call("connection", { method: "DELETE" });
  const { revoked } = (await response.json()) as { revoked: boolean };
  const status = githubStatus.get();
  if (status) githubStatus.set({ ...status, login: null });
  return revoked;
}

export const listRepos = async () => (await (await call("repos")).json()) as RepoList;

export const repoInfo = async (fullName: string) =>
  (await (await call(`repos/${fullName}`)).json()) as GitHubRepo;

export const createRepo = async (owner: string, name: string, isPrivate: boolean) =>
  (await (
    await call("repos", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ owner, name, private: isPrivate }),
    })
  ).json()) as GitHubRepo;

async function* chunks(stream: ReadableStream<Uint8Array> | null) {
  const reader = stream?.getReader();
  for (let next = await reader?.read(); next && !next.done; next = await reader?.read())
    yield next.value;
}

/** isomorphic-git's way to github.com. Any other address fails. */
export const gitHttp: HttpClient = {
  async request({ url, method = "GET", headers = {}, body }) {
    const [, repo, path] =
      /^https:\/\/github\.com\/(.+?)\.git\/(info\/refs\?service=git-(?:upload|receive)-pack|git-(?:upload|receive)-pack)$/.exec(
        url,
      ) ?? [];
    if (!repo || !path || !parseRepo(repo)) throw new GitError(`Sprocket only uses ${GITHUB}.`);
    const parts: BlobPart[] = [];
    if (body) for await (const part of body) parts.push(part as Uint8Array<ArrayBuffer>);
    const type = headers["content-type"];
    const response = await call(`git/${repo}.git/${path}`, {
      method,
      ...(type && { headers: { "content-type": type } }),
      ...(body && { body: new Blob(parts) }),
    });
    return {
      url,
      method,
      statusCode: response.status,
      statusMessage: response.statusText,
      headers: Object.fromEntries(response.headers),
      body: chunks(response.body),
    };
  },
};
