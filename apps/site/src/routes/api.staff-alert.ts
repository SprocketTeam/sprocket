import { createFileRoute } from "@tanstack/react-router";
import { emailStaff } from "#lib/server/emailStaff.ts";
import { postOnly } from "#lib/server/postOnly.ts";
import { alertMail, readAlert } from "#lib/server/staffAlert.ts";
import { fromStudioServer } from "#lib/server/studio.ts";

const reply = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// Tells staff about reports of a shared project (ADR 0085). Only the studio's server may ask.
async function answer(request: Request): Promise<Response> {
  if (!fromStudioServer(request)) return reply({ error: "Nothing here." }, 404);
  const alert = readAlert(await request.json().catch(() => null));
  if (!alert) return reply({ error: "Send what was reported." }, 400);
  const { sent, failed } = await emailStaff(
    alertMail(alert, new URL(request.url).origin),
    "reports",
  );
  // One that got through is enough: trying again would send it twice.
  return failed ? reply({ error: "No email was sent." }, 503) : reply({ sent });
}

export const Route = createFileRoute("/api/staff-alert")({
  server: { handlers: postOnly(answer) },
});
