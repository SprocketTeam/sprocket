import { siteUrl, type Feature, type OutsideLinks, type PlanId } from "@sprocket/course";
import { useEffect, useSyncExternalStore } from "react";
import { leaveOnPurpose } from "../editor/projects/onPurpose.ts";
import { isDesktop } from "../desktop/platform.ts";
import { accountServer, authHeaders, saveDesktopToken } from "./desktopAccount.ts";
import { challengeOf, newVerifier } from "./pkce.ts";

// Accounts live on the site (ADR 0034). The studio reads who's signed in through its own
// `/api/account`, which asks the site, and sends people to the site to sign in, out or manage things.

export interface AccountUser {
  id: string;
  /** Empty on a teen's account; `accountName` says what to show. */
  name: string;
  /** Missing from an older site. */
  username?: string | null;
  email: string;
  image: string | null;
  /** When the account was made, in milliseconds; missing from an older site. */
  createdAt?: number;
}

export type SharingBlocked = "account" | "email" | "ban";

export interface AccountInfo {
  user: AccountUser | null;
  plan: PlanId | null;
  features: Feature[];
  /** Whether organization pages and sign-in with an organization show (ADR 0049). */
  organizations: boolean;
  /** Whether they may share projects by link (ADR 0066). Missing from an older site. */
  sharing?: boolean;
  /** Why not: their email isn't verified, they broke the rules (ADR 0081), or the account's kind never can. */
  sharingBlocked?: SharingBlocked | null;
  /** When a week without sharing ends, in milliseconds. */
  sharingUntil?: number | null;
  /** Under 13 (ADR 0079): nothing of theirs goes to other people. Missing from an older site. */
  child?: boolean;
  /** What links that other people wrote do (ADR 0117), also when nobody is signed in. Missing from an older site. */
  outsideLinks?: OutsideLinks;
  /** Whether other people can see their profile (ADR 0077). Missing from an older site. */
  profile?: boolean;
  /** Whether their profile lists what they share. Missing from an older site. */
  profileProjects?: boolean;
  /** Whether Sign in with Sprocket is on (ADR 0065). */
  apps?: boolean;
  /** The organization whose teams have work that they may take a copy of (ADR 0109). Missing from an older site. */
  copiesFrom?: string | null;
  /** Whether they handle reports of shared projects. */
  /** May answer reports. */
  staff?: boolean;
  previewsCourses?: boolean;
}

/** The site, where accounts are. */
export function accountSite(): string {
  return siteUrl();
}

export async function accountInfo(): Promise<AccountInfo> {
  const response = await fetch(`${accountServer()}/api/account`, {
    credentials: "same-origin",
    headers: await authHeaders(),
  });
  if (!response.ok) throw new Error("Couldn't reach the account server.");
  return (await response.json()) as AccountInfo;
}

let current: AccountInfo | null | undefined;
let pending: Promise<void> | undefined;
const accountListeners = new Set<() => void>();

/** Asks again who's signed in, for the account menu and anything else showing it. */
export function refreshAccount(): Promise<void> {
  pending ??= accountInfo()
    .then(
      (info) => void (current = info),
      () => void (current ??= null),
    )
    .finally(() => {
      pending = undefined;
      for (const listener of accountListeners) listener();
    });
  return pending;
}

export const getAccount = () => current;

export function onAccountChange(listener: () => void) {
  accountListeners.add(listener);
  return () => void accountListeners.delete(listener);
}

/** The signed-in account, `null` when signed out or unreachable, `undefined` while asking. */
export function useAccount(): AccountInfo | null | undefined {
  const info = useSyncExternalStore(
    onAccountChange,
    () => current,
    () => undefined,
  );
  useEffect(() => {
    if (current === undefined) void refreshAccount();
  }, []);
  return info;
}

const here = () => (typeof location === "undefined" ? "/" : location.href);

export type SignInMode = "signIn" | "signUp";
/** The sign-in page says it: "Sign in to save your project". */
export type SignInReason = "save" | "share";

const pathOf = (mode: SignInMode) => (mode === "signUp" ? "/signup" : "/signin");
const why = (reason?: SignInReason) => (reason ? `&for=${reason}` : "");

/** Sign In on the site, coming back here after. The desktop app signs in with its browser instead. */
export function openSignIn(mode: SignInMode = "signIn", reason?: SignInReason) {
  if (isDesktop()) {
    void import("./signIn.ts").then(({ signInFromDesktop }) => signInFromDesktop(mode, reason));
    return;
  }
  const path = pathOf(mode);
  leaveOnPurpose(() =>
    location.assign(`${accountSite()}${path}?next=${encodeURIComponent(here())}${why(reason)}`),
  );
}

export type AccountPath =
  | "/dashboard/account"
  | "/dashboard/organizations"
  | "/dashboard/cloud"
  | "/dashboard/teams"
  | "/dashboard/trash"
  | "/dashboard/apps"
  | "/extensions/submit";

export async function openAccountPage(
  path: AccountPath,
  query?: Record<string, string>,
  { newTab = false } = {},
) {
  const url = `${accountSite()}${path}${query ? `?${new URLSearchParams(query)}` : ""}`;
  if (!isDesktop()) {
    if (newTab) return void window.open(url, "_blank", "noopener");
    leaveOnPurpose(() => location.assign(url));
    return;
  }
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await openUrl(url);
}

export async function signOut() {
  if (!isDesktop()) {
    leaveOnPurpose(() =>
      location.assign(`${accountSite()}/signout?next=${encodeURIComponent(here())}`),
    );
    return;
  }
  await fetch(`${accountSite()}/api/auth/sign-out`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(await authHeaders()) },
    body: "{}",
  }).catch(() => {});
  await saveDesktopToken(null);
  current = null;
  for (const listener of accountListeners) listener();
}

const POLL_MS = 2000;
const GIVE_UP_MS = 10 * 60 * 1000;

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });

// Tauri rejects with plain strings, not Errors.
export const errorText = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : typeof error === "string" && error ? error : fallback;

/** Desktop: signs in on the site's sign-in page in the default browser, then picks up a session here. */
export async function signInWithBrowser(
  signal?: AbortSignal,
  mode: SignInMode = "signIn",
  reason?: SignInReason,
): Promise<void> {
  const site = accountSite();
  const verifier = newVerifier();
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  const url = `${site}${pathOf(mode)}?desktop=${await challengeOf(verifier)}${why(reason)}`;
  await openUrl(url).catch((error: unknown) => {
    throw new Error(`Couldn't open the browser: ${errorText(error, "unknown error")}`);
  });
  const giveUp = Date.now() + GIVE_UP_MS;
  while (Date.now() < giveUp) {
    await wait(POLL_MS, signal);
    const response = await fetch(`${site}/api/auth/desktop/exchange`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ verifier }),
      signal,
    }).catch(() => null);
    if (!response) continue;
    const body = (await response.json().catch(() => null)) as {
      status?: string;
      message?: string;
    } | null;
    if (!response.ok) throw new Error(body?.message ?? "Couldn't sign in.");
    if (body?.status !== "done") continue;
    const token = response.headers.get("set-auth-token");
    if (!token) throw new Error("Couldn't sign in.");
    await saveDesktopToken(token);
    void refreshAccount();
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow()
      .setFocus()
      .catch(() => {});
    return;
  }
  throw new Error("The sign-in took too long. Try again.");
}
