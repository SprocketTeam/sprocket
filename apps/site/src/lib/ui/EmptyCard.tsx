import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@sprocket/ui/chrome/empty";
import type { ReactNode } from "react";

/** Stands where a list would be, on the page's left edge like everything else. */
export function EmptyCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Empty className="items-start bg-card p-5 text-left">
      <EmptyHeader className="max-w-none items-start">
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription className="text-sm">{description}</EmptyDescription>}
      </EmptyHeader>
      {children && <EmptyContent className="items-start">{children}</EmptyContent>}
    </Empty>
  );
}
