import { FieldError } from "@sprocket/ui/chrome/field";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { useState } from "react";
import { PersonBadge } from "@sprocket/ui/chrome/person-badge";
import { PersonLink } from "#lib/people/PersonLink.tsx";
import { deleteComment } from "./commentActions.ts";
import type { CommentView } from "./comments.ts";
import { ReportComment } from "./ReportComment.tsx";

const NOTES: Partial<Record<CommentView["state"], string>> = {
  waiting: "Waiting for review",
  hidden: "Hidden while we look at reports",
  refused: "Not allowed",
};

export function CommentRow({
  comment,
  onDeleted,
  onReported,
}: {
  comment: CommentView;
  onDeleted: () => void;
  onReported: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const { username, state } = comment;
  const note = NOTES[state];

  async function remove() {
    setBusy(true);
    const answer = await deleteComment({ data: { id: comment.id } }).catch(() => ({
      problem: "Couldn't delete the comment. Try again in a while.",
    }));
    setBusy(false);
    if (answer.problem) setProblem(answer.problem);
    else onDeleted();
  }

  return (
    <li className="grid gap-1 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="inline-flex items-center gap-1">
          {comment.profile ? (
            <PersonLink username={username} />
          ) : (
            <span className="font-medium">{username}</span>
          )}
          <PersonBadge badge={comment.badge} />
        </span>
        <span className="text-xs text-muted-fg">
          {new Date(comment.at).toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </span>
        {note && <Badge variant="secondary">{note}</Badge>}
        <span className="ml-auto flex gap-1">
          {!comment.mine && (
            <ReportComment id={comment.id} reported={comment.reported} onReported={onReported} />
          )}
          {comment.canDelete && (
            <Button
              variant="ghost"
              disabled={busy}
              confirm={{ title: "Delete this comment?", action: "Delete" }}
              onClick={() => void remove()}
            >
              Delete
            </Button>
          )}
        </span>
      </div>
      {comment.text && <p className="wrap-anywhere">{comment.text}</p>}
      <FieldError className="text-sm">{problem}</FieldError>
    </li>
  );
}
