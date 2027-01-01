import type { PasskeyOptions } from "@better-auth/passkey";
import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  freshSessionMiddleware,
  getSessionFromCtx,
} from "better-auth/api";
import * as z from "zod";
import { providerIdFor } from "../account/orgStatus.ts";
import { peopleIn } from "./bans.ts";
import { isChild } from "./childAccounts.ts";

// Ways into one account (ADR 0034): a password, Google, GitHub, an organization, and passkeys.

interface Account {
  id: string;
  providerId: string;
  password?: string | null;
}

export const hasPassword = (accounts: Pick<Account, "providerId" | "password">[]) =>
  accounts.some((a) => a.providerId === "credential" && !!a.password);

/** What an account can sign in with now, for confirming that it's them. */
export function confirmWays<Provider extends string>(
  accounts: Pick<Account, "providerId" | "password">[],
  passkeys: number,
  providers: Provider[],
) {
  const has = (id: string) => accounts.some((a) => a.providerId === id);
  return {
    password: hasPassword(accounts),
    passkeys: passkeys > 0,
    providers: providers.filter(has),
    organization: accounts.some((a) => a.providerId.startsWith(providerIdFor(""))),
  };
}

export type ConfirmWays = ReturnType<typeof confirmWays<"google" | "github">>;

/** A passkey works on one domain and its subdomains, so the site's own if the cookie's doesn't hold it. */
export function passkeySite(site: string, cookieDomain: string | undefined, origins: string[]) {
  const { hostname, origin } = new URL(site);
  const within = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);
  const rpID = cookieDomain && within(hostname, cookieDomain) ? cookieDomain : hostname;
  return {
    rpID,
    origin: [...new Set([origin, ...origins])].filter((o) => within(new URL(o).hostname, rpID)),
  };
}

const UNVERIFIED = "This passkey has to ask for your fingerprint, face, or PIN.";

/**
 * A passkey signs in without the two-factor code, so it has to be two factors itself: the device,
 * and the person proving who they are to it. The plugin only prefers that.
 */
export const passkeyRules = {
  authenticatorSelection: { residentKey: "required", userVerification: "required" },
  registration: {
    // A new account goes through the age screen first, so a passkey can only join one.
    requireSession: true,
    afterVerification: ({ verification }) => {
      if (!verification.registrationInfo?.userVerified)
        throw new APIError("BAD_REQUEST", { message: UNVERIFIED });
    },
  },
  authentication: {
    afterVerification: ({ verification }) => {
      if (!verification.authenticationInfo.userVerified)
        throw new APIError("UNAUTHORIZED", { message: UNVERIFIED });
    },
  },
} satisfies PasskeyOptions;

const SIGNS_IN =
  /^\/(sign-in\/|child\/sign-in|two-factor\/verify-|passkey\/verify-authentication|callback\/|sso\/)/;

