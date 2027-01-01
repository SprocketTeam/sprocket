import { FieldError } from "@sprocket/ui/chrome/field";
import type { ReportReason } from "@sprocket/course";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@sprocket/ui/chrome/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { useId, useState, type FormEvent } from "react";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { COMMENT_REASONS } from "#lib/comments/comments.ts";

const REASONS = COMMENT_REASONS.map(({ id, name }) => ({ value: id, label: name }));

/** For a comment or a profile, which are reported without details. */
export function ReportDialog({
  title,
  description,
  size,
  reported,
  report,
  onReported,
}: {
  title: string;
  description: string;
  size?: "lg";
  reported: boolean;
  report: (reason: ReportReason) => Promise<{ problem?: string }>;
  onReported: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const field = useId();

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!reason) return;
    setBusy(true);
    setProblem(undefined);
    const answer = await report(reason).catch(() => ({
      problem: "Couldn't send the report. Try again in a while.",
    }));
    setBusy(false);
    if (answer.problem) return setProblem(answer.problem);
    setOpen(false);
    onReported();
  }

  if (reported)
    return (
      <Button variant="ghost" size={size} disabledWhy="You already reported it">
        Reported
      </Button>
    );
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size={size} />}>Report</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {description} If someone is in danger, call your local emergency number.
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(event) => void send(event)}>
          <LabeledField label="Reason" htmlFor={field}>
            <Select items={REASONS} value={reason} onValueChange={setReason}>
              <SelectTrigger id={field} className="w-full text-sm">
                <SelectValue placeholder="Pick a reason" />
              </SelectTrigger>
              <SelectContent>
                {REASONS.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </LabeledField>
          <FieldError className="text-sm">{problem}</FieldError>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              type="submit"
              disabled={busy}
              disabledWhy={!reason ? "Pick a reason" : undefined}
            >
              Send Report
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
