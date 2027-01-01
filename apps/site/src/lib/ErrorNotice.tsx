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
import { ErrorId, errorIdOf } from "./ErrorId.tsx";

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
