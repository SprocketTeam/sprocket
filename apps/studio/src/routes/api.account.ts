import { createFileRoute } from "@tanstack/react-router";
import { siteAccount, SiteUnreachable } from "../account/session.ts";

// Who's signed in, asked of the site (ADR 0034). The page asks here so the desktop app's bearer
// token and the browser's cookie go the same way.
export const Route = createFileRoute("/api/account")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          return Response.json(await siteAccount(request), {
            headers: { "Cache-Control": "no-store" },
          });
        } catch (error) {
          if (!(error instanceof SiteUnreachable)) throw error;
          return Response.json({ error: error.message }, { status: 503 });
        }
      },
    },
  },
});
