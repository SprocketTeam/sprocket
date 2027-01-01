import { RiShieldStarFill, RiVerifiedBadgeFill } from "@remixicon/react";
import { BADGES, type Badge } from "../lib/badges.ts";
import { cn } from "@sprocket/ui/lib/utils";
import { Hint } from "./hint.tsx";

const LOOKS = {
  team: { Icon: RiShieldStarFill, color: "text-primary" },
  verified: { Icon: RiVerifiedBadgeFill, color: "text-info" },
};

/** Goes right after someone's username. */
export function PersonBadge({
  badge,
  hint = true,
  className,
}: {
  badge: Badge | null | undefined;
  /** Off where the row around it has a hint of its own. */
  hint?: boolean;
  /** Its size, when it isn't beside small text. */
  className?: string;
}) {
  if (!badge) return null;
  const { Icon, color } = LOOKS[badge];
  const { name } = BADGES.find(({ id }) => id === badge)!;
  return (
    <Hint label={hint && name}>
      <span
        role="img"
        aria-label={name}
        className={cn("inline-flex size-3.5 shrink-0", color, className)}
      >
        <Icon aria-hidden="true" className="size-full" />
      </span>
    </Hint>
  );
}
