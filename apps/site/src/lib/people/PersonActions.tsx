import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import type { Relation } from "#lib/server/follows.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { usePerson } from "./usePerson.ts";

/** The buttons on someone else's profile. */
export function PersonActions({
  username,
  relation,
  signedIn,
}: {
  username: string;
  /** Null when the viewer's account can't follow people. */
  relation: Relation | null;
  signedIn: boolean;
}) {
  const { change, busy, problem } = usePerson();
  if (!signedIn)
    return (
      <ButtonLink to="/signin" search={{ next: `/@${username}` }}>
        Follow
      </ButtonLink>
    );
  if (!relation) return null;
  const { following, followsYou, blocked } = relation;
  return (
    <div className="grid justify-items-end gap-2">
      <div className="flex flex-wrap gap-2">
        {blocked ? (
          <Button
            size="lg"
            variant="outline"
            disabled={busy}
            onClick={() => void change("unblock", username)}
          >
            Unblock
          </Button>
        ) : (
          <>
            <Button
              size="lg"
              variant={following ? "outline" : "default"}
              disabled={busy}
              onClick={() => void change(following ? "unfollow" : "follow", username)}
            >
              {following ? "Unfollow" : followsYou ? "Follow Back" : "Follow"}
            </Button>
            {followsYou && (
              <Button
                size="lg"
                variant="outline"
                disabled={busy}
                onClick={() => void change("remove", username)}
              >
                Remove Follower
              </Button>
            )}
            <Button
              size="lg"
              variant="ghost"
              disabled={busy}
              confirm={{
                title: `Block ${username}?`,
                description:
                  "You stop following each other, and they can't follow you or open your profile. When they're signed out, they can still see what everyone can.",
                action: "Block",
              }}
              onClick={() => void change("block", username)}
            >
              Block…
            </Button>
          </>
        )}
      </div>
      <FieldError className="text-sm">{problem}</FieldError>
    </div>
  );
}
