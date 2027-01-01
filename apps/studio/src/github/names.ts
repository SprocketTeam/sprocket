/** `owner/name`, as GitHub writes it, or undefined for anything that isn't one. */
export function parseRepo(fullName: string): { owner: string; name: string } | undefined {
  const match = /^([A-Za-z0-9][A-Za-z0-9_-]{0,38})\/([A-Za-z0-9._-]{1,100})$/.exec(fullName);
  if (!match || /^\.+$/.test(match[2]!) || match[2]!.toLowerCase().endsWith(".git"))
    return undefined;
  return { owner: match[1]!, name: match[2]! };
}

/** The repo a person means by `name` or `owner/name`; a bare name is their own. */
export function repoFrom(text: string, login: string): string | undefined {
  // GitHub turns spaces into hyphens too.
  const typed = text.trim().replace(/\s+/g, "-");
  const fullName = typed.includes("/") ? typed : `${login}/${typed}`;
  return parseRepo(fullName) && fullName;
}

export const GITHUB = "https://github.com";
export const repoUrl = (fullName: string) => `${GITHUB}/${fullName}.git`;

export interface GitHubStatus {
  /** False when this studio has no GitHub App set up; nothing about GitHub shows then. */
  available: boolean;
  signedIn: boolean;
  /** The connected GitHub account's name. */
  login: string | null;
  /** Where someone chooses the repos Sprocket can use. */
  installUrl?: string;
}

export interface GitHubRepo {
  fullName: string;
  private: boolean;
  canPush: boolean;
  defaultBranch: string;
}

export interface RepoList {
  repos: GitHubRepo[];
  /** There are more than Sprocket lists. */
  more: boolean;
  /** The GitHub App is installed somewhere, so it can reach at least one account. */
  installed: boolean;
}

/** What a failed request needs from the person: connecting again, or choosing the repo on GitHub. */
export type GitHubProblem = "connect" | "access";
