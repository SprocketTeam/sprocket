import { FieldError } from "@sprocket/ui/chrome/field";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { ProfilePicture } from "#lib/profile/ProfilePicture.tsx";
import type { Listed } from "#lib/server/follows.ts";
import { PersonBadge } from "@sprocket/ui/chrome/person-badge";
import { PersonLink } from "./PersonLink.tsx";
import { usePerson } from "./usePerson.ts";

export function PeopleList({
  people,
  action,
}: {
  people: Listed[];
  /** What the button on each row does, on your own lists. */
  action?: "remove" | "unfollow";
}) {
  const { change, busy, problem } = usePerson();
  return (
    <>
      <FieldError className="text-sm">{problem}</FieldError>
      <ul className="divide-y rounded-xl bg-card">
        {people.map(({ username, color, badge, friends, online }) => (
          <li key={username} className="flex items-center gap-3 px-4 py-2.5">
            <PersonLink username={username} picture>
              <ProfilePicture
                username={username}
                color={color}
                online={online}
                className="size-8 text-sm"
                dotClassName="ring-card"
              />
            </PersonLink>
            <span className="flex min-w-0 items-center gap-1 text-sm">
              <PersonLink username={username} className="link-quiet min-w-0 truncate" />
              <PersonBadge badge={badge} />
            </span>
            {friends && <Badge variant="secondary">Friends</Badge>}
            {action && (
              <Button
                variant="ghost"
                className="ml-auto"
                disabled={busy}
                aria-label={`${action === "remove" ? "Remove" : "Unfollow"} ${username}`}
                onClick={() => void change(action, username)}
              >
                {action === "remove" ? "Remove" : "Unfollow"}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
