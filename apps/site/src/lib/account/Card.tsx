import { FieldError } from "@sprocket/ui/chrome/field";
import { PRODUCT } from "@sprocket/course";
import { createContext, type ReactNode, use } from "react";
import { Link } from "@tanstack/react-router";
import { useTitle } from "#lib/head.ts";

/** The frame is already there (`CardSteps`). */
export const InSteps = createContext(false);

export function CardFrame({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="grid w-full max-w-sm gap-5">
        <Link to="/" className="font-heading text-lg font-semibold tracking-tight">
          {PRODUCT}
        </Link>
        {children}
      </div>
    </main>
  );
}

/** One thing to do, alone on the page: signing in, allowing an app, or answering an invitation. */
export function Card({
  title,
  description,
  problem,
  children,
}: {
  title: string;
  description?: string;
  problem?: string;
  children?: ReactNode;
}) {
  useTitle(title);
  const inSteps = use(InSteps);
  const card = (
    <div className="grid gap-5">
      <div className="grid gap-1.5">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm text-pretty text-muted-fg">{description}</p>}
      </div>
      {children}
      <FieldError className="text-sm">{problem}</FieldError>
    </div>
  );
  return inSteps ? card : <CardFrame>{card}</CardFrame>;
}
