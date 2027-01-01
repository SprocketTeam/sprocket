import { cn } from "@sprocket/ui/lib/utils";
import type { SceneName } from "./art.ts";
import { Scene } from "./Scene.tsx";

/** A template's picture is from the template itself; the ones that aren't made yet have a drawing. */
export function Cover({
  template,
  art,
  className,
}: {
  template?: string;
  art?: SceneName;
  className?: string;
}) {
  if (art) return <Scene name={art} className={className} />;
  return (
    <img
      src={`/covers/${template}.jpg`}
      alt=""
      width="640"
      height="360"
      loading="lazy"
      className={cn("drag-none block aspect-video w-full object-cover", className)}
    />
  );
}
