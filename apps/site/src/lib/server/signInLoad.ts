import { redirect } from "@tanstack/react-router";
import { count, db, eq } from "void/db";
import { account, oauthClient, passkey } from "../../../db/schema.ts";
import { safeNext } from "../account/client.ts";
import { isAdding } from "../account/addAccount.ts";
import { signInTo } from "../account/signin/destination.ts";
import { auth } from "./auth.ts";
import { getRequest, originOf } from "./page.ts";
import { isChild } from "./childAccounts.ts";
import { sessionAndBan } from "./bansSession.ts";
import { signInState } from "./session.ts";
import { confirmWays, type ConfirmWays } from "./signInMethods.ts";

const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

// Why Better Auth wouldn't send someone back to an app (ADR 0065).
const APP_ERRORS = new Set([
  "invalid_client",
  "client_disabled",
  "unauthorized_client",
  "invalid_redirect",
  "unsupported_response_type",
]);

/** An app sent them here to sign in: go on with what it asked for, without the server's signature. */
function appRequest(params: URLSearchParams): string | null {
  if (!params.has("client_id") || !params.has("sig")) return null;
  const request = new URLSearchParams(params);
  // `prompt` and `max_age` would ask for another sign-in after this one.
  for (const name of params.keys())
    if (["sig", "exp", "prompt", "max_age", "error"].includes(name) || name.startsWith("ba_"))
      request.delete(name);
  return `/api/auth/oauth2/authorize?${request}`;
}

/**
 * The page's search as it was sent, because the router writes it again and a signed one can't change.
 * After the first load the request isn't the page's own, so `given` is all there is.
 */
export function searchAsSent(given: string): string {
  const { pathname, search } = new URL(getRequest().url);
  return /^\/(signin|signup|confirm|consent)\/?$/.test(pathname) ? search : given;
}

const FRESH = 24 * 60 * 60 * 1000;

/** Someone signed in more than a day ago wants something that needs a newer sign-in: who, and how they can. */
async function confirming(
  request: Request,
  providers: ConfirmWays["providers"],
): Promise<(ConfirmWays & { name: string }) | null> {
  const { session } = await sessionAndBan(request);
  if (!session || Date.now() - new Date(session.session.createdAt).getTime() < FRESH) return null;
  const { user } = session;
  // Their username and password are the only way in, and the address isn't a real one.
  if (isChild(user))
    return {
      name: user.username ?? "",
      password: true,
      passkeys: false,
      providers: [],
      organization: false,
    };
  const [accounts, [keys]] = await Promise.all([
    db
      .select({ providerId: account.providerId, password: account.password })
      .from(account)
      .where(eq(account.userId, user.id)),
    db.select({ n: count() }).from(passkey).where(eq(passkey.userId, user.id)),
  ]);
  return { name: user.email, ...confirmWays(accounts, keys?.n ?? 0, providers) };
}

async function appName(clientId: string | null) {
  if (!clientId) return null;
  const [found] = await db
    .select({ name: oauthClient.name })
    .from(oauthClient)
    .where(eq(oauthClient.clientId, clientId));
  return found?.name ?? null;
}

async function load(given: string, confirms: boolean) {
  const request = getRequest();
  const origin = originOf(request);
  const params = new URLSearchParams(searchAsSent(given));
  const { session, ban } = await sessionAndBan(request);
  if (!confirms && ban?.kind === "account") throw redirect({ href: "/banned", statusCode: 303 });
  const accounts = confirms
    ? null
    : await auth().api.signedInAccounts({ headers: request.headers });
  const adding =
    !!accounts?.may &&
    !!session &&
    !isChild(session.user) &&
    isAdding(params.get("add"), session.session.createdAt);
  const signedIn = await signInState(request, adding);
  const confirm = confirms ? await confirming(request, signedIn.providers) : null;
  const app = params.has("sig") ? await appName(params.get("client_id")) : null;
  const state = {
    ...signedIn,
    error: params.get("error"),
    invited: params.has("invited"),
    adding,
    /** Accounts that are signed in here still, for someone who signed out of the active one. */
    kept: session ? [] : (accounts?.others ?? []),
    confirm,
  };
  const next = appRequest(params) ?? safeNext(params.get("next"), origin, "/start");
  /** Goes after "Sign in to". */
  const to = signInTo(
    { reason: params.get("for"), desktop: params.has("desktop"), app, next },
    origin,
  );
  if (confirms && !session)
    throw redirect({ href: `/signin?${params}`, statusCode: 303, reloadDocument: true });
  if (APP_ERRORS.has(state.error ?? ""))
    return { ...state, next, to, desktop: null, approved: false, appFailed: true };
  const desktop = params.get("desktop");
  const challenge = desktop && CHALLENGE.test(desktop) ? desktop : null;
  if (state.user && challenge) {
    const approved = await auth()
      .api.approveDesktopSignIn({ headers: request.headers, body: { challenge } as never })
      .then(
        () => true,
        () => false,
      );
    return { ...state, next, to, desktop: challenge, approved, appFailed: false };
  }
  // Someone banned who doesn't have to confirm. `next` may be what sent them here.
  if (confirms && !confirm && !state.user) throw redirect({ href: "/banned", statusCode: 303 });
  // `next` may answer with a redirect of its own, which only a full load follows.
  if (state.user && !confirm && !challenge)
    throw redirect({ href: next, statusCode: 303, reloadDocument: true });
  return { ...state, next, to, desktop: challenge, approved: false, appFailed: false };
}

// Signed in already: go on, or finish signing in the desktop app that opened this page.
export const signInLoad = (given: string) => load(given, false);

/** The same page for someone who's signed in and has to sign in again. */
export const confirmLoad = (given: string) => load(given, true);

export type SignInData = Awaited<ReturnType<typeof signInLoad>>;
