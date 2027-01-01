import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Textarea } from "@sprocket/ui/chrome/textarea";
import { useState, type FormEvent } from "react";
import { sendComment } from "./commentActions.ts";
import { COMMENT_LIMITS, type CommentView } from "./comments.ts";

export function WriteComment({
  shareId,
  onSent,
}: {
  shareId: string;
  onSent: (comment: CommentView) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(undefined);
    const answer = await sendComment({ data: { shareId, text } }).catch(() => ({
      problem: "Couldn't send the comment. Try again in a while.",
    }));
    setBusy(false);
    if ("problem" in answer) return setProblem(answer.problem);
    setText("");
    onSent(answer.comment);
  }

  return (
    <form className="grid justify-items-start gap-2" onSubmit={(event) => void send(event)}>
      <Textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={COMMENT_LIMITS.letters}
        rows={3}
        aria-label="Comment"
        placeholder="Write a comment"
        className="text-sm"
      />
      <FieldError className="text-sm">{problem}</FieldError>
      <Button
        type="submit"
        size="lg"
        disabled={busy}
        disabledWhy={!text.trim() ? "Write something first" : undefined}
      >
        Comment
      </Button>
    </form>
  );
}
