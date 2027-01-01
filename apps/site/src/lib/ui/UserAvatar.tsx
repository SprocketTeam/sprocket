import { Avatar, AvatarFallback, AvatarImage } from "@sprocket/ui/chrome/avatar";
import { OnlineDot } from "#lib/people/OnlineDot.tsx";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("") || "?";

export function UserAvatar({
  name,
  image,
  online = false,
  className,
  dotClassName,
}: {
  name: string;
  image?: string | null;
  online?: boolean;
  className?: string;
  dotClassName?: string;
}) {
  return (
    <Avatar className={className}>
      {image && <AvatarImage src={image} alt="" referrerPolicy="no-referrer" />}
      <AvatarFallback className="bg-secondary text-[0.6875rem] font-medium text-fg">
        {initials(name)}
      </AvatarFallback>
      {online && <OnlineDot className={dotClassName} />}
    </Avatar>
  );
}
