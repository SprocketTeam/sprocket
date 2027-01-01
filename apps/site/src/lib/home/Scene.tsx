import { cn } from "@sprocket/ui/lib/utils";
import { SCENES, type SceneName } from "./art.ts";

export function Scene({ name, className }: { name: SceneName; className?: string }) {
  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className={cn("block aspect-video w-full", className)}
      // Our own drawings.
      dangerouslySetInnerHTML={{ __html: SCENES[name] }}
    />
  );
}
