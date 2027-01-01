import { createServerFn } from "@tanstack/react-start";
import { getRequest, keepPrivate } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { viewProfile } from "#lib/server/viewProfile.ts";

const load = createServerFn()
  .validator((username: unknown) => String(username))
  .handler(async ({ data }) => {
    keepPrivate();
    const session = await sessionOf(getRequest()).catch(() => null);
    const seen = await viewProfile(data, session?.user.id ?? null);
    if (!seen) return null;
    const { username, name, color, badge, bio, joined } = seen.found;
    const { counts, relation } = seen;
    return {
      username,
      name,
      color,
      badge,
      bio,
      joined: joined.toISOString(),
      counts,
      relation,
    };
  });

export type Person = NonNullable<Awaited<ReturnType<typeof load>>>;

const KEEP = 2 * 60 * 1000;
const cards = new Map<string, { at: number; person: Promise<Person | null> }>();

/** Someone's card, kept for a while in this tab. Null when this viewer may not see their profile. */
export function personCard(username: string): Promise<Person | null> {
  const kept = cards.get(username);
  if (kept && Date.now() - kept.at < KEEP) return kept.person;
  const person = load({ data: username });
  cards.set(username, { at: Date.now(), person });
  person.catch(() => cards.delete(username));
  return person;
}

/** After following or blocking someone, which changes what their card says. */
export const forgetCards = () => cards.clear();
