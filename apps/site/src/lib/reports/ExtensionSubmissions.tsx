import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { SUBMISSION_LIMITS } from "#lib/extensions/fields.ts";
import { answer, type StaffSubmission } from "#lib/extensions/submissions.ts";
import { Details } from "#lib/ui/Details.tsx";
import { PersonBadge } from "@sprocket/ui/chrome/person-badge";
import { PersonLink } from "#lib/people/PersonLink.tsx";

type Time = (at: number) => string;

export function ExtensionSubmissions({
  submissions,
  waiting,
  time,
}: {
  submissions: StaffSubmission[];
  /** They can still be answered. */
  waiting: boolean;
  time: Time;
}) {
  return (
    <ul className="divide-y rounded-xl bg-card">
      {submissions.map((submission) => (
        <li key={submission.id} className="grid gap-3 p-4 text-sm">
          <Submission submission={submission} time={time} />
          {waiting ? (
            <Answer id={submission.id} />
          ) : (
            submission.answer && (
              <p className="whitespace-pre-wrap wrap-anywhere text-muted-fg">
                Answer: {submission.answer}
              </p>
            )
          )}
        </li>
      ))}
    </ul>
  );
}

function Submission({ submission, time }: { submission: StaffSubmission; time: Time }) {
  return (
    <div className="grid gap-0.5">
      <span className="font-medium wrap-anywhere">{submission.name}</span>
      <span className="whitespace-pre-wrap wrap-anywhere">{submission.notes}</span>
      {/* Shown as text, because staff decide whether to open an address that someone typed. */}
      <code className="text-xs wrap-anywhere">{submission.url}</code>
      <code className="text-xs wrap-anywhere">{submission.repository}</code>
      <Details className="text-xs text-muted-fg">
        {submission.username && (
          <span className="inline-flex items-center gap-1">
            <PersonLink username={submission.username} className="link" />
            <PersonBadge badge={submission.badge} className="size-3.5" />
          </span>
        )}
        <span>{time(submission.at)}</span>
      </Details>
    </div>
  );
}

function Answer({ id }: { id: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function send(approved: boolean) {
    setBusy(true);
    const result = await answer({ data: { id, approved, answer: text } }).catch(() => ({
      problem: "Something went wrong",
    }));
    setProblem(result.problem);
    await router.invalidate();
    setBusy(false);
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Input
          aria-label="Answer"
          placeholder="Answer"
          className="h-8 min-w-48 flex-1 text-sm"
          maxLength={SUBMISSION_LIMITS.answer}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button size="lg" variant="outline" disabled={busy} onClick={() => void send(true)}>
          Approve
        </Button>
        <Button size="lg" variant="destructive" disabled={busy} onClick={() => void send(false)}>
          Refuse
        </Button>
      </div>
      <FieldError className="text-sm">{problem}</FieldError>
    </div>
  );
}
