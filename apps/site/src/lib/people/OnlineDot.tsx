import { AvatarBadge } from "@sprocket/ui/chrome/avatar";
import { cn } from "@sprocket/ui/lib/utils";

/** Inside an `Avatar`. The ring is the color of what's behind it. */
export function OnlineDot({ className }: { className?: string }) {
  return <AvatarBadge role="img" aria-label="Online" className={cn("bg-success", className)} />;
}
