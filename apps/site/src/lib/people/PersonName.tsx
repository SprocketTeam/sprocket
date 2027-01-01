import type { Badge } from "@sprocket/ui/lib/badges";
import { PersonLabel } from "@sprocket/ui/chrome/person-label";
import { cn } from "@sprocket/ui/lib/utils";
import type { ReactNode } from "react";
import { PersonLink } from "./PersonLink.tsx";

/** Someone's username and badge, with a link to their profile when other people can see it. */
export function PersonName({
  username,
  badge,
  link = true,
  after,
  className = "font-medium",
  onClick,
}: {
  username: string;
  badge: Badge | null | undefined;
  /** Off for a hidden profile. */
  link?: boolean;
  after?: ReactNode;
  /** The name's look. */
  className?: string;
  onClick?: () => void;
}) {
  return (
    <PersonLabel badge={badge} after={after}>
      {link ? (
        <PersonLink username={username} className={cn("link-quiet", className)} onClick={onClick} />
      ) : (
        <span className={className}>{username}</span>
      )}
    </PersonLabel>
  );
}
