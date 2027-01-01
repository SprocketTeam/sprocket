import { createFileRoute } from "@tanstack/react-router";
import { isAPIError } from "better-auth/api";
import * as z from "zod";
import { auth } from "#lib/server/auth.ts";
import { childEverything, childFile } from "#lib/server/children.ts";
import { postOnly } from "#lib/server/postOnly.ts";

const asked = z.object({
  who: z.union([z.object({ id: z.string() }), z.object({ token: z.string() })]),
  project: z.string().optional(),
});

/** The parent's own account, or the link from an email. Both already let them delete the account. */
async function childOf(request: Request, who: z.infer<typeof asked>["who"]) {
  try {
    if ("id" in who)
      return await auth().api.getChild({ headers: request.headers, query: { id: who.id } });
    const link = await auth().api.openParentLink({ body: { token: who.token } });
    return link.kind === "account" ? link : null;
  } catch (error) {
    if (isAPIError(error)) return null;
    throw error;
  }
}

// Everything a child's account has, one part at a time (ADR 0082).
async function answer(request: Request): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const body = asked.safeParse(await request.json().catch(() => null));
  const child = body.success ? await childOf(request, body.data.who) : null;
  if (!body.success || !child)
    return Response.json({ error: "That account isn't here." }, { status: 404, headers });
  if (body.data.project !== undefined) return childFile(child.id, body.data.project);
  const kept = await childEverything(child.id);
  if (!kept)
    return Response.json({ error: "Couldn't reach Sprocket Studio." }, { status: 502, headers });
  const { id: _, ...account } = child;
  return Response.json({ account, ...kept }, { headers });
}

export const Route = createFileRoute("/api/children/download")({
  server: { handlers: postOnly(answer) },
});
