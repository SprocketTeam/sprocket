import { oauthProvider, verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import type { BetterAuthPlugin, GenericEndpointContext } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  freshSessionMiddleware,
  sessionMiddleware,
} from "better-auth/api";
import { DOMAIN } from "@sprocket/course";
import { publicTextProblem } from "@sprocket/safety/text";
import * as z from "zod";
import { appProblem, MAX_APPS, readRedirects, redirectHost } from "../account/apps/rules.ts";
import { challengeOf } from "./pkce.ts";

// Sign in with Sprocket (ADR 0065): the site is an OAuth 2.1 server for apps people make. An app
// gets a code with PKCE, and its tokens open two things: `/apps/me` here, and the person's cloud
// variables for the app's one project in the studio. They are never sessions.

/** `offline_access` keeps someone signed in to the app past the hour an access token lasts. */
export const APP_SCOPES = ["profile", "cloud", "offline_access"] as const;

/** Tells an app's token from a session's, here and in the studio. */
export const ACCESS_PREFIX = "sprocket_at_";
const REFRESH_PREFIX = "sprocket_rt_";

/** What the plugin adds that Sprocket doesn't offer: open registration, OIDC, and its own app list. */
export const PROVIDER_PATHS_OFF = [
  "/oauth2/register",
  "/oauth2/create-client",
  "/oauth2/get-client",
  "/oauth2/get-clients",
  "/oauth2/public-client",
  "/oauth2/public-client-prelogin",
  "/oauth2/update-client",
  "/oauth2/delete-client",
  "/oauth2/client/rotate-secret",
  "/oauth2/client/rotate-keys",
  "/oauth2/get-consent",
  "/oauth2/get-consents",
  "/oauth2/update-consent",
  "/oauth2/delete-consent",
  "/oauth2/continue",
  "/oauth2/introspect",
  "/oauth2/userinfo",
  "/oauth2/end-session",
  "/oauth2/end-session/confirm",
];

/** Everything apps use, for when Sign in with Sprocket is off. */
export const APP_PATHS = [
  "/oauth2/authorize",
  "/oauth2/consent",
  "/oauth2/token",
  "/oauth2/revoke",
  "/apps/create",
  "/apps/update",
  "/apps/delete",
  "/apps/disconnect",
  "/apps/me",
  "/apps/check",
];

export const appProvider = () =>
  oauthProvider({
    // No `openid`: its `profile` scope would hand out the person's name (ADR 0065).
    scopes: [...APP_SCOPES],
    loginPage: "/signin",
    consentPage: "/consent",
    grantTypes: ["authorization_code", "refresh_token"],
    // Tokens are looked up on each use, so disconnecting an app works at once.
    disableJwtPlugin: true,
    clientPrivileges: () => false,
    resourcePrivileges: () => false,
    // Without this, any port on localhost would match.
    validateRedirectUri: (uri, registered) => registered.includes(uri),
    storeTokens: { hash: (token) => challengeOf(token) },
    // Two tabs of an app can refresh at the same moment.
    refreshTokenReuseInterval: 30,
    prefix: { opaqueAccessToken: ACCESS_PREFIX, refreshToken: REFRESH_PREFIX },
    // Its hooks' types don't fit the plugin type in this version.
  }) as unknown as BetterAuthPlugin;

export interface AppsOptions {
  /** Shared with the studio's server, which is the only one to learn whose token it is. */
  secret: string;
  /** Why this person can't make or sign in to apps, if they can't. */
  refusal: (user: { id: string; email: string }) => Promise<string | null>;
}

interface Client {
  id: string;
  clientId: string;
  name: string;
  userId: string | null;
  softwareId: string | null;
  redirectUris: string[];
  scopes: string[] | null;
  disabled: boolean | null;
  createdAt: Date | null;
}

interface Consent {
  clientId: string;
  scopes: string[];
  createdAt: Date;
}

type Ctx = GenericEndpointContext;
type User = { id: string; email: string; username?: string | null };

const findClient = (c: Ctx, clientId: string) =>
  c.context.adapter.findOne<Client>({
    model: "oauthClient",
    where: [{ field: "clientId", value: clientId }],
  });

const pair = (clientId: string, userId: string) => [
  { field: "clientId", value: clientId },
  { field: "userId", value: userId },
];

/** Stops every token an app holds, for one person or for everyone. */
async function forget(c: Ctx, where: { field: string; value: string }[]) {
  // Access tokens name the refresh token they came from, so they go first.
  for (const model of ["oauthAccessToken", "oauthRefreshToken", "oauthConsent"])
    await c.context.adapter.deleteMany({ model, where });
}

async function keyed(secret: string, text: string): Promise<string> {
  const encode = (value: string) => new TextEncoder().encode(value);
  const key = await crypto.subtle.importKey(
    "raw",
    encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encode(text)));
  return Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The person's id in one app. Two apps can't tell that they have the same person. */
