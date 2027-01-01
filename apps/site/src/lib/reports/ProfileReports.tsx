import { REPORT_REASONS } from "@sprocket/course";
import { Button } from "@sprocket/ui/chrome/button";
import { Link } from "@tanstack/react-router";
import type { SubmitEvent } from "react";
import { OwnerBans } from "./OwnerBans.tsx";
import type { ReportedProfile } from "./reported.ts";
import { ResetUsername } from "./ResetUsername.tsx";

interface Props {
  profile: ReportedProfile;
  mayBan: boolean;
  time: (at: number) => string;
  run: (fields: FormData) => Promise<boolean>;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
}

/** One reported profile, and what staff can do. */
export function ProfileReports({ profile, mayBan, time, run, onSubmit }: Props) {
  const { userId, username, name, bio, reports } = profile;
  return (
    <section className="grid gap-4 rounded-xl border bg-card p-5 text-sm">
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-muted-fg">Profile of {username}</span>
          <Link to="/dashboard/staff/users/$id" params={{ id: userId }} className="ml-auto link">
            Account
          </Link>
          <Link to="/@{$username}" params={{ username }} className="link">
            Open
          </Link>
        </div>
        {name && <p className="font-medium wrap-anywhere">{name}</p>}
        {bio && <p className="wrap-anywhere">{bio}</p>}
      </div>
      <ul className="grid gap-1">
        {reports.map(({ reason, at, said }, i) => (
          <li key={i}>
            {REPORT_REASONS.find((r) => r.id === reason)?.name ?? reason}{" "}
            <span className="text-xs text-muted-fg">{time(at)}</span>
            {said && (
              <p className="wrap-anywhere text-muted-fg">
                It said: {[said.username, said.name, said.bio].filter(Boolean).join(", ")}
              </p>
            )}
          </li>
        ))}
      </ul>
      <form className="flex flex-wrap gap-2" onSubmit={onSubmit}>
        <input type="hidden" name="id" value={userId} />
        <Button type="submit" size="lg" name="action" value="dismiss-profile" variant="outline">
          Dismiss
        </Button>
      </form>
      {reports.some((r) => r.reason === "username") && (
        <ResetUsername username={username} onSubmit={onSubmit} />
      )}
      {mayBan && profile.owner && (
        <OwnerBans owner={profile.owner} username={username} time={time} run={run} />
      )}
    </section>
  );
}
