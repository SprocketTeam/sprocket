/** What a username is for, which decides who can be found. */
export type UsernameScope =
  | { for: "team" | "team-owner" | "organization" | "organization-team"; id: string }
  | { for: "new-staff" | "user"; id?: undefined };

const OF_ONE = ["team", "team-owner", "organization", "organization-team"] as const;
const OF_STAFF = ["new-staff", "user"] as const;

export function readScope(value: unknown): UsernameScope | null {
  const { for: what, id } = (value && typeof value === "object" ? value : {}) as Record<
    string,
    unknown
  >;
  const staff = OF_STAFF.find((one) => one === what);
  if (staff) return { for: staff };
  const one = OF_ONE.find((one) => one === what);
  return one && typeof id === "string" ? { for: one, id } : null;
}
