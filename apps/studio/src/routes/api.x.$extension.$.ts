import { createFileRoute } from "@tanstack/react-router";
import { serveExtension } from "../extensions/serve.ts";

const serve = ({
  request,
  params,
}: {
  request: Request;
  params: { extension: string; _splat?: string };
}) => serveExtension(request, params.extension, params._splat ?? "");

export const Route = createFileRoute("/api/x/$extension/$")({
  server: { handlers: { GET: serve, POST: serve, PUT: serve, DELETE: serve } },
});
