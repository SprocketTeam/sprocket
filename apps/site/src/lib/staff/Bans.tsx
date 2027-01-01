import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { Link } from "@tanstack/react-router";
import type { StaffBan } from "#lib/server/staffLists.ts";
import { Details } from "#lib/ui/Details.tsx";

/** Bans and weeks without sharing, with a way to end the ones that count now. */
export function Bans({
  bans,
  time,
  run,
  lifts,
  named = false,
}: {
  bans: StaffBan[];
  time: (at: number) => string;
  run: (fields: FormData) => Promise<boolean>;
  /** Whether this viewer may end one. */
  lifts: boolean;
  /** Says whose each one is. */
  named?: boolean;
}) {
  const lift = (id: string) => {
    const fields = new FormData();
    fields.set("action", "lift");
    fields.set("id", id);
    void run(fields);
  };
  return (
    <ul className="divide-y rounded-xl bg-card text-sm">
      {bans.map((ban) => (
        <li key={ban.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
          <div className="grid min-w-0 flex-1 gap-1">
            <span className="flex flex-wrap items-center gap-2 font-medium wrap-anywhere">
              {named &&
                (ban.deleted ? (
                  ban.username
                ) : (
                  <Link
                    to="/dashboard/staff/users/$id"
                    params={{ id: ban.userId }}
                    className="link-quiet"
                  >
                    {ban.username}
                  </Link>
                ))}
              <Badge variant={ban.active ? "destructive" : "secondary"}>
                {ban.kind === "sharing" ? "Week without sharing" : "Ban"}
              </Badge>
            </span>
            <span className="whitespace-pre-wrap wrap-anywhere">{ban.reason}</span>
            <Details className="text-xs text-muted-fg">
              <span>Started {time(ban.since)}</span>
              {ban.until !== null && (
                <span>
                  {ban.active ? "Ends" : "Ended"} {time(ban.until)}
                </span>
              )}
              {ban.lifted !== null && <span>Lifted {time(ban.lifted)}</span>}
              {ban.deleted && <span>Account deleted</span>}
            </Details>
          </div>
          {lifts && ban.active && (
            <Button
              size="lg"
              variant="outline"
              confirm={{
                title:
                  ban.kind === "sharing"
                    ? `Let ${ban.username} share again?`
                    : `Lift the ban on ${ban.username}?`,
                description:
                  "It ends for every account they have with the same email. They don't get an email about it.",
                action: "Lift",
                destructive: false,
              }}
              onClick={() => lift(ban.id)}
            >
              Lift…
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