/** Keeps the last way in, and lets an account made with Google or GitHub add a password. */
export const signInMethods = ({ providers }: { providers: () => string[] }) =>
  ({
    id: "sign-in-methods",
    hooks: {
      before: [
        {
          // A new way in, like a password, needs a sign-in from the last day.
          matcher: (c) => c.path === "/link-social",
          handler: createAuthMiddleware(async (c) => {
            const session = (await getSessionFromCtx(c))?.session;
            const { freshAge } = c.context.sessionConfig;
            if (!session || Date.now() - new Date(session.createdAt).getTime() < freshAge * 1000)
              return;
            throw new APIError("FORBIDDEN", {
              code: "SESSION_NOT_FRESH",
              message: "Sign in again first.",
            });
          }),
        },
        {
          matcher: (c) => c.path === "/passkey/delete-passkey" || c.path === "/unlink-account",
          handler: createAuthMiddleware(async (c) => {
            for (const user of await peopleIn(c)) {
              const removed: unknown =
                c.path === "/unlink-account" ? c.body?.accountId : c.body?.id;
              const accounts: Account[] = await c.context.internalAdapter.findAccounts(user.id);
              const passkeys = await c.context.adapter.findMany<{ id: string }>({
                model: "passkey",
                where: [{ field: "userId", value: user.id }],
              });
              const removing = accounts.find((a) => a.id === removed);
              if (removing?.providerId === "credential" && user.twoFactorEnabled)
                throw new APIError("BAD_REQUEST", {
                  message: "Turn off two-factor authentication before you remove your password.",
                });
              const open = [
                ...providers(),
                ...(
                  await c.context.adapter.findMany<{ providerId: string }>({
                    model: "ssoProvider",
                    where: [
                      {
                        field: "providerId",
                        operator: "in",
                        value: accounts.map((a) => a.providerId),
                      },
                    ],
                  })
                ).map((organization) => organization.providerId),
              ];
              const left = [
                ...accounts.filter((a) =>
                  a.providerId === "credential" ? !!a.password : open.includes(a.providerId),
                ),
                ...passkeys,
              ].filter((method) => method.id !== removed);
              if (!left.length)
                throw new APIError("BAD_REQUEST", {
                  message: "This is your only way to sign in. Add another one first.",
                });
            }
          }),
        },
      ],
      after: [
        {
          // Signing in again to verify it's them replaces the old sign-in, or it stays in their devices.
          matcher: (c) => !!c.path && SIGNS_IN.test(c.path),
          handler: createAuthMiddleware(async (c) => {
            const next = c.context.newSession?.session;
            const { name } = c.context.authCookies.sessionToken;
            const token = next && (await c.getSignedCookie(name, c.context.secret));
            if (!token || token === next.token) return;
            const old = await c.context.internalAdapter.findSession(token);
            if (old?.session.userId === next.userId)
              await c.context.internalAdapter.deleteSession(token);
          }),
        },
        {
          // A password manager saves it under the email, beside the password. The name someone
          // gives a passkey is only for the list in Account.
          matcher: (c) => c.path === "/passkey/generate-register-options",
          handler: createAuthMiddleware(async (c) => {
            const options = c.context.returned;
            const user = (await getSessionFromCtx(c))?.user;
            if (!user || !options || typeof options !== "object" || !("user" in options)) return;
            const { username } = user as { username?: string | null };
            // A child's email is only a placeholder.
            const name = (isChild(user) && username) || user.email;
            return c.json({ ...options, user: { ...(options.user as object), name } });
          }),
        },
        {
          // The plugin always asks for "preferred", so some devices wouldn't ask the person.
          matcher: (c) => c.path === "/passkey/generate-authenticate-options",
          handler: createAuthMiddleware(async (c) => {
            const options = c.context.returned;
            if (options && typeof options === "object" && "challenge" in options)
              return c.json({ ...options, userVerification: "required" });
          }),
        },
      ],
    },
    endpoints: {
      addPassword: createAuthEndpoint(
        "/password/add",
        {
          method: "POST",
          body: z.object({ newPassword: z.string() }),
          use: [freshSessionMiddleware],
        },
        async (c) => {
          const { password, internalAdapter } = c.context;
          const { user } = c.context.session;
          const { newPassword } = c.body;
          const { minPasswordLength, maxPasswordLength } = password.config;
          if (newPassword.length < minPasswordLength)
            throw new APIError("BAD_REQUEST", {
              message: `Use at least ${minPasswordLength} characters for the password.`,
            });
          if (newPassword.length > maxPasswordLength)
            throw new APIError("BAD_REQUEST", { message: "That password is too long." });
          const accounts: Account[] = await internalAdapter.findAccounts(user.id);
          if (hasPassword(accounts))
            throw new APIError("BAD_REQUEST", { message: "This account has a password already." });
          const hash = await password.hash(newPassword);
          const empty = accounts.find((a) => a.providerId === "credential");
          if (empty) await internalAdapter.updateAccount(empty.id, { password: hash });
          else
            await internalAdapter.linkAccount({
              userId: user.id,
              providerId: "credential",
              accountId: user.id,
              password: hash,
            });
          return c.json({ ok: true });
        },
      ),
    },
  }) satisfies BetterAuthPlugin;
