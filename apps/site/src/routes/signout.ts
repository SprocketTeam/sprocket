import { createFileRoute } from "@tanstack/react-router";
import { safeNext } from "#lib/account/client.ts";
import { auth } from "#lib/server/auth.ts";
import { goTo } from "#lib/server/page.ts";

// The studio links here to sign out, since the session belongs to the site. Someone with other accounts
// signed in goes on with the last one of them, unless it says `all`.
export const Route = createFileRoute("/signout")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { origin, searchParams } = new URL(request.url);
        await auth()
          .api.leaveAccount({
            headers: request.headers,
            body: { all: searchParams.has("all") },
          })
          .catch(() => {});
        return goTo(safeNext(searchParams.get("next"), origin));
      },
    },
  },
});
