import { followOfficial } from "./follows.ts";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { sso } from "@better-auth/sso";
import { bearer, organization } from "better-auth/plugins";
import { createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { hasInvite, hasRudeWord } from "@sprocket/safety/text";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { db } from "void/db";
import * as schema from "../../../db/schema.ts";
import { DOMAIN, ORG_ROLES } from "@sprocket/course";
import { accountPlugins, pathsOff } from "./accountPlugins.ts";
import { CHILD_ANSWER } from "./childAccounts.ts";
import { canEmail, sendEmail } from "./email.ts";
import { readAgeCookie } from "./age.ts";
import { withAgeGroup } from "./teenAccounts.ts";
import { desktopSignIn } from "./desktopSignIn.ts";
import { githubSignIn } from "./githubSignIn.ts";
import { DESKTOP_ORIGINS } from "./desktopOrigins.ts";
import { activeBan, emailBanned } from "./bans.ts";
import { tellStudio } from "./bansStudio.ts";
import { signUpsClosed } from "./signUpSwitch.ts";
import { accountLimit, appsSecret, cookieDomain, setting, studioOrigin } from "./settings.ts";
import { allowed, staffEmails } from "./gate.ts";
import { maySwitch } from "./switchers.ts";
import { accessOf, mayDo } from "./staffOnly.ts";
import { ac, roles } from "../account/roles.ts";
import { organizationsOpen } from "./organizations.ts";
import {
  childLeaving,
  emailManagedBy,
  leavingByEmail,
  makeChilds,
  managedOf,
  onlyOwnerOf,
  parentProblem,
} from "./managed.ts";
import {
  mayLink,
  mayMakeAccount,
  PERSONAL_ACCOUNT,
  providerOpen,
  ssoSignedIn,
} from "./orgAccounts.ts";
import { ORG_PATHS_OFF } from "./orgPaths.ts";
import { endLinksOf } from "./parentLinks.ts";
import { planFor } from "./plan.ts";
import { pauseShares, syncShares } from "./sharePause.ts";
import { renameShares } from "./studio.ts";
import { usernameSignInOffBy } from "./usernamePolicy.ts";
import { slugTaken } from "../account/orgStatus.ts";
import {
  afterRename,
  checkUsernameBody,
  limitRenames,
  USERNAME_PATHS_OFF,
  usernameSignInOnly,
  usernames,
  withUsername,
} from "./usernames.ts";

// Server only: the site's Worker is the account server; the studio asks it who is signed in (ADR 0034, 0050).

const DEV_SECRET = "sprocket-development-secret-not-for-production";

export function authSecret(): string {
  const secret = setting("BETTER_AUTH_SECRET");
  if (secret) return secret;
  if (import.meta.env.DEV) return DEV_SECRET;
  throw new Error("BETTER_AUTH_SECRET isn't set.");
}

export const appsOpen = () => appsSecret() !== undefined;

function provider(id: string | undefined, secret: string | undefined) {
  return id && secret ? { clientId: id, clientSecret: secret } : undefined;
}

export function socialProviders() {
  const configured = {
    google: provider(setting("AUTH_GOOGLE_CLIENT_ID"), setting("AUTH_GOOGLE_CLIENT_SECRET")),
    github: provider(setting("AUTH_GITHUB_CLIENT_ID"), setting("AUTH_GITHUB_CLIENT_SECRET")),
  };
  return Object.fromEntries(Object.entries(configured).filter(([, config]) => config));
}

/** The site and the studio, which share the session cookie. */
export function appOrigins(): string[] {
  const domain = cookieDomain();
  return domain
    ? [`https://${domain}`, `https://studio.${domain}`]
    : ["http://localhost:3000", "http://localhost:3001"];
}

// Deleting an account takes the studio's data with it: lesson progress, cloud variables and projects.
async function forgetInStudio(request: Request | undefined) {
  const headers = new Headers();
  for (const name of ["cookie", "authorization"]) {
    const value = request?.headers.get(name);
    if (value) headers.set(name, value);
  }
  await forget(headers);
}

async function forget(headers: Headers) {
  const response = await fetch(`${studioOrigin()}/api/account/forget`, { method: "POST", headers });
  if (!response.ok)
    throw new APIError("BAD_GATEWAY", {
      message: "Couldn't delete your Sprocket Studio data. Try again.",
    });
}

function refuseOrgName(name: unknown) {
  if (typeof name !== "string") return;
  if (hasRudeWord(name))
    throw new APIError("BAD_REQUEST", { message: "The name has a word that isn't allowed." });
  if (hasInvite(name))
    throw new APIError("BAD_REQUEST", { message: "The name can't have an invite link." });
}

/** One role, so every check can compare it. */
function refuseRole(role: string) {
  if (!ORG_ROLES.some((known) => known === role))
    throw new APIError("BAD_REQUEST", { message: "Pick a role." });
}

function refuseSlug(slug: unknown) {
  if (slugTaken(slug))
    throw new APIError("BAD_REQUEST", { message: "That address is taken. Try another one." });
}

/** Whether nobody may use this address for an account now: after a ban, or because it's staff's. */
export const emailRefused = async (email: string): Promise<boolean> =>
  allowed(email) ||
  (await emailBanned((await auth().$context).adapter as never, authSecret(), email));

// An organization can have members under 13, and an app is someone else's website (ADR 0065).
export async function appRefusal(user: { id: string; email: string }): Promise<string | null> {
  if ((await activeBan((await auth().$context).adapter, user.id))?.kind === "account")
    return "This account is banned.";
  const { vouchedFor, child } = await planFor(user.id);
  if (child) return "Your account can't use Sign in with Sprocket.";
  return vouchedFor ? "Accounts from an organization can't use Sign in with Sprocket." : null;
}

/** New accounts for people under 13 (ADR 0079). Closed in production until `CHILD_ACCOUNTS_OPEN` is "true". */
export const childAccountsOpen = () =>
  canEmail() && (import.meta.env.DEV || setting("CHILD_ACCOUNTS_OPEN") === "true");

const usernamesSignIn = usernameSignInOnly((userId) => usernameSignInOffBy(db, userId));

const SSO_SIGNS_IN = /^\/sso\/(callback|saml2\/sp\/acs)\//;

const WEEK_SECONDS = 7 * 24 * 60 * 60;

let instance: ReturnType<typeof createAuth> | undefined;

function createAuth() {
  const domain = cookieDomain();
  const baseURL =
    setting("BETTER_AUTH_URL") ?? (import.meta.env.DEV ? undefined : `https://${DOMAIN}`);
  return betterAuth({
    secret: authSecret(),
    baseURL,
    basePath: "/api/auth",
    disabledPaths: [...USERNAME_PATHS_OFF, ...pathsOff(appsOpen()), ...ORG_PATHS_OFF],
    // Our own page instead of Better Auth's error screen.
    onAPIError: { errorURL: "/signin" },
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    user: {
      additionalFields: {
        plan: { type: "string", required: false, defaultValue: "free", input: false },
        usernameSignIn: { type: "boolean", required: false, defaultValue: false, input: false },
      },
      deleteUser: {
        enabled: true,
        beforeDelete: async (user, request) => {
          const alone = await onlyOwnerOf(db, user.id);
          if (alone)
            throw new APIError("BAD_REQUEST", {
              message: `You're the only owner of ${alone}. Make someone else an owner, or delete the organization first.`,
            });
          await forgetInStudio(request);
        },
      },
    },
    socialProviders: socialProviders(),
    // `signInMethods` keeps the last one instead, and it counts passkeys.
    // Someone who connects a second account from their Account page can have another email there.
    account: { accountLinking: { allowUnlinkingAll: true, allowDifferentEmails: true } },
    trustedOrigins: [...appOrigins(), ...DESKTOP_ORIGINS],
    advanced: {
      // Students' IP addresses aren't kept with their sessions (see the privacy policy).
      ipAddress: { disableIpTracking: true },
      ...(domain && { crossSubDomainCookies: { enabled: true, domain } }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user, ctx) => {
            // A parent allowed it, so their own age screen has nothing to do with it.
            if (ctx?.path === CHILD_ANSWER) return { data: user };
            const cookie = ctx?.request?.headers.get("cookie") ?? ctx?.headers?.get("cookie");
            const age = await readAgeCookie(authSecret(), cookie, Date.now());
            const data = withAgeGroup(withUsername(user), age);
            // The owner's own accounts, so the age screen doesn't stand in the way.
            if (allowed(user.email)) return { data };
            // An approved organization vouches for the people it signs in, on its own domain only,
            // so single sign-on skips the age screen (ADR 0049).
            if (ctx?.path.startsWith("/sso/")) {
              if (!(await mayMakeAccount(db, String(ctx.params?.providerId ?? ""), user.email)))
                throw new APIError("FORBIDDEN", {
                  code: "wrong_domain",
                  message: "This organization can't sign in this email.",
                });
              return { data: { ...withUsername(user), emailVerified: true } };
            }
            if (age?.verdict !== "adult" && age?.verdict !== "teen")
              throw new APIError("FORBIDDEN", { message: "Confirm your age before signing up." });
            return { data };
          },
          after: (user) => followOfficial(db, user),
        },
      },
      account: {
        create: {
          before: async (account) => {
            if (await mayLink(db, account.providerId, account.userId)) return;
            throw new APIError("FORBIDDEN", {
              code: PERSONAL_ACCOUNT,
              message: "This email has a personal account.",
            });
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Checked for every sign-in, and not only for a new account.
        const providerId: unknown = ctx.path?.startsWith("/sso/") && ctx.params?.providerId;
        if (
          typeof providerId === "string" &&
          SSO_SIGNS_IN.test(ctx.path) &&
          !(await providerOpen(db, providerId))
        )
          throw ctx.redirect("/signin?error=organization_closed");
        // Only a session shows that the email is really theirs, so not while signing up.
        const asks = ctx.path === "/update-user" ? await getSessionFromCtx(ctx) : null;
        checkUsernameBody(ctx.path, ctx.body, (await accessOf(asks?.user)) !== null);
        await limitRenames(ctx);
        await usernamesSignIn(ctx);
        // Single sign-on belongs to an organization, never to one person's account.
        if (ctx.path !== "/sso/register") return;
        const body = ctx.body as { organizationId?: unknown } | undefined;
        if (typeof body?.organizationId !== "string")
          throw new APIError("BAD_REQUEST", {
            message: "Single sign-on is set up for an organization.",
          });
      }),
      after: afterRename(renameShares),
    },
    plugins: [
      usernames(),
      bearer(),
      desktopSignIn(),
      githubSignIn(() => socialProviders().github),
      ...accountPlugins({
        site: baseURL ?? "http://localhost:3000",
        cookieDomain: domain,
        origins: appOrigins(),
        providers: () => Object.keys(socialProviders()),
        apps: { secret: appsSecret() ?? "", refusal: appRefusal },
        children: {
          open: childAccountsOpen,
          age: (headers) => readAgeCookie(authSecret(), headers?.get("cookie"), Date.now()),
          send: sendEmail,
          forget: (token) => forget(new Headers({ authorization: `Bearer ${token}` })),
          leaving: {
            find: (userId) => childLeaving(db, userId),
            problem: (userId, email) => parentProblem(db, userId, email),
            keep: (userId, consent) => makeChilds(db, userId, consent),
          },
        },
        leaving: (email) => leavingByEmail(db, email),
        changing: { refused: emailRefused, managedBy: (userId) => emailManagedBy(db, userId) },
        switching: { may: (user) => maySwitch(db, user, staffEmails()) },
        room: {
          limit: accountLimit,
          closed: () => signUpsClosed(db),
          skips: allowed,
          age: (headers) => readAgeCookie(authSecret(), headers?.get("cookie"), Date.now()),
        },
        bans: {
          secret: authSecret(),
          isStaff: async (user) => (await accessOf(user)) !== null,
          mayStaff: async (user, what) => {
            if (await mayDo(user, "bans")) return true;
            return what === "review" && ((await mayDo(user, "reports")) || mayDo(user, "users"));
          },
          send: sendEmail,
          tellStudio,
          endLinks: (userId) => endLinksOf(db, userId),
        },
      }),
      organization({
        ac,
        roles,
        allowUserToCreateOrganization: (user) => organizationsOpen(user.email),
        organizationLimit: 5,
        // Organizations pay, so any number of people can join.
        membershipLimit: () => Infinity,
        invitationExpiresIn: WEEK_SECONDS,
        // No email yet: admins copy an invitation's link from the organization's page.
        sendInvitationEmail: async () => {},
        schema: {
          organization: {
            additionalFields: {
              plan: { type: "string", required: false, defaultValue: "organization", input: false },
              status: { type: "string", required: false, defaultValue: "pending", input: false },
              domain: { type: "string", required: false },
              seats: { type: "number", required: false, defaultValue: 0 },
            },
          },
        },
        organizationHooks: {
          beforeCreateOrganization: async ({ organization }) => {
            refuseSlug(organization.slug);
            refuseOrgName(organization.name);
            return { data: { ...organization, plan: "organization", status: "pending" } };
          },
          beforeUpdateOrganization: async ({ organization }) => {
            refuseSlug(organization.slug);
            refuseOrgName(organization.name);
          },
          beforeCreateInvitation: async ({ invitation }) => refuseRole(invitation.role),
          beforeUpdateMemberRole: async ({ member, newRole }) => {
            refuseRole(newRole);
            if (
              member.role === "owner" &&
              newRole !== "owner" &&
              !(await managedOf(db, member.userId))
            )
              throw new APIError("BAD_REQUEST", {
                message:
                  "This owner's account is their own. Remove them, then invite them with the new role.",
              });
          },
          afterUpdateMemberRole: async ({ member }) => syncShares(db, member.userId, pauseShares),
        },
      }),
      sso({
        // `ssoSignedIn` does it, because the plugin's own would let someone who left come back in, and
        // would add a personal account by its email alone (ADR 0109).
        organizationProvisioning: { disabled: true },
        provisionUserOnEveryLogin: true,
        provisionUser: async ({ user, provider }) =>
          ssoSignedIn(db, provider.providerId, { id: user.id, email: user.email }),
        domainVerification: { enabled: true, tokenPrefix: "sprocket-verify" },
        providersLimit: (user) => (organizationsOpen(user.email) ? 5 : 0),
      }),
      tanstackStartCookies(),
    ],
  });
}

export function auth() {
  instance ??= createAuth();
  return instance;
}
