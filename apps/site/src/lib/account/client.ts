import { passkeyClient } from "@better-auth/passkey/client";
import { ssoClient } from "@better-auth/sso/client";
import { docsUrl, studioUrl } from "@sprocket/course";
import {
  inferAdditionalFields,
  organizationClient,
  twoFactorClient,
  usernameClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { ac, roles } from "./roles.ts";

const NOT_FRESH = new Set(["SESSION_NOT_FRESH", "SESSION_EXPIRED"]);

/** Signs them in again and comes back here, because some things need a sign-in from the last day. */
export function confirmFirst() {
  const { pathname, search, hash } = location;
  location.assign(`/confirm?next=${encodeURIComponent(pathname + search + hash)}`);
}

export const authClient = createAuthClient({
  basePath: "/api/auth",
  fetchOptions: {
    onError: ({ error }) => {
      // Better Auth says "expired" when it means the session is too old for deleting the account.
      if (NOT_FRESH.has((error as AuthError).code ?? "")) confirmFirst();
    },
  },
  plugins: [
    inferAdditionalFields({ user: { plan: { type: "string", required: false, input: false } } }),
    usernameClient(),
    twoFactorClient(),
    passkeyClient(),
    organizationClient({
      ac,
      roles,
      schema: {
        organization: {
          additionalFields: {
            plan: { type: "string", required: false, input: false },
            status: { type: "string", required: false, input: false },
            domain: { type: "string", required: false },
            seats: { type: "number", required: false },
          },
        },
      },
    }),
    ssoClient({ domainVerification: { enabled: true } }),
  ],
});

export type Provider = "google" | "github";
export type AgeVerdict = "adult" | "teen" | "under";

export const errorOf = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

// Better Auth's error codes, for the ones a person can run into.
const MESSAGES: Record<string, string> = {
  SESSION_NOT_FRESH: "Confirm it's you first.",
  SESSION_EXPIRED: "Confirm it's you first.",
  INVALID_EMAIL_OR_PASSWORD: "Incorrect email or password.",
  INVALID_USERNAME_OR_PASSWORD: "Incorrect username or password.",
  INVALID_PASSWORD: "That password isn't right.",
  INVALID_CODE: "That code isn't right.",
  INVALID_BACKUP_CODE: "That backup code isn't right, or you used it already.",
  INVALID_TWO_FACTOR_COOKIE: "That took too long. Sign in again.",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Too many wrong codes. Sign in again.",
  ACCOUNT_TEMPORARILY_LOCKED: "Too many wrong codes. Try again in 15 minutes.",
  PASSKEY_NOT_FOUND: "That passkey is not linked to a Sprocket account.",
  CHALLENGE_NOT_FOUND: "That took too long. Try again.",
  AUTHENTICATION_FAILED: "Couldn't sign in with that passkey.",
  ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED: "This device already has a passkey for your account.",
};

interface AuthError {
  code?: string;
  message?: string;
}

export const problemOf = (error: AuthError, fallback: string) =>
  MESSAGES[error.code ?? ""] ?? (error.message || fallback);

/** They closed the browser's passkey window, which needs no message. */
export const passkeyCanceled = (error: AuthError) =>
  error.code === "AUTH_CANCELLED" || error.code === "ERROR_CEREMONY_ABORTED";

/** Calls one of Sprocket's endpoints on the account server. */
export async function callAccount<T = unknown>(path: string, body: object): Promise<T> {
  const { data, error } = await authClient.$fetch<T>(path, { method: "POST", body });
  if (error) throw new Error(problemOf(error, "Couldn't save. Try again."));
  return data as T;
}

/** Where to go after signing in: a page on the site, in the studio or in the docs, never anywhere else. */
export function safeNext(next: string | null, origin: string, fallback = "/"): string {
  if (!next) return fallback;
  try {
    // Read the way a browser would, where `/\\other.site` is another site's address.
    const url = new URL(next, origin);
    if (url.origin === new URL(origin).origin) return url.pathname + url.search + url.hash;
    const others = [studioUrl(origin), docsUrl(origin)].map((o) => new URL(o).origin);
    if (others.includes(url.origin)) return url.href;
  } catch {
    // Not an address.
  }
  return fallback;
}

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** What the birth month fields hold, as numbers, or nothing when they aren't filled in. */
export function bornIn(month: string, year: string): { year: number; month: number } | null {
  const y = Number(year);
  if (!month || year.length !== 4 || !Number.isInteger(y)) return null;
  return { year: y, month: MONTHS.indexOf(month) + 1 };
}

export async function confirmAge(year: number, month: number): Promise<AgeVerdict> {
  const response = await fetch("/api/account/age", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ year, month }),
  });
  if (response.status === 400) throw new Error("Enter a month and year.");
  const body = (await response.json()) as { age?: AgeVerdict };
  if (!body.age) throw new Error("Couldn't reach the account server.");
  return body.age;
}

/** Whether an email has an account, and whether it has a password (not only Google or GitHub). */
export async function lookUpEmail(email: string): Promise<{ exists: boolean; password: boolean }> {
  const response = await fetch("/api/account/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!response.ok) throw new Error("Couldn't reach the account server.");
  return (await response.json()) as { exists: boolean; password: boolean };
}

/** Lets the desktop app that opened the sign-in page pick up a session for this account. */
export async function approveDesktopSignIn(challenge: string): Promise<void> {
  const { error } = await authClient.$fetch("/desktop/approve", {
    method: "POST",
    body: { challenge },
  });
  if (error) throw new Error(error.message ?? "Couldn't sign in the app.");
}
