import type { BetterAuthPlugin, GenericEndpointContext } from "better-auth";
import { APIError, createAuthEndpoint, createAuthMiddleware } from "better-auth/api";
import { deleteSessionCookie, expireCookie, setSessionCookie } from "better-auth/cookies";
import * as z from "zod";
import { activeBan } from "./bans.ts";
import type { Person } from "./staffAccess.ts";

// Several accounts signed in at once in one browser. The session cookie is always the active one, so
// everything that reads it, also the studio, follows a switch. A second cookie has the other ones'
// tokens. Better Auth's multi-session plugin gives those tokens to the page and adds a cookie for
// everyone, so this is our own.

export const MOST_ACCOUNTS = 5;

export interface SwitchingOptions {
  /** Asked each time. One account that may is enough for the ones it's signed in with. */
  may: (user: Person) => Promise<boolean>;
}

type Context = GenericEndpointContext;
type Open = NonNullable<Awaited<ReturnType<Context["context"]["internalAdapter"]["findSession"]>>>;
type KeptUser = Person & { name: string; username?: string | null; image?: string | null };

const userOf = (one: Open) => one.user as KeptUser;

/** Only the site needs it, so other subdomains never get it. */
const cookieOf = ({ context }: Context) =>
  context.createAuthCookie("accounts", {
    maxAge: context.sessionConfig.expiresIn,
    domain: undefined,
  });

const activeToken = async (c: Context) =>
  (await c.getSignedCookie(c.context.authCookies.sessionToken.name, c.context.secret)) || null;

const keptTokens = async (c: Context) =>
  ((await c.getSignedCookie(cookieOf(c).name, c.context.secret)) || "").split("-").filter(Boolean);

async function keep(c: Context, tokens: string[]) {
  const cookie = cookieOf(c);
  if (tokens.length)
    await c.setSignedCookie(cookie.name, tokens.join("-"), c.context.secret, cookie.attributes);
  else expireCookie(c, cookie);
}

/** The sessions that still work, one for each account. */
async function openOnes(c: Context, tokens: string[]) {
  const found: Open[] = [];
  for (const token of new Set(tokens)) {
    const one = await c.context.internalAdapter.findSession(token);
    if (!one || new Date(one.session.expiresAt).getTime() <= Date.now()) continue;
    if (!found.some(({ user }) => user.id === one.user.id)) found.push(one);
  }
  return found;
}

const isBanned = async (c: Context, one: Open) =>
  (await activeBan(c.context.adapter, one.user.id))?.kind === "account";

export function accountSwitching({ may }: SwitchingOptions) {
  async function allowed(c: Context, accounts: Open[]) {
    for (const one of accounts)
      if (!(await isBanned(c, one)) && (await may(userOf(one)))) return true;
    return false;
  }

  /** The active account, the others, and whether they may be signed in together. */
  async function accountsIn(c: Context) {
    const token = await activeToken(c);
    const kept = await keptTokens(c);
    const active = token ? (await openOnes(c, [token]))[0] : undefined;
    const others = (await openOnes(c, kept)).filter(({ user }) => user.id !== active?.user.id);
    return {
      active,
      kept,
      others,
      may: await allowed(c, active ? [active, ...others] : others),
    };
  }

  async function end(c: Context, tokens: string[]) {
    for (const token of tokens) await c.context.internalAdapter.deleteSession(token);
  }

  return {
    id: "account-switching",
    hooks: {
      after: [
        {
          // The app has a session of its own, and only the site's server calls one without a path.
          matcher: (c) => !!c.path && c.path !== "/desktop/exchange",
          handler: createAuthMiddleware(async (c) => {
            if (c.headers?.get("authorization")) return;
            const kept = await keptTokens(c);
            if (c.path === "/sign-out") {
              if (!kept.length) return;
              await end(c, kept);
              return keep(c, []);
            }
            const next = c.context.newSession as Open | null;
            const before = await activeToken(c);
            // Without a new token, it's the same session for longer.
            if (!next || before === next.session.token) return;
            const others = (await openOnes(c, before ? [before, ...kept] : kept)).filter(
              ({ user }) => user.id !== next.user.id,
            );
            const stay = (await allowed(c, [next, ...others]))
              ? others.slice(0, MOST_ACCOUNTS - 1).map(({ session }) => session.token)
              : [];
            await end(
              c,
              kept.filter((token) => !stay.includes(token)),
            );
            if (stay.length || kept.length) await keep(c, stay);
          }),
        },
      ],
    },
    endpoints: {
      /** Never their tokens. */
      signedInAccounts: createAuthEndpoint.serverOnly(
        { method: "GET", requireHeaders: true },
        async (c) => {
          const { others, may: together } = await accountsIn(c);
          return {
            may: together,
            others: together
              ? others.map(userOf).map(({ id, name, username, image }) => ({
                  id,
                  name,
                  username: username ?? null,
                  image: image ?? null,
                }))
              : [],
          };
        },
      ),

      switchAccount: createAuthEndpoint.serverOnly(
        { method: "POST", body: z.object({ userId: z.string() }), requireHeaders: true },
        async (c) => {
          const { active, others, may: together } = await accountsIn(c);
          if (!together)
            throw new APIError("FORBIDDEN", { message: "You can't switch between accounts." });
          const next = others.find(({ user }) => user.id === c.body.userId);
          if (!next)
            throw new APIError("NOT_FOUND", {
              message: "That account isn't signed in here anymore. Add it again.",
            });
          const rest = others.filter((one) => one !== next);
          await keep(
            c,
            (active ? [active, ...rest] : rest).map(({ session }) => session.token),
          );
          await setSessionCookie(c, next);
          return { ok: true };
        },
      ),

      /** Signs out of the active account and goes on with the last one before it, or out of all of them. */
      leaveAccount: createAuthEndpoint.serverOnly(
        { method: "POST", body: z.object({ all: z.boolean() }), requireHeaders: true },
        async (c) => {
          const { kept, others, may: together } = await accountsIn(c);
          const token = await activeToken(c);
          let next: Open | undefined;
          if (together && !c.body.all)
            for (const one of others) if (!next && !(await isBanned(c, one))) next = one;
          const rest = next ? others.filter((one) => one !== next) : [];
          // The one who left may be the only one who could.
          const stay = next && (await allowed(c, [next, ...rest])) ? rest : [];
          const staying = stay.map(({ session }) => session.token);
          await end(
            c,
            [...(token ? [token] : []), ...kept].filter(
              (one) => one !== next?.session.token && !staying.includes(one),
            ),
          );
          if (kept.length) await keep(c, staying);
          if (next) await setSessionCookie(c, next);
          else deleteSessionCookie(c);
          return { ok: true };
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
