import { REPORT_REASONS } from "@sprocket/course";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import type { SubmitEvent } from "react";
import { OwnerBans } from "./OwnerBans.tsx";
import type { ReportedComment } from "./reported.ts";
import { ResetUsername } from "./ResetUsername.tsx";

interface Props {
  comment: ReportedComment;
  mayBan: boolean;
  time: (at: number) => string;
  run: (fields: FormData) => Promise<boolean>;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
}

/** One reported comment, and what staff can do. */
export function CommentReports({ comment, mayBan, time, run, onSubmit }: Props) {
  const { username, state, reports } = comment;
  const deleted = state === "deleted";
  return (
    <section className="grid gap-4 rounded-xl border bg-card p-5 text-sm">
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-fg">
            Comment by {username}, {time(comment.at)}
          </span>
          {state === "hidden" && <Badge variant="destructive">Hidden</Badge>}
          {deleted && <Badge>Deleted</Badge>}
          <a className="ml-auto link" href={comment.url}>
            Open
          </a>
        </div>
        <p className="font-medium wrap-anywhere">{comment.text}</p>
      </div>
      <ul className="grid gap-1">
        {reports.map((report, i) => (
          <li key={i}>
            {REPORT_REASONS.find((r) => r.id === report.reason)?.name ?? report.reason}{" "}
            <span className="text-xs text-muted-fg">{time(report.at)}</span>
          </li>
        ))}
      </ul>
      <form className="flex flex-wrap gap-2" onSubmit={onSubmit}>
        <input type="hidden" name="id" value={comment.id} />
        {deleted ? (
          <Button type="submit" size="lg" name="action" value="keep-comment" variant="outline">
            Dismiss
          </Button>
        ) : (
          <>
            <Button
              type="submit"
              size="lg"
              name="action"
              value="remove-comment"
              variant="destructive"
            >
              Remove
            </Button>
            <Button type="submit" size="lg" name="action" value="keep-comment" variant="outline">
              Keep
            </Button>
          </>
        )}
      </form>
      {reports.some((r) => r.reason === "username") && (
        <ResetUsername username={username} onSubmit={onSubmit} />
      )}
      {mayBan && comment.owner && (
        <OwnerBans owner={comment.owner} username={username} time={time} run={run} />
      )}
    </section>
  );
}
