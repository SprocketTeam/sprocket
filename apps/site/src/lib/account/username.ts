// The rules for usernames, for the forms and the server. Anyone in a room can see one.

export const MIN_USERNAME = 3;
/** Also the longest name a room shows. */
export const MAX_USERNAME = 16;

/** Keeps the capitals. The database compares usernames without them. */
export const tidyUsername = (typed: string) => typed.trim().replace(/^@/, "");

export const sameUsername = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** What's wrong with a username, or nothing. Whether it's taken or allowed is up to the server. */
export function usernameProblem(typed: string): string | undefined {
  const name = tidyUsername(typed);
  if (name.length < MIN_USERNAME || name.length > MAX_USERNAME)
    return `A username has ${MIN_USERNAME} to ${MAX_USERNAME} characters.`;
  if (!/^[a-z0-9_]+$/i.test(name)) return "Use only letters, numbers, and underscores.";
  if (!/[a-z]/i.test(name)) return "Use at least one letter.";
}
