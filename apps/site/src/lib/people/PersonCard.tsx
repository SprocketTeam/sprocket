import { Badge } from "@sprocket/ui/chrome/badge";
import { HoverCard, HoverCardContent } from "@sprocket/ui/chrome/hover-card";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { monthOf } from "#lib/profile/monthOf.ts";
import { ProfilePicture } from "#lib/profile/ProfilePicture.tsx";
import { personCard, type Person } from "./card.ts";
import { PersonBadge } from "@sprocket/ui/chrome/person-badge";
import { personCards } from "./PersonLink.tsx";

/** Shows someone's card over their name, wherever a `PersonLink` is. Once on each page. */
export function PersonCard() {
  const router = useRouter();
  const leaving = useRouterState({ select: (state) => state.status === "pending" });
  // The page someone goes to has no name for the card to stay beside.
  useEffect(() => router.subscribe("onBeforeNavigate", () => void personCards.close()), [router]);
  return (
    <HoverCard
      controller={personCards}
      delay={400}
      disabled={leaving}
      onOpenChange={(open, details) => {
        const link = details.event?.target;
        if (open && link instanceof Node && !link.isConnected) details.cancel();
      }}
    >
      {/* Its box shows with what's in it, so nobody sees it empty. */}
      <HoverCardContent<string>
        align="start"
        sideOffset={6}
        className="w-72 p-4 text-sm not-has-data-person:invisible"
      >
        {({ payload }) => payload && <Card key={payload} username={payload} />}
      </HoverCardContent>
    </HoverCard>
  );
}

function Card({ username }: { username: string }) {
  const [person, setPerson] = useState<Person>();
  useEffect(() => {
    let live = true;
    personCard(username).then(
      (found) => {
        if (!live) return;
        if (found) setPerson(found);
        else personCards.close();
      },
      () => live && personCards.close(),
    );
    return () => {
      live = false;
    };
  }, [username]);

  if (!person) return null;
  const { counts, relation, bio } = person;
  const standing = relation?.blocked
    ? "Blocked"
    : relation?.friends
      ? "Friends"
      : relation?.followsYou
        ? "Follows you"
        : undefined;
  return (
    <div data-person="" className="grid gap-3">
      <div className="flex items-center gap-3">
        <ProfilePicture
          username={person.username}
          color={person.color}
          online={relation?.online}
          className="size-12 text-xl"
          dotClassName="ring-popover"
        />
        <div className="grid min-w-0 gap-0.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium wrap-anywhere">
            <span className="inline-flex items-center gap-1">
              {person.name ?? person.username}
              <PersonBadge badge={person.badge} />
            </span>
            {standing && <Badge variant="secondary">{standing}</Badge>}
          </p>
          {person.name && <p className="text-xs text-muted-fg">@{person.username}</p>}
          <p className="text-xs text-muted-fg">Joined {monthOf(person.joined)}</p>
        </div>
      </div>
      {bio && <p className="wrap-anywhere">{bio}</p>}
      {counts && (
        <p className="flex gap-4 text-xs text-muted-fg">
          <span>
            <span className="font-medium text-fg tabular-nums">{counts.followers}</span>{" "}
            {counts.followers === 1 ? "follower" : "followers"}
          </span>
          <span>
            <span className="font-medium text-fg tabular-nums">{counts.following}</span> following
          </span>
        </p>
      )}
    </div>
  );
}
