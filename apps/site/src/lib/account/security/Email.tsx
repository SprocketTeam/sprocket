import { FieldError } from "@sprocket/ui/chrome/field";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { useState } from "react";
import { callAccount, errorOf } from "../client.ts";

export function Email({ email, verified }: { email: string; verified: boolean }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function send() {
    setBusy(true);
    setProblem(undefined);
    try {
      await callAccount("/email/send-link", {});
      setSent(true);
    } catch (error) {
      setProblem(errorOf(error, "Couldn't send the email."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid min-w-0 gap-0.5">
          <span className="font-medium">Email</span>
          <span className="wrap-anywhere text-muted-fg">{email}</span>
        </div>
        {verified ? (
          <Badge variant="secondary">Verified</Badge>
        ) : (
          <Button variant="outline" disabled={busy} onClick={() => void send()}>
            {sent ? "Send Again" : "Verify Email"}
          </Button>
        )}
      </div>
      {!verified && (
        <p className="text-muted-fg" role="status">
          {sent
            ? "We sent you a link. It works for a day. If it isn't there, check your spam folder."
            : "Verify it to share projects."}
        </p>
      )}
      <FieldError className="text-sm">{problem}</FieldError>
    </div>
  );
}
