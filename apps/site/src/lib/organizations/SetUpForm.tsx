import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "#lib/account/client.ts";
import { cleanDomain, DOMAIN_PATTERN, slugify } from "#lib/account/orgStatus.ts";
import { useSite } from "#lib/site.ts";
import { LabeledField } from "#lib/ui/LabeledField.tsx";

export function SetUpForm() {
  const router = useRouter();
  const { origin } = useSite();
  const [name, setName] = useState("");
  /** Null until they change it, so it follows the name. */
  const [slug, setSlug] = useState<string | null>(null);
  const [domain, setDomain] = useState("");
  const [seats, setSeats] = useState("");
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const address = slug ?? slugify(name);

  async function submit() {
    setProblem(undefined);
    const cleaned = cleanDomain(domain);
    if (!name.trim()) return setProblem("Enter a name.");
    if (!address) return setProblem("Enter an address.");
    if (cleaned && !DOMAIN_PATTERN.test(cleaned))
      return setProblem("Enter an email domain like example.org.");
    setBusy(true);
    const { data: created, error } = await authClient.organization.create({
      name: name.trim(),
      slug: address,
      domain: cleaned || undefined,
      seats: Number(seats) || 0,
    });
    setBusy(false);
    if (error || !created)
      return setProblem(
        error?.code === "ORGANIZATION_ALREADY_EXISTS" || error?.code === "SLUG_IS_TAKEN"
          ? "That address is taken. Try another."
          : (error?.message ?? "Couldn't set up the organization."),
      );
    await router.navigate({ to: "/dashboard/organizations/$slug", params: { slug: created.slug } });
  }

  return (
    <form
      className="grid gap-4 content-start rounded-xl bg-card p-5 sm:p-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <LabeledField label="Name" htmlFor="org-name">
        <Input
          id="org-name"
          className="h-8 text-sm"
          autoComplete="organization"
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </LabeledField>
      <LabeledField
        label="Address"
        htmlFor="org-slug"
        description={`${new URL(origin).host}/dashboard/organizations/${address || "your-organization"}`}
      >
        <Input
          id="org-slug"
          className="h-8 text-sm"
          maxLength={36}
          value={address}
          onChange={(event) => setSlug(slugify(event.target.value))}
        />
      </LabeledField>
      <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
        <LabeledField
          label="Email domain"
          htmlFor="org-domain"
          description="The part after @ in its members' emails."
        >
          <Input
            id="org-domain"
            className="h-8 text-sm"
            placeholder="example.org"
            value={domain}
            onChange={(event) => setDomain(event.target.value)}
          />
        </LabeledField>
        <LabeledField label="Members" htmlFor="org-seats">
          <Input
            id="org-seats"
            className="h-8 text-sm"
            inputMode="numeric"
            maxLength={6}
            value={seats}
            onChange={(event) => setSeats(event.target.value.replace(/\D/g, ""))}
          />
        </LabeledField>
      </div>
      <FieldError className="text-sm">{problem}</FieldError>
      <div>
        <Button type="submit" size="lg" disabled={busy}>
          Set Up Organization
        </Button>
      </div>
    </form>
  );
}
