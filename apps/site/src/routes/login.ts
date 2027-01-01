import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/login")({
  server: {
    handlers: {
      GET: ({ request }) => {
        throw redirect({ href: `/signin${new URL(request.url).search}`, statusCode: 308 });
      },
    },
  },
});
