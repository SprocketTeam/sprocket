import { createFileRoute } from "@tanstack/react-router";
import { serveEverything } from "../account/everything.ts";

export const Route = createFileRoute("/api/account/everything")({
  server: { handlers: { GET: ({ request }) => serveEverything(request) } },
});
