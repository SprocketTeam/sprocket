// What staff's lists can show. In the address, so a page can be sent to someone else.

/** The most that one page of a list has. */
export const PAGE_SIZE = 50;

export const USER_VIEWS = [
  { id: "all", name: "All" },
  { id: "banned", name: "Banned" },
  { id: "adults", name: "18 and Older" },
  { id: "teens", name: "13 to 17" },
  { id: "children", name: "Under 13" },
  { id: "parents", name: "Parents" },
  { id: "managed", name: "Managed" },
] as const;
export type UserView = (typeof USER_VIEWS)[number]["id"];

export const ORG_VIEWS = [
  { id: "all", name: "All" },
  { id: "pending", name: "In Review" },
  { id: "approved", name: "Approved" },
  { id: "suspended", name: "Suspended" },
] as const;
export type OrgView = (typeof ORG_VIEWS)[number]["id"];

export const SUBMISSION_VIEWS = [
  { id: "waiting", name: "Waiting" },
  { id: "approved", name: "Approved" },
  { id: "refused", name: "Refused" },
] as const;
export type SubmissionView = (typeof SUBMISSION_VIEWS)[number]["id"];

/** A list's part of the address. */
export interface ListSearch {
  view?: string;
  query?: string;
  page?: string;
}

export interface ListAsked<View extends string> {
  view: View;
  text: string;
  page: number;
}

/** The first view is the one without anything in the address. */
export function readList<View extends string>(
  views: readonly { id: View }[],
  given: unknown,
): ListAsked<View> {
  const { view, query, page } = (given && typeof given === "object" ? given : {}) as Record<
    string,
    unknown
  >;
  const number = Number(page);
  return {
    view: views.find(({ id }) => id === view)?.id ?? views[0]!.id,
    // The router reads digits in an address as a number.
    text: (typeof query === "string" || typeof query === "number" ? String(query) : "")
      .trim()
      .slice(0, 200),
    page: Number.isInteger(number) && number > 0 && number < 100_000 ? number : 1,
  };
}

export const AGE_NAMES: Record<string, string> = {
  adult: "18 or older",
  teen: "13 to 17",
  child: "Under 13",
};
