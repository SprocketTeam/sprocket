import { createFileRoute } from "@tanstack/react-router";
import { DOMAIN } from "@sprocket/course";
import { cleanLine, publicTextProblem } from "@sprocket/safety/text";
import { readProfile } from "#lib/profile/profile.ts";
import { nameProblem } from "#lib/server/publicName.ts";
import { profileOf, saveBio, saveProfile } from "#lib/server/profile.ts";
import { sessionOf } from "#lib/server/session.ts";
import { postOnly } from "#lib/server/postOnly.ts";

const fail = (error: string, status: number) => Response.json({ error }, { status });

async function answer(request: Request): Promise<Response> {
  const session = await sessionOf(request);
  if (!session) return fail("Sign in first.", 401);
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return fail("Send JSON.", 400);
  const now = await profileOf(session.user.id);
  if (!now) return fail("Pick a username first.", 400);
  const next = readProfile({
    color: now.color,
    bio: now.bio,
    shown: now.shown,
    projects: now.projects,
    named: now.named,
    ...body,
  });
  if ((now.teen || now.hidden) && next.bio) return fail("Your account can't have a bio.", 403);
  if (now.hidden && next.shown) return fail("Your account can't have a public profile.", 403);
  if (next.named && !now.adult) return fail("Only people 18 or older can show their name.", 403);
  const wrongName = next.named && nameProblem(session.user.name, now.badge);
  if (wrongName) return fail(wrongName, 400);
  const bio = cleanLine(next.bio);
  const changes = "bio" in body && !now.teen && !now.hidden;
  const problem =
    changes && bio !== now.bio ? publicTextProblem(bio, "Your bio", DOMAIN) : undefined;
  if (problem) return fail(problem, 400);
  await saveProfile(session.user.id, next);
  const status = changes ? await saveBio(session.user.id, bio, now.bio) : "approved";
  return Response.json(
    { ok: true, waiting: status === "waiting" },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export const Route = createFileRoute("/api/account/profile")({
  server: { handlers: postOnly(answer) },
});
