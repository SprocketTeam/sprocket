interface Named {
  name: string;
  username?: string | null;
}

/** What an account shows as: its name, or the username when it has no name (ADR 0074). */
export const accountName = ({ name, username }: Named): string => name || username || "Account";

/** The line under it, when that says something more. Never the email. */
export const accountDetail = ({ name, username }: Named): string | null =>
  name && username ? `@${username}` : null;
