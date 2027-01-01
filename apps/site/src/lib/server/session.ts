import { notFound } from "@tanstack/react-router";
import { readAgeCookie } from "./age.ts";
import { auth, authSecret, childAccountsOpen, socialProviders } from "./auth.ts";
import { signUpsClosed } from "./signUpSwitch.ts";
import { db } from "void/db";
import { sessionAndBan } from "./bansSession.ts";
import { accountLimit } from "./settings.ts";
import { roomLeft } from "./signUpRoom.ts";
import { organizationsOpen } from "./organizations.ts";

/** Who is signed in. A banned account counts as nobody: only `/banned` and signing in look past that. */
export async function sessionOf(request: Request) {
  const { session, ban } = await sessionAndBan(request);
  return ban?.kind === "account" ? null : session;
}

/** What the sign-in pages need: the providers set up, the age screen's answer, and who's signed in. */
export async function signInState(request: Request, adding = false) {
  const session = await sessionOf(request);
  // Someone who adds an account signs in like someone who has none.
  const user = adding ? undefined : session?.user;
  return {
    user: user ? { id: user.id, name: user.name, email: user.email } : null,
    providers: Object.keys(socialProviders()) as ("google" | "github")[],
    age:
      (await readAgeCookie(authSecret(), request.headers.get("cookie"), Date.now()))?.verdict ??
      null,
    /** Why signing up shows the waitlist, if it does. */
    waitlist: user ? null : await whyWaitlist(),
    childAccounts: childAccountsOpen(),
    organizations: organizationsOpen(user?.email),
  };
}

async function whyWaitlist(): Promise<"closed" | "full" | null> {
  if (await signUpsClosed(db)) return "closed";
  const left = await roomLeft((await auth().$context).adapter, accountLimit());
  return left > 0 ? null : "full";
}

/** Organization pages are not found until organizations open (ADR 0049). */
export async function requireOrganizations(request: Request) {
  const session = await sessionOf(request);
  if (!organizationsOpen(session?.user.email)) throw notFound();
  return session;
}
