import { RiPlayFill, RiRefreshLine, RiStopFill } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@sprocket/ui/chrome/tooltip";
import { cn } from "@sprocket/ui/lib/utils";
import { runIssue } from "./notifications.ts";
import { useStudio } from "../../project/store.ts";
import { runsLive } from "../../project/appProject.ts";
import { refresh, run, stop } from "../scene/runner.ts";
import { useSetting } from "../../settings.ts";

export function RunButton({ size = "sm" }: { size?: "sm" | "default" }) {
  const running = useStudio((s) => s.running);
  // An app runs on its own, so it only needs starting over.
  const app = useStudio((s) => runsLive(s.project));
  const issue = runIssue.useValue();
  const accent = useSetting("appearance.accent") !== "multicolor";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          app ? (
            <Button size={size} variant="outline" onClick={refresh} />
          ) : running ? (
            <Button size={size} variant="destructive" onClick={() => stop()} />
          ) : (
            <Button
              size={size}
              onClick={run}
              className={
                accent
                  ? "bg-primary text-primary-fg hover:bg-primary/90"
                  : "bg-success text-success-fg hover:bg-success/90"
              }
            />
          )
        }
      >
        {app ? <RiRefreshLine /> : running ? <RiStopFill /> : <RiPlayFill />}{" "}
        {app ? "Reload" : running ? "Stop" : "Run"}
        {issue && (
          <span
            aria-label={issue.kind === "check" ? "Run failed" : "Error while running"}
            className={cn(
              "size-1.5 rounded-full",
              app ? "bg-destructive" : "bg-background ring-2 ring-destructive",
            )}
          />
        )}
      </TooltipTrigger>
      <TooltipContent>
        {issue
          ? `${issue.kind === "check" ? "Can't run yet" : "Error while running"}: ${issue.message}`
          : app
            ? "Start the app over (F5)"
            : running
              ? "Stop project (Shift+F5)"
              : "Run project (F5)"}
      </TooltipContent>
    </Tooltip>
  );
}
