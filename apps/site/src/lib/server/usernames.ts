import type { AuthContext } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { username, USERNAME_ERROR_CODES } from "better-auth/plugins";
import { hasInvite, isRudeName, letters } from "@sprocket/safety/text";
import { MAX_USERNAME, MIN_USERNAME, tidyUsername, usernameProblem } from "../account/username.ts";

// internal / fake internal names
const RESERVED = new Set(
  `
  admin administrator
  mod moderator
  owner root
  security
  sprocket staff support system
  team

  anonymous invalid
  everyone here

  emiliano`
    .trim()
    .split(/\s+/),
);

// Nobody else gets a name with one of these in it.
const OURS = ["sprocketteam", "ethentseggai"].map(letters);

const isReserved = (name: string) => {
  const plain = letters(name.toLowerCase().replaceAll("_", ""));
  return RESERVED.has(plain) || OURS.some((ours) => plain.includes(ours));
};

/** A person's name that seems to be Sprocket's or its owner's. */
export const looksOfficial = (name: string) => {
  const plain = letters(name.toLowerCase());
  return ["sprocket", ...OURS].some((ours) => plain.includes(ours));
};

// The same words for every reason, so nobody learns which one to get around.
const UNAVAILABLE = "That username isn't available.";

/** Whether anyone may have the name. */
const allowedProblem = (name: string) =>
  usernameProblem(name) ?? (isRudeName(name) || hasInvite(name) ? UNAVAILABLE : undefined);

/** `staff` may take a reserved name. */
export const nameProblem = (name: string, staff = false) =>
  allowedProblem(name) ?? (!staff && isReserved(name) ? UNAVAILABLE : undefined);

export const usernames = () =>
  username({
    minUsernameLength: MIN_USERNAME,
    maxUsernameLength: MAX_USERNAME,
    // Keeps the capitals. The column ignores them, so nobody can look like someone else.
    usernameNormalization: tidyUsername,
    // Reserved names are up to `checkUsernameBody`, which knows who asks.
    usernameValidator: (name) => !allowedProblem(tidyUsername(name)),
    displayUsername: false,
  });

/** The forms learn that a username is taken when they send it. */
export const USERNAME_PATHS_OFF = ["/is-username-available"];

/**
 * Better Auth's sign-in with a username is only for accounts that turned it on. A child's has its
 * own (`/child/sign-in`), which also counts wrong passwords. `offBy` is an organization that turned it
 * off for everyone in it.
 */
export const usernameSignInOnly = (offBy: (userId: string) => Promise<string | null>) =>
  createAuthMiddleware(async (ctx) => {
    if (ctx.path !== "/sign-in/username") return;
    const body = ctx.body as { username?: unknown; password?: unknown } | undefined;
    const typed = typeof body?.username === "string" ? tidyUsername(body.username) : "";
    const found = typed
      ? await ctx.context.adapter.findOne<{
          id: string;
          usernameSignIn?: boolean;
          ageGroup?: string | null;
        }>({
          model: "user",
          where: [{ field: "username", value: typed }],
        })
      : null;
    if (found?.usernameSignIn && found.ageGroup !== "child" && !(await offBy(found.id))) return;
    // As slow as a wrong password, so the time doesn't say who turned it on.
    if (typeof body?.password === "string")
      await ctx.context.password.hash(body.password.slice(0, 128));
    // What the plugin says about a wrong password, which the forms put in our words.
    throw APIError.from("UNAUTHORIZED", USERNAME_ERROR_CODES.INVALID_USERNAME_OR_PASSWORD);
  });

const DAY = 24 * 60 * 60 * 1000;
/** Someone can change their username this many times in `RENAME_DAYS`. */
export const RENAMES = 2;
export const RENAME_DAYS = 14;

const renameKey = (userId: string) => `rename:${userId}`;

/** How many changes someone has left, and when they get one back. Null when they have all of them. */
export async function renamesLeft(
  adapter: Pick<AuthContext["adapter"], "findMany">,
  userId: string,
  now = Date.now(),
): Promise<{ left: number; next: Date | null }> {
  const made = (
    await adapter.findMany<{ expiresAt: Date }>({
      model: "verification",
      where: [{ field: "identifier", value: renameKey(userId) }],
    })
  )
    .map((row) => new Date(row.expiresAt).getTime())
    .filter((until) => until > now);
  return {
    left: Math.max(0, RENAMES - made.length),
    next: made.length ? new Date(Math.min(...made)) : null,
  };
}

/** Requests that send the username someone already has, or only change its capitals. */
const unchanged = new WeakSet<object>();

/** Refuses a change when someone has none left. */
export const limitRenames = createAuthMiddleware(async (ctx) => {
  const body = ctx.body as { username?: unknown } | undefined;
  if (ctx.path !== "/update-user" || typeof body?.username !== "string") return;
  const user = (await getSessionFromCtx(ctx))?.user as
    | { id: string; username?: string }
    | undefined;
  if (!user) return;
  if (tidyUsername(body.username).toLowerCase() === user.username?.toLowerCase())
    return void unchanged.add(body);
  const { left, next } = await renamesLeft(ctx.context.adapter, user.id);
  if (left || !next) return;
  const when = next.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
  throw new APIError("BAD_REQUEST", { message: `You can change your username again on ${when}.` });
});

/** The same shape as the migration gave the accounts from before usernames. */
export function newUsername(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `player_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** Google, GitHub, and single sign-on don't ask for one. Never made from the person's name. */
export const withUsername = <T extends object>(user: T) =>
  "username" in user && user.username ? user : { ...user, username: newUsername() };

/** The plugin only looks at text, so anything else could take an account's username away. */
export function checkUsernameBody(path: string, body: unknown, staff = false) {
  if (path !== "/update-user" && path !== "/sign-up/email") return;
  if (!body || typeof body !== "object" || !("username" in body) || body.username === undefined)
    return;
  const problem =
    typeof body.username === "string"
      ? nameProblem(tidyUsername(body.username), staff)
      : "Enter a username.";
  if (problem) throw new APIError("BAD_REQUEST", { message: problem });
}

/** Counts a change of username and tells `renamed`, after it's saved. */
export const afterRename = (renamed: (userId: string, username: string) => Promise<void>) =>
  createAuthMiddleware(async (ctx) => {
    const body = ctx.body as { username?: unknown } | undefined;
    if (ctx.path !== "/update-user" || typeof body?.username !== "string") return;
    if (ctx.context.returned instanceof Error || unchanged.has(body)) return;
    const session = await getSessionFromCtx(ctx);
    if (!session) return;
    await ctx.context.internalAdapter.createVerificationValue({
      identifier: renameKey(session.user.id),
      value: "changed",
      expiresAt: new Date(Date.now() + RENAME_DAYS * DAY),
    });
    await renamed(session.user.id, tidyUsername(body.username));
  });
