import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { tidyUsername } from "#lib/account/username.ts";
import { emailStaff } from "#lib/server/emailStaff.ts";
import { getRequest } from "#lib/server/page.ts";
import { reportProfile } from "#lib/server/profileReports.ts";
import { sessionOf } from "#lib/server/session.ts";
import { profileMail } from "#lib/server/staffAlert.ts";

export const reportPerson = createServerFn({ method: "POST" })
  .validator((data: { username: string; reason: string }): unknown => data)
  .handler(async ({ data }): Promise<{ problem?: string }> => {
    const request = getRequest();
    const me = (await sessionOf(request))?.user.id;
    if (!me) return { problem: "Sign in first." };
    const { username, reason } = (data ?? {}) as Record<string, unknown>;
    const { origin } = new URL(request.url);
    return {
      problem: await reportProfile(
        { db, tellStaff: (alert) => emailStaff(profileMail(alert, origin), "reports") },
        me,
        typeof username === "string" ? tidyUsername(username) : "",
        reason,
      ),
    };
  });
