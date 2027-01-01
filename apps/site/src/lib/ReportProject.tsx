import { FieldError } from "@sprocket/ui/chrome/field";
import { REPORT_REASONS, SHARE_LIMITS, type ReportReason } from "@sprocket/course";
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
import { Textarea } from "@sprocket/ui/chrome/textarea";
import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { LabeledField } from "./ui/LabeledField.tsx";
import { RiFlagLine } from "@remixicon/react";

const REASONS = REPORT_REASONS.map(({ id, name }) => ({ value: id, label: name }));

export function ReportProject({
  url,
  version,
  reporter,
}: {
  url: string;
  /** The one on this page, which staff then look at. */
  version: number;
  /** Only for someone signed in. */
  reporter?: string;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [state, setState] = useState<"asking" | "sending" | "sent">("asking");
  const [problem, setProblem] = useState<string>();
  const ask = REPORT_REASONS.find((r) => r.id === reason)?.ask;
  const sent = state === "sent";

  async function send(event: FormEvent) {
    event.preventDefault();
    setState("sending");
    setProblem(undefined);
    const response = await fetch(url, {
      method: "POST",
      credentials: "omit",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason, details, version, as: reporter }),
    }).catch(() => null);
    if (response?.ok) return setState("sent");
    const body = (await response?.json().catch(() => null)) as { error?: string } | null;
    setProblem(body?.error ?? "Couldn't send the report. Check your internet connection.");
    setState("asking");
  }

  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            size="icon-lg"
            className="text-destructive"
            aria-label="Report"
            tooltip="Report"
          />
        }
      >
        <RiFlagLine />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{sent ? "Report sent" : "Report Project"}</DialogTitle>
          <DialogDescription>
            {sent
              ? "Thank you for helping make Sprocket a safer place. We will review this project to see if it violates our community guidelines."
              : "The person who made it won't know who reported it. If someone is in danger, call your local emergency number."}{" "}
            {!sent && (
              <Link to="/guidelines" target="_blank">
                Community Guidelines
              </Link>
            )}
          </DialogDescription>
        </DialogHeader>
        {sent ? (
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Close</DialogClose>
          </DialogFooter>
        ) : (
          <form className="grid gap-4" onSubmit={send}>
            <LabeledField label="Reason" htmlFor="report-reason">
              <Select items={REASONS} value={reason} onValueChange={setReason}>
                <SelectTrigger id="report-reason" className="w-full text-sm">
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
            <LabeledField
              label={ask ?? "Details (optional)"}
              htmlFor="report-details"
              description="Don't exaggerate. False reports will get your account banned."
            >
              <Textarea
                id="report-details"
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                maxLength={SHARE_LIMITS.details}
                required={!!ask}
                rows={3}
              />
            </LabeledField>
            <FieldError className="text-sm">{problem}</FieldError>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
              <Button
                type="submit"
                disabled={state === "sending"}
                disabledWhy={
                  !reason
                    ? "Pick a reason"
                    : ask && !details.trim()
                      ? "Say what happened"
                      : undefined
                }
              >
                Send Report
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
