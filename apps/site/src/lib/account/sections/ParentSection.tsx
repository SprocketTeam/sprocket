import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import { useState } from "react";
import { endMyParent, sendRequest } from "#lib/children/parentLink.ts";
import { TeenNotice } from "#lib/children/TeenNotice.tsx";
import { useChange } from "#lib/teams/useChange.ts";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { Section } from "../Section.tsx";
import { LocalDate } from "./LocalDate.tsx";

interface Link {
  email: string;
  parent: { username: string; since: string } | null;
}

/** For someone from 13 to 17: a parent who sees their lessons. */
export function ParentSection({ link, verified }: { link: Link | null; verified: boolean }) {
  const { change, busy, problem } = useChange();
  const [email, setEmail] = useState("");

  return (
    <Section id="parent" title="Your parent or guardian">
      <div className="grid gap-4 rounded-xl bg-card p-4 text-sm">
        {link && (
          <p>
            {link.parent ? (
              <>
                <strong className="font-medium">{link.parent.username}</strong> ({link.email}) has
                seen your lessons since <LocalDate date={link.parent.since} />.
              </>
            ) : (
              <>
                We emailed {link.email}. They see your lessons after they accept. The request ends
                after 7 days.
              </>
            )}
          </p>
        )}
        <TeenNotice who="teen" />
        {link ? (
          <div>
            <Button
              size="lg"
              variant="outline"
              disabled={busy}
              onClick={() => void change(() => endMyParent())}
            >
              {link.parent ? "Stop Sharing" : "Cancel Request"}
            </Button>
          </div>
        ) : verified ? (
          <form
            className="grid gap-3"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void change(() => sendRequest({ data: email }));
            }}
          >
            <LabeledField label="Parent's or guardian's email" htmlFor="parent-email">
              <Input
                id="parent-email"
                type="email"
                autoComplete="off"
                className="h-8 max-w-sm text-sm"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </LabeledField>
            <div>
              <Button type="submit" size="lg" variant="outline" disabled={busy}>
                Send Request
              </Button>
            </div>
          </form>
        ) : (
          <p>Verify your email to add a parent or guardian.</p>
        )}
        <FieldError className="text-sm">{problem}</FieldError>
      </div>
    </Section>
  );
}
