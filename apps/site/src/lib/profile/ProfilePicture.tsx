import { Avatar, AvatarFallback } from "@sprocket/ui/chrome/avatar";
import { cn } from "@sprocket/ui/lib/utils";
import { OnlineDot } from "#lib/people/OnlineDot.tsx";
import { COLORS, type ProfileColor } from "./profile.ts";

export function ProfilePicture({
  username,
  color,
  online = false,
  className = "size-20 text-3xl",
  dotClassName,
}: {
  username: string;
  color: ProfileColor;
  online?: boolean;
  className?: string;
  dotClassName?: string;
}) {
  return (
    <Avatar className={cn("after:hidden", className)}>
      <AvatarFallback
        aria-hidden="true"
        className={cn(
          "font-heading text-[length:inherit] font-medium text-white uppercase",
          COLORS[color],
        )}
      >
        {username[0]}
      </AvatarFallback>
      {online && <OnlineDot className={dotClassName} />}
    </Avatar>
  );
}
