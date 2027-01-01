import { Link } from "@tanstack/react-router";
import { cn } from "@sprocket/ui/lib/utils";
import { ProfilePicture } from "#lib/profile/ProfilePicture.tsx";
import type { NotificationList } from "#lib/server/notificationList.ts";
import { PersonBadge } from "@sprocket/ui/chrome/person-badge";
import { PersonLink } from "./PersonLink.tsx";

const DID = {
  follow: "followed you",
  like: "liked",
  comment: "commented on",
  "team-invite": "invited you to join",
  "team-owner": "wants you to take over",
};

export function NotificationRows({
  items,
  className,
  onOpen,
}: {
  items: NotificationList["items"];
  className?: string;
  /** Someone followed a link in one. */
  onOpen: (item: NotificationList["items"][number]) => void;
}) {
  return (
    <ul className={cn("divide-y", className)}>
      {items.map((item) => (
        <li key={item.id} className="flex items-center gap-3 px-4 py-3 text-sm">
          <PersonLink username={item.username} picture onClick={() => onOpen(item)}>
            <ProfilePicture
              username={item.username}
              color={item.color}
              className="size-8 text-sm"
            />
          </PersonLink>
          <p className={cn("min-w-0 flex-1 wrap-anywhere", item.read && "text-muted-fg")}>
            <PersonLink
              username={item.username}
              className="link-quiet font-medium text-fg"
              onClick={() => onOpen(item)}
            />{" "}
            {item.badge && (
              <>
                <PersonBadge badge={item.badge} className="align-text-bottom" />{" "}
              </>
            )}
            {DID[item.kind]}{" "}
            {item.team &&
              (item.kind === "team-invite" ? (
                <Link
                  to="/dashboard/teams"
                  className="link-quiet font-medium text-fg"
                  onClick={() => onOpen(item)}
                >
                  {item.team.name}
                </Link>
              ) : (
                <Link
                  to="/dashboard/teams/$id"
                  params={{ id: item.team.id }}
                  className="link-quiet font-medium text-fg"
                  onClick={() => onOpen(item)}
                >
                  {item.team.name}
                </Link>
              ))}
            {item.project &&
              (item.project.id ? (
                <Link
                  to="/projects/id/$id"
                  params={{ id: item.project.id }}
                  hash={item.kind === "comment" ? "comments" : undefined}
                  className="link-quiet font-medium text-fg"
                  onClick={() => onOpen(item)}
                >
                  {item.project.name ?? "your project"}
                </Link>
              ) : (
                "a project you don't share anymore"
              ))}
          </p>
          <span className="shrink-0 text-xs text-muted-fg">{item.when}</span>
          {!item.read && (
            <span role="img" aria-label="Unread" className="size-2 rounded-full bg-info" />
          )}
        </li>
      ))}
    </ul>
  );
}
