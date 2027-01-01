import { RiExternalLinkLine, RiQuestionLine } from "@remixicon/react";
import { docsPageUrl } from "@sprocket/course";
import { cn } from "@sprocket/ui/lib/utils";
import { Hint } from "./Hint.tsx";

/** A link to a page of the developer docs, like `apps/styles`. */
export function DocsLink({
  page,
  children,
  className,
}: {
  page: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <a
      href={docsPageUrl(page)}
      target="_blank"
      rel="noopener noreferrer"
      className={cn("link inline-flex items-center gap-1", className)}
    >
      {children} <RiExternalLinkLine className="size-3" />
    </a>
  );
}

/** The same link as an icon, for a row of small buttons. */
export function DocsIconLink({ page, label }: { page: string; label: string }) {
  return (
    <Hint label={label} side="top">
      <a
        href={docsPageUrl(page)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
        className="group motion-hover flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-fg outline-none hover:bg-accent hover:text-fg focus-visible:ring-2 focus-visible:ring-ring/30"
      >
        <RiQuestionLine className="size-2.5 group-hover:hidden" />
        <RiExternalLinkLine className="hidden size-2.5 group-hover:block" />
      </a>
    </Hint>
  );
}
