/**
 * The sign-in page for one more account. It says when this session began, so the page goes on after
 * they sign in, also as the same person again.
 */
export const addAccountPath = (since: Date | string) => `/signin?add=${new Date(since).getTime()}`;

export const isAdding = (add: string | null, since: Date | string) =>
  add === String(new Date(since).getTime());
