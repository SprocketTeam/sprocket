import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@sprocket/ui/chrome/empty";
import { RiErrorWarningLine, RiRefreshLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { CatchBoundary } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { logError } from "./logError.ts";
import { PageError } from "./pageError.ts";
import { CopyButton } from "./ui/CopyButton.tsx";

export function ErrorId({ id }: { id: string }) {
  return (
    <div className="flex items-center gap-1 text-xs text-muted-fg">
      <span>
        Error ID <span className="font-mono">{id}</span>
      </span>
      <CopyButton text={id} label="Copy Error ID" />
    </div>
  );
}

export function ErrorNotice({
  title = "Something went wrong",
  id,
  onRetry,
}: {
  title?: string;
  id?: string;
  onRetry: () => void;
}) {
  return (
    <Empty role="alert" className="bg-card">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="text-destructive">
          <RiErrorWarningLine />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>The rest of the page is unaffected by this issue.</EmptyDescription>
      </EmptyHeader>
      <Button onClick={onRetry}>
        <RiRefreshLine />
        Try Again
      </Button>
      {id && <ErrorId id={id} />}
    </Empty>
  );
}

const ids = new WeakMap<object, string>();

/** The id a server gave an error, or a new one for the line this writes in the browser's log. */
export function errorIdOf(error: unknown, path: string): string | undefined {
  if (error instanceof PageError) return error.id;
  if (!error || typeof error !== "object") return undefined;
  if (!ids.has(error)) ids.set(error, logError(error, path).id);
  return ids.get(error);
}

/** Keeps a problem in one part of a page to that part. */
export function ErrorBoundary({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <CatchBoundary
      getResetKey={() => "same"}
      errorComponent={({ error, reset }) => (
        <ErrorNotice title={title} id={errorIdOf(error, title ?? "section")} onRetry={reset} />
      )}
    >
      {children}
    </CatchBoundary>
  );
}
