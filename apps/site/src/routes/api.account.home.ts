import { createFileRoute } from "@tanstack/react-router";
import { readHome } from "#lib/dashboard/home.ts";
import { homeOf, saveHome } from "#lib/server/home.ts";
import { sessionOf } from "#lib/server/session.ts";
import { postOnly } from "#lib/server/postOnly.ts";

/** Changes the start page, Home's sections, or both. */
async function answer(request: Request): Promise<Response> {
  const session = await sessionOf(request);
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object")
    return Response.json({ error: "Send JSON." }, { status: 400 });
  const { id } = session.user;
  const home = readHome({ ...(await homeOf(id)), ...body });
  await saveHome(id, home);
  return Response.json(home, { headers: { "Cache-Control": "no-store" } });
}

export const Route = createFileRoute("/api/account/home")({
  server: { handlers: postOnly(answer) },
});
