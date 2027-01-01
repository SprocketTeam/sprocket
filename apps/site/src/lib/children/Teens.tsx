import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { LocalDate } from "#lib/account/sections/LocalDate.tsx";
import { Section } from "#lib/account/Section.tsx";
import { useChange } from "#lib/teams/useChange.ts";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { answerTeen } from "./parentLink.ts";
import { TeenNotice } from "./TeenNotice.tsx";

export function TeenRequest({ id, username }: { id: string; username: string }) {
  const { change, busy, problem } = useChange();
  const [isParent, setIsParent] = useState(false);
  const answer = (allow: boolean) => void change(() => answerTeen({ data: { id, allow } }));
  return (
    <Section title={`${username} wants to show you their lessons`}>
      <div className="grid gap-4 rounded-xl bg-card p-4">
        <TeenNotice who="parent" />
        <p className="text-sm text-muted-fg">
          They see your username and email address. Both of you can end this at any time.
        </p>
        <LabeledCheckbox
          label="I'm their parent or guardian"
          checked={isParent}
          onChange={setIsParent}
        />
        <FieldError className="text-sm">{problem}</FieldError>
        <div className="flex gap-2">
          <Button
            size="lg"
            disabled={busy}
            disabledWhy={
              isParent ? undefined : "Confirm that you're their parent or guardian first"
            }
            onClick={() => answer(true)}
          >
            Allow
          </Button>
          <Button size="lg" variant="outline" disabled={busy} onClick={() => answer(false)}>
            Don't Allow
          </Button>
        </div>
      </div>
    </Section>
  );
}

export function TeenList({ teens }: { teens: { id: string; username: string; since: string }[] }) {
  return (
    <Section
      title="Teens"
      description="You see their lessons. They manage their accounts themselves."
    >
      <ul className="divide-y overflow-hidden rounded-xl bg-card">
        {teens.map(({ id, username, since }) => (
          <li key={id}>
            <Link
              to="/dashboard/children/teens/$id"
              params={{ id }}
              className="motion-hover flex items-center justify-between gap-4 px-4 py-3 text-sm hover:bg-accent"
            >
              <span className="truncate font-medium">{username}</span>
              <span className="shrink-0 text-muted-fg">
                Since <LocalDate date={since} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
