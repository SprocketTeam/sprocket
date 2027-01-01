import { cn } from "@sprocket/ui/lib/utils";

/** The same project always gets the same color. */
function hueOf(id: string) {
  let hash = 0;
  for (const letter of id) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0;
  return (hash % 12) * 30;
}

/** For a shared project, which has no picture. */
export function NameCover({
  id,
  name,
  className,
}: {
  id: string;
  name: string;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      style={{ backgroundColor: `oklch(0.4 0.1 ${hueOf(id)})` }}
      className={cn("grid aspect-video w-full place-items-center p-6 text-center", className)}
    >
      <span className="line-clamp-2 font-heading text-xl font-semibold tracking-tight text-balance wrap-anywhere text-white">
        {name}
      </span>
    </div>
  );
}
