import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { closeOrg } from "#lib/organizations/actions.ts";
import { GRACE_DAYS } from "#lib/organizations/managed.ts";
import { allowOffline } from "#lib/people/actions.ts";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { authClient, errorOf } from "../client.ts";
import type { Organization } from "../org.ts";
import { cleanDomain, DOMAIN_PATTERN } from "../orgStatus.ts";
import { Section } from "../Section.tsx";

export function OrgSettings({
  org,
  owner,
  offlineAllowed,
}: {
  org: Organization;
  owner: boolean;
  offlineAllowed: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(org.name);
  const [domain, setDomain] = useState(org.domain ?? "");
  const [seats, setSeats] = useState(org.seats ? String(org.seats) : "");
  const [offline, setOffline] = useState(offlineAllowed);
  const [problem, setProblem] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closingProblem, setClosingProblem] = useState<string>();

  async function save() {
    setProblem(undefined);
    setSaved(false);
    const cleaned = cleanDomain(domain);
    if (!name.trim()) return setProblem("Enter a name.");
    if (cleaned && !DOMAIN_PATTERN.test(cleaned))
      return setProblem("Enter an email domain like example.org.");
    const { error } = await authClient.organization.update({
      organizationId: org.id,
      data: { name: name.trim(), domain: cleaned || undefined, seats: Number(seats) || 0 },
    });
    if (error) return setProblem(error.message ?? "Couldn't save.");
    if (offline !== offlineAllowed)
      try {
        await allowOffline({ data: { organizationId: org.id, allowed: offline } });
      } catch (failed) {
        return setProblem(errorOf(failed, "Couldn't save."));
      }
    setSaved(true);
    await router.invalidate();
  }

  async function remove() {
    setClosing(true);
    setClosingProblem(undefined);
    try {
      // Its teams go first, a few with each call.
      while (!(await closeOrg({ data: { organizationId: org.id } })).done);
    } catch (error) {
      setClosing(false);
      return setClosingProblem(errorOf(error, "Couldn't delete the organization."));
    }
    // A list loaded before this still has it.
    router.clearCache();
    // Everyone in it is signed out.
    location.assign("/signin?next=/dashboard/organizations");
  }

  return (
    <div className="grid gap-8">
      <Section title="Organization">
        <form
          className="grid gap-4 rounded-xl bg-card p-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <LabeledField label="Name" htmlFor="settings-name">
            <Input
              id="settings-name"
              className="h-8 text-sm"
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </LabeledField>
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <LabeledField label="Email domain" htmlFor="settings-domain">
              <Input
                id="settings-domain"
                className="h-8 text-sm"
                value={domain}
                onChange={(event) => setDomain(event.target.value)}
              />
            </LabeledField>
            <LabeledField label="Members" htmlFor="settings-seats">
              <Input
                id="settings-seats"
                className="h-8 text-sm"
                inputMode="numeric"
                maxLength={6}
                value={seats}
                onChange={(event) => setSeats(event.target.value.replace(/\D/g, ""))}
              />
            </LabeledField>
          </div>
          <LabeledCheckbox
            label="Members can appear offline to admins"
            checked={offline}
            onChange={setOffline}
          />
          <FieldError className="text-sm">{problem}</FieldError>
          <div className="flex items-center gap-3">
            <Button type="submit" size="lg" variant="outline">
              Save
            </Button>
            {saved && <span className="text-sm text-muted-fg">Saved</span>}
          </div>
        </form>
      </Section>
      {owner && (
        <Section
          id="cancel"
          title="Cancel organization"
          description={`Cancels the plan and deletes the organization. Ends everyone's time in the organization. Accounts it made are deleted after ${GRACE_DAYS} days, unless they become personal ones.`}
        >
          <div className="flex items-center gap-3">
            <Button
              size="lg"
              variant="destructive"
              disabled={closing}
              confirm={{
                title: `Cancel the plan and delete ${org.name}?`,
                description:
                  "Everyone is removed and signed out, and single sign-on stops working. The organization's teams are deleted, and their projects go to your trash for 30 days. This can't be undone.",
                action: "Delete Organization",
              }}
              onClick={() => void remove()}
            >
              {closing ? "Deleting…" : "Cancel Organization…"}
            </Button>
            <FieldError className="text-sm">{closingProblem}</FieldError>
          </div>
        </Section>
      )}
    </div>
  );
}
