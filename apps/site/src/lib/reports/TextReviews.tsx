import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Details } from "#lib/ui/Details.tsx";
import { answerTextReview, type WaitingText } from "./reviewText.ts";

const KINDS: Record<string, string> = {
  bio: "Bio",
  project: "Project name",
  tagline: "Project tagline",
  comment: "Comment",
};

const REASONS: Record<string, string> = {
  S1: "Violent crimes",
  S2: "Other crimes",
  S3: "Sex crimes",
  S4: "Child sexual exploitation",
  S5: "Defamation",
  S6: "Specialized advice",
  S7: "Privacy",
  S8: "Intellectual property",
  S9: "Weapons",
  S10: "Hate",
  S11: "Suicide and self-harm",
  S12: "Sexual content",
  S13: "Elections",
  S14: "Code abuse",
  unanswered: "The check didn't answer",
  marks: "Not checked: has marks from the model's prompt",
  long: "Not checked: too long",
  account: "Not checked: this account's limit for the day",
  day: "Not checked: the limit for the day",
};

const reasonNames = (reason: string) =>
  reason
    .split(",")
    .map((code) => REASONS[code] ?? code)
    .join(", ");

export function TextReviews({
  reviews,
  time,
}: {
  reviews: WaitingText[];
  time: (at: number) => string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function answer(id: string, approved: boolean) {
    setBusy(true);
    const result = await answerTextReview({ data: { id, approved } }).catch(() => ({
      problem: "Something went wrong",
    }));
    setProblem(result.problem);
    await router.invalidate();
    setBusy(false);
  }

  return (
    <section className="grid gap-3">
      <h2 className="font-heading text-lg font-medium">Waiting for review</h2>
      <FieldError className="text-sm">{problem}</FieldError>
      {!reviews.length && <p className="text-sm text-muted-fg">Nothing is waiting</p>}
      {reviews.map((review) => (
        <div
          key={review.id}
          className="flex flex-wrap items-start justify-between gap-3 rounded-xl border bg-card p-4 text-sm"
        >
          <div className="grid min-w-0 flex-1 gap-0.5">
            <span className="font-medium whitespace-pre-wrap wrap-anywhere">{review.text}</span>
            <span>{reasonNames(review.reason)}</span>
            <Details className="text-xs text-muted-fg">
              <span>{KINDS[review.kind] ?? review.kind}</span>
              <a className="link" href={review.url}>
                {review.username}
              </a>
              <span>{time(review.at)}</span>
            </Details>
          </div>
          <div className="flex gap-2">
            <Button
              size="lg"
              variant="outline"
              disabled={busy}
              onClick={() => void answer(review.id, true)}
            >
              Approve
            </Button>
            <Button
              size="lg"
              variant="destructive"
              disabled={busy}
              onClick={() => void answer(review.id, false)}
            >
              Refuse
            </Button>
          </div>
        </div>
      ))}
    </section>
  );
}
