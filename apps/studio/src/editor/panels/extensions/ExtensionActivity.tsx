import { Button } from "@sprocket/ui/chrome/button";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { clearActivity, useActivity, type Activity } from "../../../extensions/activity.ts";
import { permissionInfo } from "../../../extensions/installed.ts";
import { time } from "./time.ts";

export function ActivityLog({ id }: { id: string }) {
  const activity = useActivity(id);
  if (!activity.length)
    return (
      <Empty className="p-3">
        <EmptyDescription>No activity</EmptyDescription>
      </Empty>
    );
  return (
    <div className="grid max-w-3xl gap-2">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-fg">
        Everything it did or tried to do in this browser, newest first.
        <Button size="xs" variant="ghost" className="ml-auto" onClick={() => clearActivity(id)}>
          Clear
        </Button>
      </div>
      <ul className="grid divide-y rounded-lg border text-sm">
        {activity.map((a, i) => (
          <ActivityRow key={i} activity={a} />
        ))}
      </ul>
    </div>
  );
}

function ActivityRow({ activity }: { activity: Activity }) {
  return (
    <li className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-1.5">
      <span
        className={
          activity.outcome === "blocked"
            ? "w-16 shrink-0 text-xs font-medium text-destructive"
            : "w-16 shrink-0 text-xs text-muted-fg"
        }
      >
        {activity.outcome === "blocked"
          ? "Blocked"
          : activity.outcome === "allowed"
            ? "Allowed"
            : "Info"}
      </span>
      <span className="min-w-0 flex-1 basis-40 break-words">
        {activity.action}
        {activity.count > 1 && <span className="text-muted-fg"> ×{activity.count}</span>}
      </span>
      {activity.permission && (
        <span className="shrink-0 text-xs text-muted-fg">
          {permissionInfo(activity.permission).title}
        </span>
      )}
      <span className="shrink-0 text-xs text-muted-fg tabular-nums">{time(activity.time)}</span>
    </li>
  );
}
