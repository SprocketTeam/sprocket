import { createHoverCardController, HoverCardTrigger } from "@sprocket/ui/chrome/hover-card";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

/** One card for every name on the page, which `PersonCard` shows. */
export const personCards = createHoverCardController<string>();

/**
 * Goes to someone's profile, with their card on hover and focus. Only for someone whose profile
 * other people can see: anyone else's name is plain text.
 */
export function PersonLink({
  username,
  className = "link-quiet font-medium",
  picture = false,
  onClick,
  children = username,
}: {
  username: string;
  className?: string;
  /** Around their picture, beside a link with their name: only the pointer finds this one. */
  picture?: boolean;
  onClick?: () => void;
  children?: ReactNode;
}) {
  return (
    <HoverCardTrigger
      controller={personCards}
      payload={username}
      render={
        <Link
          to="/@{$username}"
          params={{ username }}
          {...(picture && { tabIndex: -1, "aria-hidden": true })}
        />
      }
      className={picture ? "shrink-0 rounded-full" : className}
      onClick={onClick}
    >
      {children}
    </HoverCardTrigger>
  );
}
