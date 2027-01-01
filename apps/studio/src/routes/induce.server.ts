import { createFileRoute } from "@tanstack/react-router";
import { serverErrorResponse } from "../serverError.ts";

export const Route = createFileRoute("/induce/server")({
  server: { handlers: { GET: ({ request }) => serverErrorResponse(request) } },
});
