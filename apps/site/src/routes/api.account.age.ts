import { createFileRoute } from "@tanstack/react-router";
import { ageCookie, answerFor, birthMonth, readAgeCookie } from "#lib/server/age.ts";
import { authSecret } from "#lib/server/auth.ts";
import { postOnly } from "#lib/server/postOnly.ts";

async function answer(request: Request): Promise<Response> {
  const now = Date.now();
  const secret = authSecret();
  // A recent "teen" or "under 13" answer stands, so going back to pick another year doesn't change it.
  const earlier = (await readAgeCookie(secret, request.headers.get("cookie"), now))?.verdict;
  if (earlier === "under") return Response.json({ age: earlier }, { status: 403 });
  if (earlier === "teen") return Response.json({ age: earlier });
  const today = new Date(now);
  const born = birthMonth(await request.json().catch(() => null), today);
  if (!born) return Response.json({ error: "Enter a month and year." }, { status: 400 });
  const answer = answerFor(born.year, born.month, today);
  const { verdict } = answer;
  const secure = new URL(request.url).protocol === "https:";
  return Response.json(
    { age: verdict },
    {
      status: verdict === "under" ? 403 : 200,
      headers: {
        "Set-Cookie": await ageCookie(secret, answer, now, secure),
        "Cache-Control": "no-store",
      },
    },
  );
}

export const Route = createFileRoute("/api/account/age")({
  server: { handlers: postOnly(answer) },
});
