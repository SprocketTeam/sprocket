import { RiCheckLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import type { ManagedView } from "#lib/server/managedView.ts";

type Made = Extract<ManagedView, { kind: "made" }>;

const AT: Partial<Record<Made["step"], string>> = {
  ask: "permission",
  refused: "permission",
  waiting: "permission",
  age: "age",
  // The same word for both, so the age form doesn't give away what an answer does.
  parent: "email",
  email: "email",
  time: "finish",
  ready: "finish",
};

/** How far along someone is with keeping their account. */
export function KeepSteps({ view }: { view: Made }) {
  // Until there's an email, "time" also means that there's nothing to do yet.
  const at = view.step === "time" && !view.personalEmail ? undefined : AT[view.step];
  if (!at) return null;
  const steps = [
    ...(view.rule === "request" ? [["permission", "Permission"]] : []),
    ["age", "Age"],
    ["email", "Email"],
    ["finish", "Finish"],
  ];
  const now = steps.findIndex(([value]) => value === at);
  return (
    <ol aria-label="Steps to keep this account" className="flex items-center gap-2 text-xs">
      {steps.map(([value, title], index) => (
        <li
          key={value}
          aria-current={index === now ? "step" : undefined}
          className="flex items-center gap-2 not-last:flex-1"
        >
          <span
            className={cn(
              "flex size-5 shrink-0 items-center justify-center rounded-full border text-[0.6875rem] font-medium text-muted-fg tabular-nums",
              index < now && "border-transparent bg-accent text-fg",
              index === now && "border-transparent bg-primary text-primary-fg",
            )}
          >
            {index < now ? (
              <RiCheckLine role="img" aria-label="Done" className="size-3" />
            ) : (
              index + 1
            )}
          </span>
          <span className={cn("font-medium", index !== now && "text-muted-fg")}>{title}</span>
          {index < steps.length - 1 && (
            <span
              aria-hidden
              className={cn("h-px min-w-2 flex-1 bg-border", index < now && "bg-fg/40")}
            />
          )}
        </li>
      ))}
    </ol>
  );
}
