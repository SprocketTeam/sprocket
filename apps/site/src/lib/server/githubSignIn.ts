import { getOAuth2Tokens, type OAuth2Tokens } from "better-auth/oauth2";
import type { BetterAuthPlugin } from "better-auth";

const TOKEN_URL = "https://github.com/login/oauth/access_token";
const TIMEOUT_MS = 10_000;
/** How long to wait before each new try. */
const WAITS = [300, 1000, 2000];

export interface Exchange {
  code: string;
  redirectURI: string;
  codeVerifier?: string;
}

interface Keys {
  clientId: string;
  clientSecret: string;
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Trades GitHub's code for a token. GitHub often answers 429 to Cloudflare's shared addresses, and
 * Better Auth's own request has no User-Agent and gives up after one try.
 */
export async function githubToken(
  { code, redirectURI, codeVerifier }: Exchange,
  { clientId, clientSecret }: Keys,
  { send = fetch, wait = pause }: { send?: typeof fetch; wait?: typeof pause } = {},
): Promise<OAuth2Tokens | null> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectURI,
    ...(codeVerifier && { code_verifier: codeVerifier }),
  }).toString();
  for (let attempt = 0; ; attempt++) {
    const response = await send(TOKEN_URL, {
      method: "POST",
      // The secret goes to GitHub and nowhere it points to.
      redirect: "manual",
      headers: {
        accept: "application/json",
        "content-type": "application/x-www-form-urlencoded",
        "user-agent": "Sprocket",
      },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => Response.json({ error: "unreachable" }, { status: 503 }));
    const busy = response.status === 429 || response.status >= 500;
    if (busy && attempt < WAITS.length) {
      await response.body?.cancel();
      await wait(WAITS[attempt]!);
      continue;
    }
    const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (response.ok && data && typeof data.access_token === "string") return getOAuth2Tokens(data);
    console.error(
      "GitHub sign-in: no token.",
      JSON.stringify({ status: response.status, error: data?.error ?? null, tries: attempt + 1 }),
    );
    return null;
  }
}

/** Puts `githubToken` in place of Better Auth's own exchange. */
export const githubSignIn = (keys: () => Partial<Keys> | undefined) =>
  ({
    id: "github-sign-in",
    init: ({ socialProviders }) => ({
      context: {
        socialProviders: socialProviders.map((provider) => {
          const { clientId, clientSecret } = keys() ?? {};
          if (provider.id !== "github" || !clientId || !clientSecret) return provider;
          return {
            ...provider,
            validateAuthorizationCode: (exchange: Exchange) =>
              githubToken(exchange, { clientId, clientSecret }),
          };
        }),
      },
    }),
  }) satisfies BetterAuthPlugin;
