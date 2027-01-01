import { cn } from "@sprocket/ui/lib/utils";
import { useEffect, useSyncExternalStore } from "react";
import { iconPath, onIcons, wantIcon } from "../project/icons.ts";

/** A Remix icon by name, in the text's color. It keeps its place while the outline loads. */
export function IconMark({
  name,
  size,
  className,
}: {
  name: string;
  size?: number | string;
  className?: string;
}) {
  const d = useSyncExternalStore(
    onIcons,
    () => iconPath(name),
    () => undefined,
  );
  useEffect(() => wantIcon(name), [name]);
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
      width={size}
      height={size}
      className={cn("shrink-0", className)}
    >
      {d && <path d={d} />}
    </svg>
  );
}
