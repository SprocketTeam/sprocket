// First: a library under passkeys needs it, and the build puts the library's own import too late.
import "reflect-metadata";
import handler from "@tanstack/react-start/server-entry";
import errorPage from "./error.html?raw";
import { corsHeaders } from "#lib/server/cors.ts";
import { withoutFraming } from "#lib/server/framing.ts";
import { toForum } from "#lib/server/forum.ts";
import { dropEndedShares } from "#lib/server/endedDaily.ts";
import { coursesOpen, sendCourseNotices } from "#lib/server/courses.ts";
import { canEmail, sendEmail } from "#lib/server/email.ts";
import { db } from "void/db";
import { inviteWaiting } from "#lib/server/waitlist.ts";
import { logError } from "#lib/logError.ts";
import { siteOrigin } from "#lib/server/settings.ts";
import { managedAccounts, unusedAccounts } from "#lib/server/unusedDaily.ts";
import { STATUS_HEADER } from "#lib/pageError.ts";

// For `crons/cleanup.ts`, which is built apart from the app.
Object.assign(globalThis, {
  sprocketInviteWaiting: inviteWaiting,
  sprocketDropEndedShares: dropEndedShares,
  sprocketUnusedAccounts: unusedAccounts,
  sprocketManagedAccounts: managedAccounts,
  sprocketCourseNotices: async () =>
    coursesOpen() && canEmail() ? sendCourseNotices(db, sendEmail, siteOrigin()) : 0,
});

const broken = () =>
  new Response(errorPage, {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });

async function serve(request: Request, rest: unknown[]): Promise<Response> {
  const { pathname } = new URL(request.url);
  const page =
    !pathname.startsWith("/api/") && !!request.headers.get("accept")?.includes("text/html");
  try {
    const response = await (handler.fetch as (...a: unknown[]) => Promise<Response>)(
      request,
      ...rest,
    );
    // h3 answers an error nothing caught with JSON.
    const json = response.headers.get("content-type")?.includes("application/json");
    if (response.status >= 500 && json && page) return broken();
    const status = Number(response.headers.get(STATUS_HEADER));
    if (!status) return response;
    const headers = new Headers(response.headers);
    headers.delete(STATUS_HEADER);
    return new Response(response.body, { status, headers });
  } catch (error) {
    const { message, id } = logError(error, pathname);
    return page ? broken() : Response.json({ error: message, id }, { status: 500 });
  }
}

export default {
  async fetch(request: Request, ...rest: unknown[]) {
    const forum = toForum(request);
    if (forum) return forum;
    const cors = corsHeaders(request);
    if (cors && request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: cors });
    const response = withoutFraming(await serve(request, rest));
    if (!cors) return response;
    const copy = new Response(response.body, response);
    for (const [name, value] of Object.entries(cors)) copy.headers.set(name, value);
    return copy;
  },
};
