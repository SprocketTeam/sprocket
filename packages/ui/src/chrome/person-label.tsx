import { RiShieldStarFill, RiVerifiedBadgeFill } from "@remixicon/react";
import type { ReactNode } from "react";
import { BADGES, type Badge } from "../lib/badges.ts";
import { cn } from "@sprocket/ui/lib/utils";
import { Hint } from "./hint.tsx";

const LOOKS = {
  team: { Icon: RiShieldStarFill, color: "text-primary" },
  verified: { Icon: RiVerifiedBadgeFill, color: "text-info" },
};

/**
 * Someone's name with their badge, wherever a person is named. The name is the children: text, or a
 * link to their profile. The badge is sized by the text, so nothing else has to size it.
 */
export function PersonLabel({
  badge,
  hint = true,
  after,
  className,
  children,
}: {
  badge: Badge | null | undefined;
  /** Off where the row around it has a hint of its own. */
  hint?: boolean;
  /** After the badge, like "(you)". */
  after?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      data-slot="person-label"
      className={cn("inline-flex max-w-full min-w-0 items-center gap-[0.3em]", className)}
    >
      <span className="min-w-0 truncate">{children}</span>
      {badge && <PersonBadge badge={badge} hint={hint} />}
      {after && <span className="shrink-0">{after}</span>}
    </span>
  );
}

function PersonBadge({ badge, hint }: { badge: Badge; hint: boolean }) {
  const { Icon, color } = LOOKS[badge];
  const { name } = BADGES.find(({ id }) => id === badge)!;
  return (
    <Hint label={hint && name}>
      <span
        role="img"
        aria-label={name}
        className={cn("inline-flex size-[min(0.85em,1.125rem)] shrink-0", color)}
      >
        {/* Important, because buttons and menus size the icons in them. */}
        <Icon aria-hidden="true" className="size-full!" />
      </span>
    </Hint>
  );
}
