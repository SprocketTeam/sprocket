import { DOMAIN } from "@sprocket/course";
import { publicTextProblem } from "@sprocket/safety/text";
import { readProfile } from "../profile/profile.ts";
import { OFFICIAL } from "./follows.ts";
import { looksOfficial } from "./usernames.ts";

interface Named {
  id: string;
  name: string;
  ageGroup: string | null;
  profile: string | null;
  badge: string | null;
}

/** Why other people can't be shown this name, or nothing. */
export function nameProblem(name: string, badge: string | null): string | undefined {
  if (!name.trim()) return "Add a name first.";
  if (badge !== "team" && looksOfficial(name))
    return "Your name can't look like one of Sprocket's.";
  return publicTextProblem(name, "Your name", DOMAIN);
}

export function parsedProfile(json: string | null): unknown {
  try {
    return json ? JSON.parse(json) : null;
  } catch {
    return null;
  }
}

/**
 * The name that other people see, or null. Worked out each time it's shown, because a name can
 * change after it was allowed, and only an account that's known to be 18 or older has one.
 */
export function publicName({ id, name, ageGroup, profile, badge }: Named): string | null {
  if (id === OFFICIAL) return name || null;
  if (ageGroup !== "adult" || !readProfile(parsedProfile(profile)).named) return null;
  return nameProblem(name, badge) ? null : name.trim();
}
