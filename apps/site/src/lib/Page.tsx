import { cn } from "@sprocket/ui/lib/utils";
import type { ReactNode } from "react";

/** The middle of a page: its title and what it holds, on the left edge of the header. The dashboard's titles are smaller. */
export function Page({
  title,
  description,
  back,
  actions,
  narrow = false,
  children,
}: {
  title?: ReactNode;
  description?: ReactNode;
  back?: ReactNode;
  actions?: ReactNode;
  /** For text and forms, which are hard to read when they're wide. */
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-6 pt-12 pb-24 in-data-dashboard:pt-8 in-data-dashboard:pb-16">
      <div className={cn("grid content-start gap-10", narrow && "max-w-3xl")}>
        {(title || actions) && (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="grid min-w-0 gap-2 in-data-dashboard:gap-1">
              {back}
              <h1 className="font-heading text-4xl font-semibold tracking-tight text-balance wrap-anywhere in-data-dashboard:text-2xl">
                {title}
              </h1>
              {description && (
                <p className="max-w-[65ch] text-pretty text-muted-fg in-data-dashboard:text-sm">
                  {description}
                </p>
              )}
            </div>
            {actions}
          </div>
        )}
        {children}
      </div>
    </main>
  );
}
