import { env } from "cloudflare:workers";
import { db, eq } from "void/db";
import { githubConnection } from "../../db/schema.ts";
import { siteAccount, signedIn, siteOrigin, SiteUnreachable } from "../account/session.ts";
import { bump } from "../cloud/budget.ts";
import { readKey } from "./seal.ts";
import { createGitHub, type GitHubConfig } from "./server.ts";

const HOUR = 60 * 60 * 1000;

function config(): GitHubConfig | undefined {
  const read = (name: string) => {
    const value = env[name];
    return typeof value === "string" && value ? value : undefined;
  };
  const clientId = read("GITHUB_APP_CLIENT_ID");
  const clientSecret = read("GITHUB_APP_CLIENT_SECRET");
  const slug = read("GITHUB_APP_SLUG");
  const secretKey = read("GITHUB_APP_TOKEN_KEY");
  if (!clientId || !clientSecret || !slug || !secretKey) return undefined;
  const key = readKey(secretKey);
  if (!key) {
    console.error("GITHUB_APP_TOKEN_KEY must be 32 bytes in base64, so GitHub is off.");
    return undefined;
  }
  return { clientId, clientSecret, slug, key };
}

const github = () =>
  createGitHub({
    config: config(),
    fetch: (...args) => fetch(...args),
    userOf: async (request) => {
      // GitHub's own accounts start at 13.
      if ((await siteAccount(request)).child) return null;
      return (await signedIn(request))?.userId ?? null;
    },
    signInUrl: (next) => `${siteOrigin()}/signin?next=${encodeURIComponent(next)}`,
    overLimit: async (key, limit) => (await bump(key, Math.floor(Date.now() / HOUR))) > limit,
    connections: {
      get: async (userId) =>
        (await db.select().from(githubConnection).where(eq(githubConnection.userId, userId)))[0],
      set: async (userId, connection) => {
        const values = { ...connection, updatedAt: new Date() };
        await db
          .insert(githubConnection)
          .values({ userId, ...values })
          .onConflictDoUpdate({ target: githubConnection.userId, set: values });
      },
      delete: async (userId) => {
        await db.delete(githubConnection).where(eq(githubConnection.userId, userId));
      },
    },
  });

export async function serveGitHub(request: Request, path: string): Promise<Response> {
  try {
    return await github().serve(request, path);
  } catch (error) {
    if (!(error instanceof SiteUnreachable)) throw error;
    return Response.json({ error: error.message }, { status: 503 });
  }
}

/** Deleting an account takes its GitHub connection with it. */
export const forgetGitHub = (userId: string) => github().forget(userId);
