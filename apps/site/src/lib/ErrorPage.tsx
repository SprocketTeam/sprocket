import { RiErrorWarningLine, RiQuestionLine, RiRefreshLine } from "@remixicon/react";
import { buttonVariants } from "@sprocket/ui/lib/button-variants";
import type { ErrorComponentProps } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ErrorId, errorIdOf } from "./ErrorId.tsx";
import { useTitle } from "./head.ts";
import { PageError } from "./pageError.ts";
import { ButtonLink } from "./ui/ButtonLink.tsx";

// Matches the studio's error pages (apps/studio/src/errors/ErrorPage.tsx).
function Problem({
  status,
  title,
  description,
  id,
  children,
}: {
  status: number;
  title: string;
  description: string;
  id?: string;
  children?: ReactNode;
}) {
  useTitle(title);
  const Icon = status === 404 ? RiQuestionLine : RiErrorWarningLine;
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="flex w-full max-w-md flex-col items-center gap-5 text-center">
        <div className="flex size-10 items-center justify-center rounded-lg bg-muted text-muted-fg">
          <Icon className="size-5" />
        </div>
        <div className="grid gap-1.5">
          <h1 className="font-heading text-lg font-medium tracking-tight">
            {title} <span className="ml-0.5 text-muted-fg/45">{status}</span>
          </h1>
          <p className="text-sm text-muted-fg">{description}</p>
        </div>
        <div className="flex flex-col items-center gap-4">
          <div className="flex flex-wrap items-center justify-center gap-2">{children}</div>
          {id && <ErrorId id={id} />}
        </div>
      </div>
    </main>
  );
}

/** `throw notFound({ data: "This project isn't shared anymore." })` says something else than usual. */
export function NotFoundPage({ data }: { data?: unknown }) {
  // The router wraps what was thrown once more.
  const inside = data && typeof data === "object" && "data" in data ? data.data : data;
  return (
    <Problem
      status={404}
      title="Page not found"
      description={typeof inside === "string" ? inside : "There's no page at this address."}
    >
      <ButtonLink to="/">Go home</ButtonLink>
    </Problem>
  );
}

export function ErrorPage({ error }: ErrorComponentProps) {
  const known = error instanceof PageError ? error : null;
  return (
    <Problem
      status={known?.status ?? 500}
      title="Something went wrong"
      description={
        known && !known.id ? known.message : "Sprocket ran into a problem. Try reloading the page."
      }
      id={errorIdOf(error, "page")}
    >
      <button
        type="button"
        className={buttonVariants({ size: "lg" })}
        onClick={() => location.reload()}
      >
        <RiRefreshLine />
        Retry
      </button>
      <ButtonLink to="/" variant="outline">
        Go home
      </ButtonLink>
    </Problem>
  );
}
