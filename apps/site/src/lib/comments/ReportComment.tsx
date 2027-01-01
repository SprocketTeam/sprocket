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
import { useState, type FormEvent } from "react";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { reportComment } from "./commentActions.ts";
import { COMMENT_REASONS } from "./comments.ts";

const REASONS = COMMENT_REASONS.map(({ id, name }) => ({ value: id, label: name }));

export function ReportComment({
  id,
  reported,
  onReported,
}: {
  id: string;
  reported: boolean;
  onReported: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const field = `report-${id}`;

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!reason) return;
    setBusy(true);
    setProblem(undefined);
    const answer = await reportComment({ data: { id, reason } }).catch(() => ({
      problem: "Couldn't send the report. Try again in a while.",
    }));
    setBusy(false);
    if (answer.problem) return setProblem(answer.problem);
    setOpen(false);
    onReported();
  }

  if (reported)
    return (
      <Button variant="ghost" disabled>
        Reported
      </Button>
    );
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" />}>Report</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Report Comment</DialogTitle>
          <DialogDescription>
            The person who wrote it won't know who reported it. If someone is in danger, call your
            local emergency number.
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
            <Button type="submit" disabled={busy || !reason}>
              Send Report
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
