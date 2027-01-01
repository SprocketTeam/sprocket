import { FieldError } from "@sprocket/ui/chrome/field";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { errorOf } from "#lib/account/client.ts";
import { Section } from "#lib/account/Section.tsx";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { appearOffline } from "./actions.ts";

const names = new Intl.ListFormat("en", { type: "conjunction" });

/** On Account: who sees when they're online, and the choice to appear offline. */
export function OnlineStatus({
  offline,
  organizations,
  friends,
}: {
  offline: boolean;
  organizations: { name: string; offlineAllowed: boolean }[];
  /** Whether this account can have friends. */
  friends: boolean;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState<string>();
  const asked = organizations.filter((org) => org.offlineAllowed).map((org) => org.name);
  const always = organizations.filter((org) => !org.offlineAllowed).map((org) => org.name);

  async function change(next: boolean) {
    setProblem(undefined);
    try {
      await appearOffline({ data: { offline: next } });
      await router.invalidate();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't save. Try again."));
    }
  }

  return (
    <Section id="online" title="Online Status">
      <div className="grid gap-3 rounded-xl bg-card p-4 text-sm">
        {friends && (
          <p>Friends can see when you're online: people you follow who follow you back.</p>
        )}
        {asked.length > 0 && <p>The admins of {names.format(asked)} can see when you're online.</p>}
        {always.length > 0 && (
          <p>
            The admins of {names.format(always)} can see when you're online, even if you appear
            offline.
          </p>
        )}
        {(friends || asked.length > 0) && (
          <LabeledCheckbox
            label="Appear offline"
            checked={offline}
            onChange={(next) => void change(next)}
          />
        )}
        <FieldError className="text-sm">{problem}</FieldError>
      </div>
    </Section>
  );
}