export const idInApp = (secret: string, clientId: string, userId: string) =>
  keyed(secret, `app-user:${clientId}:${userId}`);

/** Compares keyed hashes, so the time it takes says nothing about the secret. */
const sameSecret = async (a: string, b: string) =>
  (await keyed(a, "compare")) === (await keyed(b, "compare"));

const invalidToken = () =>
  new APIError("UNAUTHORIZED", { error: "invalid_token", message: "Sign in again." });

export const apps = ({ secret, refusal }: AppsOptions) => {
  async function assertAllowed(user: User) {
    const problem = await refusal(user);
    if (problem) throw new APIError("FORBIDDEN", { message: problem });
  }

  /** Whose token it is and what it opens. Sessions, expired tokens, and disconnected apps all fail. */
  async function readToken(c: Ctx, token: unknown) {
    if (typeof token !== "string" || !token.startsWith(ACCESS_PREFIX)) throw invalidToken();
    const row = await c.context.adapter.findOne<{
      clientId: string;
      userId: string | null;
      scopes: string[];
      expiresAt: Date;
      revoked: Date | null;
    }>({
      model: "oauthAccessToken",
      where: [{ field: "token", value: await challengeOf(token.slice(ACCESS_PREFIX.length)) }],
    });
    if (!row?.userId || row.revoked || new Date(row.expiresAt).getTime() <= Date.now())
      throw invalidToken();
    const [client, consent, user] = await Promise.all([
      findClient(c, row.clientId),
      c.context.adapter.findOne<Consent>({
        model: "oauthConsent",
        where: pair(row.clientId, row.userId),
      }),
      c.context.internalAdapter.findUserById(row.userId) as Promise<User | null>,
    ]);
    // A code from before Disconnect can still be traded for a token, but without consent it opens nothing.
    if (!client || client.disabled || !consent || !user || (await refusal(user)))
      throw invalidToken();
    return { client, user, scopes: row.scopes.filter((scope) => consent.scopes.includes(scope)) };
  }

  async function ownApp(c: Ctx, clientId: string, userId: string) {
    const client = await findClient(c, clientId);
    if (!client || client.userId !== userId)
      throw new APIError("NOT_FOUND", { message: "That app doesn't exist." });
    return client;
  }

  const details = z.object({ name: z.string(), redirects: z.array(z.string()) });
  // The consent page shows the name to people who don't know its maker.
  const problemWith = (app: Parameters<typeof appProblem>[0]) =>
    appProblem(app) ?? publicTextProblem(app.name, "The name", DOMAIN);

  return {
    id: "sprocket-apps",
    hooks: {
      before: [
        {
          matcher: (c) => c.path === "/oauth2/consent" && c.body?.accept === true,
          handler: createAuthMiddleware({ use: [sessionMiddleware] }, async (c) => {
            await assertAllowed(c.context.session.user);
          }),
        },
      ],
    },
    endpoints: {
      createApp: createAuthEndpoint(
        "/apps/create",
        {
          method: "POST",
          body: details.extend({ project: z.string() }),
          use: [freshSessionMiddleware],
        },
        async (c) => {
          const { user } = c.context.session;
          await assertAllowed(user);
          const { project } = c.body;
          const problem = problemWith({ ...c.body, project });
          if (problem) throw new APIError("BAD_REQUEST", { message: problem });
          const { adapter } = c.context;
          const mine = await adapter.count({
            model: "oauthClient",
            where: [{ field: "userId", value: user.id }],
          });
          if (mine >= MAX_APPS)
            throw new APIError("BAD_REQUEST", { message: `You can have ${MAX_APPS} apps.` });
          // Otherwise anyone who knows a project's id could ask its players for what they saved in it.
          const others = await adapter.findMany<Client>({
            model: "oauthClient",
            where: [{ field: "softwareId", value: project }],
          });
          if (others.some((other) => other.userId !== user.id))
            throw new APIError("CONFLICT", {
              message:
                "Someone else has an app for that project. Duplicate the project to get your own ID.",
            });
          const now = new Date();
          const clientId = crypto.randomUUID();
          await adapter.create({
            model: "oauthClient",
            data: {
              clientId,
              name: c.body.name.trim(),
              userId: user.id,
              softwareId: project,
              redirectUris: readRedirects(c.body.redirects),
              scopes: [...APP_SCOPES],
              grantTypes: ["authorization_code", "refresh_token"],
              responseTypes: ["code"],
              // Its code runs in people's browsers, so it can't keep a secret. PKCE stands in.
              tokenEndpointAuthMethod: "none",
              requirePKCE: true,
              skipConsent: false,
              disabled: false,
              createdAt: now,
              updatedAt: now,
            },
          });
          return c.json({ clientId });
        },
      ),
      /** The project can't change: people agreed to share what they saved in that one. */
      updateApp: createAuthEndpoint(
        "/apps/update",
        {
          method: "POST",
          body: details.extend({ clientId: z.string() }),
          use: [freshSessionMiddleware],
        },
        async (c) => {
          const client = await ownApp(c, c.body.clientId, c.context.session.user.id);
          const problem = problemWith(c.body);
          if (problem) throw new APIError("BAD_REQUEST", { message: problem });
          await c.context.adapter.update({
            model: "oauthClient",
            where: [{ field: "id", value: client.id }],
            update: {
              name: c.body.name.trim(),
              redirectUris: readRedirects(c.body.redirects),
              updatedAt: new Date(),
            },
          });
          return c.json({ ok: true });
        },
      ),
      deleteApp: createAuthEndpoint(
        "/apps/delete",
        { method: "POST", body: z.object({ clientId: z.string() }), use: [sessionMiddleware] },
        async (c) => {
          const client = await ownApp(c, c.body.clientId, c.context.session.user.id);
          await forget(c, [{ field: "clientId", value: client.clientId }]);
          await c.context.adapter.delete({
            model: "oauthClient",
            where: [{ field: "id", value: client.id }],
          });
          return c.json({ ok: true });
        },
      ),
      disconnectApp: createAuthEndpoint(
        "/apps/disconnect",
        { method: "POST", body: z.object({ clientId: z.string() }), use: [sessionMiddleware] },
        async (c) => {
          await forget(c, pair(c.body.clientId, c.context.session.user.id));
          return c.json({ ok: true });
        },
      ),
      /** For the Account page: the apps someone made, and the ones they signed in to. */
      listApps: createAuthEndpoint.serverOnly(
        { method: "GET", use: [sessionMiddleware] },
        async (c) => {
          const { user } = c.context.session;
          const { adapter } = c.context;
          const mine = await adapter.findMany<Client>({
            model: "oauthClient",
            where: [{ field: "userId", value: user.id }],
          });
          const consents = await adapter.findMany<Consent>({
            model: "oauthConsent",
            where: [{ field: "userId", value: user.id }],
          });
          const connected = await Promise.all(
            consents.map(async ({ clientId, scopes, createdAt }) => {
              const client = await findClient(c, clientId);
              return {
                clientId,
                name: client?.name ?? "Unknown app",
                maker: await makerOf(c, client),
                cloud: scopes.includes("cloud"),
                since: new Date(createdAt).toISOString(),
              };
            }),
          );
          return {
            mine: mine.map((app) => ({
              clientId: app.clientId,
              name: app.name,
              project: app.softwareId ?? "",
              redirects: app.redirectUris,
            })),
            connected,
          };
        },
      ),
      /** For the consent page. Null when the link was changed or is over ten minutes old. */
      describeRequest: createAuthEndpoint.serverOnly(
        { method: "GET", query: z.object({ request: z.string() }) },
        async (c) => {
          const { request } = c.query;
          if (!(await verifyOAuthQueryParams(request, c.context.secret))) return null;
          const params = new URLSearchParams(request);
          const client = await findClient(c, params.get("client_id") ?? "");
          const redirect = params.get("redirect_uri") ?? "";
          if (!client || client.disabled || !client.redirectUris.includes(redirect)) return null;
          return {
            name: client.name,
            // Where the person goes back to, not a site the app says is its own.
            site: redirectHost(redirect),
            maker: await makerOf(c, client),
            scopes: (params.get("scope") ?? "").split(" ").filter(Boolean),
          };
        },
      ),
      appUser: createAuthEndpoint("/apps/me", { method: "GET" }, async (c) => {
        const authorization = c.headers?.get("authorization") ?? "";
        const token = /^bearer (.+)$/i.exec(authorization)?.[1]?.trim();
        const { client, user, scopes } = await readToken(c, token);
        if (!scopes.includes("profile"))
          throw new APIError("FORBIDDEN", {
            error: "insufficient_scope",
            message: "This app didn't ask for the profile.",
          });
        // Never the name or email: anyone can make an app, and people can be 13.
        return c.json({
          id: await idInApp(c.context.secret, client.clientId, user.id),
          username: user.username ?? "",
        });
      }),
      /** The studio's server asks this about a token before it opens anyone's cloud variables. */
      checkAppToken: createAuthEndpoint(
        "/apps/check",
        { method: "POST", body: z.object({ token: z.string() }) },
        async (c) => {
          const given = c.headers?.get("x-sprocket-apps-secret") ?? "";
          if (!given || !(await sameSecret(given, secret)))
            throw new APIError("NOT_FOUND", { message: "Nothing here." });
          const { client, user, scopes } = await readToken(c, c.body.token);
          return c.json({
            userId: user.id,
            project: scopes.includes("cloud") ? client.softwareId : null,
          });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
};

async function makerOf(c: Ctx, client: Client | null) {
  if (!client?.userId) return null;
  const maker = (await c.context.internalAdapter.findUserById(client.userId)) as User | null;
  return maker?.username ?? null;
}
