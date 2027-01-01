import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { useState } from "react";
import type { ReportedOwner } from "./reported.ts";

interface OwnerProps {
  owner: ReportedOwner;
  username: string;
  time: (at: number) => string;
  run: (fields: FormData) => Promise<boolean>;
}

/** A week without sharing comes first. After someone had one, the ban does. */
export function OwnerBans({ owner, username, time, run }: OwnerProps) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  if (!owner.exists) return null;
  if (owner.staff) return <p className="text-sm text-muted-fg">{username} is staff</p>;
  if (owner.now === "account") return <p className="text-sm">{username} is banned</p>;

  async function give(action: "week" | "ban") {
    const fields = new FormData();
    fields.set("action", action);
    fields.set("userId", owner.userId);
    fields.set("reason", reason);
    setBusy(true);
    if (await run(fields)) setReason("");
    setBusy(false);
  }

  const disabledWhy = reason.trim() ? undefined : "Write the reason first";
  const banFirst = owner.week !== null;
  const week = owner.now === null && (
    <Button
      size="lg"
      variant={banFirst ? "outline" : "default"}
      disabled={busy}
      disabledWhy={disabledWhy}
      confirm={{
        title: `Turn off sharing for ${username} for a week?`,
        description:
          "Everything they shared is hidden until it ends. They get an email with your reason.",
        action: "Turn Off Sharing",
      }}
      onClick={() => void give("week")}
    >
      Turn Off Sharing for a Week…
    </Button>
  );
  const ban = (
    <Button
      size="lg"
      variant={banFirst ? "destructive" : "outline"}
      disabled={busy}
      disabledWhy={disabledWhy}
      confirm={{
        title: `Ban ${username}?`,
        description:
          "They can't use their account, and their profile and everything they shared is hidden. It has no end date. They get an email with your reason.",
        action: "Ban",
      }}
      onClick={() => void give("ban")}
    >
      Ban…
    </Button>
  );
  return (
    <div className="grid gap-2 border-t pt-4">
      {owner.week !== null && (
        <p className="text-sm">
          {owner.now === "sharing"
            ? `${username} can't share now. The week started ${time(owner.week)}.`
            : `${username} had a week without sharing on ${time(owner.week)}.`}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Input
          value={reason}
          onChange={(event) => setReason(event.currentTarget.value)}
          maxLength={1000}
          aria-label={`Reason ${username} sees`}
          placeholder={`Reason ${username} sees`}
          className="h-8 w-auto min-w-48 flex-1 text-sm"
        />
        {banFirst ? ban : week}
        {banFirst ? week : ban}
      </div>
    </div>
  );
}
