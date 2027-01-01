import { createFileRoute } from "@tanstack/react-router";
import { serveShared } from "../cloud/shares.ts";

const serve = ({ request, params }: { request: Request; params: { _splat?: string } }) =>
  serveShared(request, params._splat ?? "");

// A project shared by link, open to anyone who has it (ADR 0066).
export const Route = createFileRoute("/api/shared/$")({
  server: { handlers: { GET: serve, POST: serve, DELETE: serve, OPTIONS: serve } },
});
