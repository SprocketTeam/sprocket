import { createFileRoute } from "@tanstack/react-router";
import { and, db, eq, sql } from "void/db";
import { account, user } from "../../db/schema.ts";
import { postOnly } from "#lib/server/postOnly.ts";

// Sign In's first step: whether an email goes on to its password or to making an account.
// Signing up already says when an email is taken, so this tells no one more than that.
async function answer(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  const email =
    body && typeof body === "object" && "email" in body && typeof body.email === "string"
      ? body.email.trim().toLowerCase()
      : "";
  if (!email || email.length > 320)
    return Response.json({ error: "Enter an email address." }, { status: 400 });
  const [found] = await db
    .select({ id: user.id, password: account.id })
    .from(user)
    .leftJoin(account, and(eq(account.userId, user.id), eq(account.providerId, "credential")))
    .where(eq(sql`lower(${user.email})`, email))
    .limit(1);
  return Response.json(
    { exists: !!found, password: !!found?.password },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export const Route = createFileRoute("/api/account/email")({
  server: { handlers: postOnly(answer) },
});
