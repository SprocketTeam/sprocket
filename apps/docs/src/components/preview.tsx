import { cn } from "@sprocket/ui/lib/utils";
import type { ReactNode } from "react";

/** A live example made of the studio's components from `@sprocket/ui`. `panel` is as wide as a panel. */
export function Preview({
  title,
  panel,
  children,
}: {
  title?: string;
  panel?: boolean;
  children: ReactNode;
}) {
  return (
    <figure
      className={cn(
        "not-prose my-6 overflow-hidden rounded-xl border bg-background",
        panel && "mx-auto max-w-xs",
      )}
    >
      {title && (
        <figcaption className="border-b bg-card px-3 py-1.5 text-xs font-medium">
          {title}
        </figcaption>
      )}
      <div className="flex flex-col gap-3 p-3 text-sm">{children}</div>
    </figure>
  );
}
