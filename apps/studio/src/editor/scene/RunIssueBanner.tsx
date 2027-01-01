import { RiCloseLine, RiErrorWarningLine } from "@remixicon/react";
import { Alert, AlertDescription, AlertTitle } from "@sprocket/ui/chrome/alert";
import { Button } from "@sprocket/ui/chrome/button";
import { runIssue } from "../shell/notifications.ts";
import { showRunIssue } from "./runner.ts";

export function RunIssueBanner() {
  const issue = runIssue.useValue();
  if (!issue) return null;
  const more = issue.more > 0 ? ` (and ${issue.more} more)` : "";
  return (
    <Alert
      role="alert"
      variant="destructive"
      className="absolute inset-x-2 top-2 z-10 w-auto shadow-md"
    >
      <RiErrorWarningLine />
      <AlertTitle>
        {issue.kind === "check" ? "Can't run yet" : "Error while running"}
        {more}
      </AlertTitle>
      <AlertDescription className="line-clamp-2">
        {issue.source}: {issue.message}
      </AlertDescription>
      <div data-slot="alert-action" className="absolute top-1.5 right-1.5 flex gap-1">
        <Button size="xs" variant="outline" onClick={() => showRunIssue(issue)}>
          Show
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Dismiss"
          onClick={() => runIssue.set(null)}
        >
          <RiCloseLine />
        </Button>
      </div>
    </Alert>
  );
}
