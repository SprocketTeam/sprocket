import { hintFor } from "@sprocket/ui/lib/hint-for";
import { plural } from "@sprocket/lang";
import { RiPauseCircleLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { Hint } from "../ui/Hint.tsx";
import { setUpdatesPaused, useUpdates } from "./updates.ts";

export function UpdatesBanner() {
  const { paused, changed } = useUpdates();
  if (!paused) return null;
  return (
    <div
      role="status"
      className="flex h-7 shrink-0 items-center gap-2 border-y border-warning/40 bg-warning/10 px-3 text-xs text-warning"
      {...hintFor(
        "Hot updates are paused. Resume to reload the page and apply changes. This does not affect your project (only pauses changes to Sprocket's internal codebase).",
      )}
    >
      <RiPauseCircleLine className="size-3.5 shrink-0" />
      <span className="font-medium">Updates paused</span>
      {changed.length > 0 && (
        <Hint
          side="bottom"
          label={
            <ul>
              {changed.map((file) => (
                <li key={file}>{file}</li>
              ))}
            </ul>
          }
        >
          <span className="truncate text-warning/80">{plural(changed.length, "file")} changed</span>
        </Hint>
      )}
      <Button size="xs" variant="outline" onClick={() => setUpdatesPaused(false)}>
        {changed.length > 0 ? "Resume and Reload" : "Resume"}
      </Button>
      <Button
        size="xs"
        variant="outline"
        className="ml-auto"
        disabledWhy="I haven't made this yet" // Dismiss this message and ignore updates until you reload the app
      >
        Dismiss
      </Button>
    </div>
  );
}
