import { createFileRoute } from "@tanstack/react-router";
import { serveReports } from "../cloud/shares.ts";

const serve = ({ request }: { request: Request }) => serveReports(request);

// Reports of shared projects, for the site's Reports page (ADR 0066).
export const Route = createFileRoute("/api/reports")({
  server: { handlers: { GET: serve, POST: serve } },
});
