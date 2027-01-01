import { DOMAIN, REPORT_REASONS, type ReportReason } from "@sprocket/course";
import { cleanLine, publicTextProblem } from "@sprocket/safety/text";

// The email to staff about reports of a shared project (ADR 0085). The studio decides when.

const LEVELS = ["new", "severe", "hidden"] as const;
export type AlertLevel = (typeof LEVELS)[number];

export interface StaffAlert {
  level: AlertLevel;
  name: string;
  reason: string;
  counts: { reason: string; count: number }[];
  views: number;
}

const reasonNamed = (id: unknown) => REPORT_REASONS.find((r) => r.id === id)?.name;
const wholeNumber = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;

/** What the studio sent, or null when it isn't an alert. */
export function readAlert(body: unknown): StaffAlert | null {
  if (!body || typeof body !== "object") return null;
  const given = body as Record<string, unknown>;
  const level = LEVELS.find((l) => l === given.level);
  const reason = reasonNamed(given.reason);
  if (!level || !reason || typeof given.name !== "string") return null;
  const counts = Object.entries(given.counts ?? {}).flatMap(([id, value]) => {
    const name = reasonNamed(id);
    const count = wholeNumber(value);
    return name && count ? [{ reason: name, count }] : [];
  });
  return { level, reason, name: given.name, counts, views: wholeNumber(given.views) };
}

const SUBJECT: Record<AlertLevel, string> = {
  new: "A shared project was reported",
  severe: "A shared project needs a look now",
  hidden: "Reports hid a shared project",
};

export function alertMail({ level, name, reason, counts, views }: StaffAlert, origin: string) {
  const total = counts.reduce((sum, { count }) => sum + count, 0);
  const line = cleanLine(name).slice(0, 200);
  // A project shared before names were checked can have a link in its name.
  const shown = publicTextProblem(line, "The name", DOMAIN) ? "(on the Reports page)" : line;
  const opened = String(views);
  return {
    subject: SUBJECT[level],
    text: `${
      level === "hidden"
        ? "Reports hid this project. Nobody can open it until staff look at it."
        : "Someone reported this project. People can still open it."
    }

Project: ${shown}
Latest reason: ${reason}
Views: ${opened}
Reports waiting: ${total}
${counts.map((c) => `- ${c.reason}: ${c.count}`).join("\n")}

${origin}/dashboard/staff/reports`,
  };
}

export interface CommentAlert {
  level: AlertLevel;
  reason: ReportReason;
}

const COMMENT_SUBJECT: Record<AlertLevel, string> = {
  new: "A comment was reported",
  severe: "A comment needs a look now",
  hidden: "Reports hid a comment",
};

/** It leaves out what the comment says, which can be someone's address and would stay in inboxes. */
export const commentMail = ({ level, reason }: CommentAlert, origin: string) => ({
  subject: COMMENT_SUBJECT[level],
  text: `${
    level === "hidden"
      ? "Reports hid this comment. Only its writer sees it until staff look at it."
      : "Someone reported this comment. People can still see it."
  }

Latest reason: ${reasonNamed(reason)}

${origin}/dashboard/staff/reports`,
});

export interface ProfileAlert {
  level: "new" | "severe";
  reason: ReportReason;
}

/** It leaves out whose profile it is, as with a comment. */
export const profileMail = ({ level, reason }: ProfileAlert, origin: string) => ({
  subject: level === "severe" ? "A profile needs a look now" : "A profile was reported",
  text: `Someone reported this profile. People can still see it.

Latest reason: ${reasonNamed(reason)}

${origin}/dashboard/staff/reports`,
});
