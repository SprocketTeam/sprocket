import type { BetterAuthPlugin } from "better-auth";
import { createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { challengeOf } from "./pkce.ts";

// The desktop app signs in through the system browser (ADR 0034). The app keeps a random verifier
// and opens `/signin?desktop=<sha256(verifier)>`; once the browser is signed in it approves that
// challenge, and the app, polling with the verifier, gets its own session. Only the app knows the
// verifier, so a stolen link or a code from someone else's browser can't sign it in.

const TTL = 10 * 60 * 1000;
const key = (challenge: string) => `desktop-signin:${challenge}`;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER = /^[A-Za-z0-9_-]{43,128}$/;

const field = (body: unknown, name: string, pattern: RegExp) => {
  const value = (body as Record<string, unknown> | null)?.[name];
  return typeof value === "string" && pattern.test(value) ? value : null;
};

export const desktopSignIn = () =>
  ({
    id: "desktop-sign-in",
    endpoints: {
      approveDesktopSignIn: createAuthEndpoint(
        "/desktop/approve",
        { method: "POST", use: [sessionMiddleware] },
        async (c) => {
          const challenge = field(c.body, "challenge", CHALLENGE);
          if (!challenge) throw c.error("BAD_REQUEST", { message: "Bad sign-in link." });
          const { user } = c.context.session;
          await c.context.internalAdapter.createVerificationValue({
            identifier: key(challenge),
            value: user.id,
            expiresAt: new Date(Date.now() + TTL),
          });
          return c.json({ ok: true });
        },
      ),
      exchangeDesktopSignIn: createAuthEndpoint(
        "/desktop/exchange",
        { method: "POST" },
        async (c) => {
          const verifier = field(c.body, "verifier", VERIFIER);
          if (!verifier) throw c.error("BAD_REQUEST", { message: "Bad sign-in request." });
          const challenge = await challengeOf(verifier);
          const approved = await c.context.internalAdapter.consumeVerificationValue(key(challenge));
          // Expired approvals come back empty too; the app gives up on its own after a while.
          if (!approved) return c.json({ status: "pending" as const });
          const user = await c.context.internalAdapter.findUserById(approved.value);
          if (!user) throw c.error("BAD_REQUEST", { message: "That account is gone." });
          const session = await c.context.internalAdapter.createSession(user.id);
          // The bearer plugin turns this cookie into the `set-auth-token` header the app keeps;
          // in desktop dev the page shares the server's origin, so the cookie signs it in there too.
          await setSessionCookie(c, { session, user });
          return c.json({ status: "done" as const });
        },
      ),
    },
  }) satisfies BetterAuthPlugin;
