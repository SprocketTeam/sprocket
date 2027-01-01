import { Alert } from "@sprocket/ui/chrome/alert";
import { Mail } from "#lib/legal/Mail.tsx";
import { LocalDate } from "./LocalDate.tsx";

/** What the Account page shows during a week without sharing (ADR 0081). */
export function BanNotice({ reason, until }: { reason: string; until: string }) {
  return (
    <Alert
      role="region"
      aria-labelledby="ban-notice"
      className="gap-2 border-destructive/40 bg-destructive/10 p-4 text-sm"
    >
      <h2 id="ban-notice" className="font-heading text-lg font-medium">
        You can't share projects until <LocalDate date={until} />
      </h2>
      <p className="whitespace-pre-wrap wrap-anywhere">
        <span className="font-medium">Why:</span> {reason}
      </p>
      <p>
        Until then, nobody can open the projects you shared. Sharing works again by itself after
        that. If you break the rules again, your account can be banned.
      </p>
      <p className="[&_a]:link">
        If you think this is a mistake, email <Mail to="support" />.
      </p>
    </Alert>
  );
}
