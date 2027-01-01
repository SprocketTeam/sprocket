import { createFileRoute } from "@tanstack/react-router";

// An address people guess for copying a project, which starts on its preview.
export const Route = createFileRoute("/copy")({
  server: {
    handlers: {
      GET: ({ request }) =>
        new Response(null, {
          status: 302,
          headers: { Location: `/preview${new URL(request.url).search}` },
        }),
    },
  },
});
