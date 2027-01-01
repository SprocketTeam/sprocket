import type { ReactNode } from "react";
import { cn } from "@sprocket/ui/lib/utils";

export function Section({
  title,
  actions,
  children,
  className,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex flex-col gap-2", className)}>
      <header className="flex h-6 items-center gap-2">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-fg uppercase">{title}</h3>
        <div className="ml-auto flex items-center gap-1">{actions}</div>
      </header>
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  tone?: "success" | "warning" | "info";
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-md border bg-card px-3 py-2">
      <span className="text-2xs text-muted-fg">{label}</span>
      <span
        className={cn(
          "truncate text-sm font-medium tabular-nums",
          tone === "success" && "text-success",
          tone === "warning" && "text-warning",
          tone === "info" && "text-info",
        )}
      >
        {value}
      </span>
      {detail && <span className="truncate text-2xs text-muted-fg">{detail}</span>}
    </div>
  );
}

export function Rows({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("divide-y overflow-hidden rounded-md border bg-card text-xs", className)}>
      {children}
    </div>
  );
}

export function Row({
  children,
  className,
  onClick,
  active,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-current={active || undefined}
      className={cn(
        "flex w-full min-w-0 items-center gap-2 px-3 py-1.5 text-left",
        onClick && "cursor-interactive hover:bg-accent/60",
        active && "bg-accent",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="text-xs text-muted-fg">{children}</p>;
}

export function Code({ children }: { children: ReactNode }) {
  return <code className="font-mono text-[11px]">{children}</code>;
}
