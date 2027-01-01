import { askStudio } from "./studio.ts";

/** Hides or shows what someone shared. False when the studio didn't do it. */
export async function tellStudio(userId: string, ban: { until: Date | null } | null) {
  const response = await askStudio(
    `ban/${encodeURIComponent(userId)}`,
    ban
      ? { method: "POST", body: JSON.stringify({ until: ban.until?.getTime() ?? null }) }
      : { method: "DELETE" },
  );
  // Not only the status: a method that a route doesn't have gets a page, with a 200.
  const answer = response?.ok ? ((await response.json().catch(() => null)) as unknown) : null;
  return !!answer && typeof answer === "object" && "ok" in answer;
}
