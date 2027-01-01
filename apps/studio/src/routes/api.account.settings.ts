import { createFileRoute } from "@tanstack/react-router";
import { serveSettings } from "../account/settingsStore.ts";

const serve = ({ request }: { request: Request }) => serveSettings(request);

export const Route = createFileRoute("/api/account/settings")({
  server: { handlers: { GET: serve, POST: serve } },
});
