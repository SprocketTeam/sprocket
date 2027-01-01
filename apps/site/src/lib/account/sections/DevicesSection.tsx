import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { useState } from "react";
import { authClient } from "../client.ts";
import { Section } from "../Section.tsx";
import { browserName } from "./browserName.ts";
import { LocalDate } from "./LocalDate.tsx";

export function DevicesSection({
  sessions,
}: {
  sessions: {
    id: string;
    userAgent: string | null;
    createdAt: string;
    current: boolean;
  }[];
}) {
  const [problem, setProblem] = useState<string>();

  async function signOutEverywhere() {
    setProblem(undefined);
    const { error } = await authClient.revokeSessions();
    if (error) setProblem("Couldn't sign out. Try again.");
    else location.assign("/signin");
  }

  return (
    <Section
      id="devices"
      title="Where you're signed in"
      actions={
        <Button
          variant="outline"
          confirm={{
            title: "Sign out everywhere?",
            description: "This signs out every device, including this one.",
            action: "Sign Out Everywhere",
          }}
          onClick={() => void signOutEverywhere()}
        >
          Sign Out Everywhere…
        </Button>
      }
    >
      <FieldError className="text-sm">{problem}</FieldError>
      <ul className="divide-y divide-border rounded-xl bg-card">
        {sessions.map((session) => (
          <li key={session.id} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="grid text-sm">
              <span>{browserName(session.userAgent)}</span>
              <span className="text-muted-fg">
                Since <LocalDate date={session.createdAt} />
              </span>
            </div>
            {session.current && <Badge variant="secondary">This Device</Badge>}
          </li>
        ))}
      </ul>
    </Section>
  );
}
