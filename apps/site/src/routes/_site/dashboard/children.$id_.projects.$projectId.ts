import { createFileRoute } from "@tanstack/react-router";
import { isAPIError } from "better-auth/api";
import { auth } from "#lib/server/auth.ts";
import { childFile } from "#lib/server/children.ts";

// A child's project file, for the parent who manages the account (ADR 0082).
async function answer(request: Request, id: string, projectId: string): Promise<Response> {
  const child = await auth()
    .api.getChild({ headers: request.headers, query: { id } })
    .catch((error: unknown) => {
      if (isAPIError(error)) return null;
      throw error;
    });
  if (!child)
    return new Response("That project isn't here.", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  return childFile(child.id, projectId);
}

export const Route = createFileRoute("/_site/dashboard/children/$id_/projects/$projectId")({
  server: {
    handlers: { GET: ({ request, params }) => answer(request, params.id, params.projectId) },
  },
});
