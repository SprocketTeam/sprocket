import type { ReactNode } from "react";

export function Section({
  id,
  title,
  description,
  actions,
  children,
}: {
  id?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="grid scroll-mt-28 gap-3">
      <div className="flex items-end justify-between gap-4">
        <div className="grid gap-0.5">
          <h2 className="font-heading text-lg font-medium">{title}</h2>
          {description && <p className="text-sm text-muted-fg">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
