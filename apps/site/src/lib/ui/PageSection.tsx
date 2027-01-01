import { RiArrowRightLine } from "@remixicon/react";
import { createLink } from "@tanstack/react-router";
import type { ComponentProps, ReactNode } from "react";

/** A part of a page: its heading, a link to more of it, and what it holds. */
export function PageSection({
  title,
  description,
  more,
  children,
}: {
  title: string;
  description?: string;
  more?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid min-w-0 gap-6 in-data-dashboard:gap-4">
      <div className="flex items-baseline justify-between gap-6">
        <div className="grid gap-1.5">
          <h2 className="font-heading text-2xl font-semibold tracking-tight text-balance in-data-dashboard:text-lg in-data-dashboard:font-medium in-data-dashboard:tracking-normal">
            {title}
          </h2>
          {description && <p className="max-w-[60ch] text-pretty text-muted-fg">{description}</p>}
        </div>
        {more}
      </div>
      {children}
    </section>
  );
}

function MoreAnchor({ children, ...props }: Omit<ComponentProps<"a">, "className">) {
  return (
    <a
      {...props}
      className="motion-hover inline-flex shrink-0 items-center gap-1 text-sm text-muted-fg hover:text-fg"
    >
      {children}
      <RiArrowRightLine className="size-3.5" />
    </a>
  );
}

/** Goes to the page that a section shows part of. */
export const MoreLink = createLink(MoreAnchor);
