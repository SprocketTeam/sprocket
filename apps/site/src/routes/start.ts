import { createFileRoute } from "@tanstack/react-router";
import { toStartPage } from "#lib/server/home.ts";
import { goTo, originOf } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";

// Where signing in goes when nothing else asked for it.
export const Route = createFileRoute("/start")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await sessionOf(request);
        if (!session) return goTo("/");
        return toStartPage(session.user.id, originOf(request));
      },
    },
  },
});
