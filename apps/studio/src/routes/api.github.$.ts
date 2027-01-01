import { createFileRoute } from "@tanstack/react-router";
import { serveGitHub } from "../github/serve.ts";

const serve = ({ request, params }: { request: Request; params: { _splat?: string } }) =>
  serveGitHub(request, params._splat ?? "");

// GitHub for Source Control: connecting, repos, and git's protocol (ADR 0064).
export const Route = createFileRoute("/api/github/$")({
  server: { handlers: { GET: serve, POST: serve, DELETE: serve } },
});
