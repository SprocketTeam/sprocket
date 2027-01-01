import { createFileRoute } from "@tanstack/react-router";
import { forgetAccount } from "../account/forget.ts";
import { signedInOrBanned } from "../account/session.ts";

// The site calls this, with the account's own session, just before it deletes the account.
export const Route = createFileRoute("/api/account/forget")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const account = await signedInOrBanned(request).catch(() => undefined);
        if (account === undefined)
          return Response.json({ error: "Couldn't reach the account server." }, { status: 503 });
        if (!account) return Response.json({ error: "Sign in first." }, { status: 401 });
        await forgetAccount(account.userId);
        return Response.json({ ok: true });
      },
    },
  },
});
