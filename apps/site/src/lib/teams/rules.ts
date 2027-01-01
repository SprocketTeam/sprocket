export const MAX_TEAM_NAME = 40;

export function teamNameProblem(typed: string): string | undefined {
  const name = typed.trim();
  if (!name) return "Enter a name.";
  if (name.length > MAX_TEAM_NAME) return `Use at most ${MAX_TEAM_NAME} characters.`;
}

/** What's typed for a team's storage in MB. Null for none, and undefined when it isn't a number. */
export const reserveOf = (typed: string): number | null | undefined =>
  typed === "" ? null : /^[1-9]\d{0,5}$/.test(typed) ? Number(typed) : undefined;
