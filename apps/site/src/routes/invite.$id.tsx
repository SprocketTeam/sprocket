import { ORG_ROLE_NAMES } from "@sprocket/course";
import { Button } from "@sprocket/ui/chrome/button";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { db } from "void/db";
import { BirthMonth } from "#lib/account/BirthMonth.tsx";
import { Card } from "#lib/account/Card.tsx";
import { authClient, bornIn, confirmAge, errorOf } from "#lib/account/client.ts";
import { leave } from "#lib/account/switching.ts";
import { pageHead } from "#lib/head.ts";
import { joinOrg } from "#lib/organizations/actions.ts";
import { JoinNotice } from "#lib/organizations/JoinNotice.tsx";
import { JOIN_NOTICE } from "#lib/organizations/managed.ts";
import { invitationFor, isManagedRole } from "#lib/server/managed.ts";
import { onOneOf } from "#lib/server/managedView.ts";
import { verifiedDomains } from "#lib/server/orgAccess.ts";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { requireOrganizations } from "#lib/server/session.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";

const load = createServerFn()
  .validator(({ id, path }: { id: string; path: string }) => ({
    id: String(id),
    path: String(path),
  }))
  .handler(async ({ data: { id, path } }) => {
    const session = await requireOrganizations(getRequest());
    if (!session) return signInFirst(path);
    keepPrivate();
    const { user } = session;
    const found = await invitationFor(db, user.email, id);
    const domains = found ? await verifiedDomains(db, found.org.id) : [];
    return {
      email: user.email,
      verified: user.emailVerified,
      asksAge: !user.ageGroup,
      invitation: found && {
        id,
        role: found.role,
        organization: found.org.name,
        managed: isManagedRole(found.role),
        domains,
        onDomain: onOneOf(user.email, domains),
      },
    };
  });

export const Route = createFileRoute("/invite/$id")({
  loader: ({ location, params }) => load({ data: { id: params.id, path: location.href } }),
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.invitation
        ? `Join ${loaderData.invitation.organization}`
        : "Invitation not found",
    ),
  component: Invite,
});

const signInAgain = () =>
  leave().then(() => location.assign(`/signin?next=${encodeURIComponent(location.pathname)}`));

function Invite() {
  const { email, verified, asksAge, invitation } = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [born, setBorn] = useState({ month: "", year: "" });

  if (!invitation)
    return (
      <Card
        title="Invitation not found"
        description={`It may have expired or been canceled, or it was sent to an email other than ${email}.`}
      >
        <div>
          <Button variant="outline" size="lg" onClick={() => void signInAgain()}>
            Sign In as Someone Else
          </Button>
        </div>
      </Card>
    );

  const { id, organization, role, managed, domains, onDomain } = invitation;
  if (!verified)
    return (
      <Card
        title={`Join ${organization}`}
        description={`Verify ${email} on your Account page first. Then open this link again.`}
      >
        <div>
          <ButtonLink to="/dashboard/account" hash="security">
            Open Account
          </ButtonLink>
        </div>
      </Card>
    );

  async function accept() {
    setProblem(undefined);
    const when = bornIn(born.month, born.year);
    if (managed && asksAge && !when) return setProblem("Enter the month and year you were born.");
    if (managed && !agreed) return setProblem(`Agree to what ${organization} can do first.`);
    setBusy(true);
    try {
      if (managed && asksAge && when) await confirmAge(when.year, when.month);
      const { slug } = await joinOrg({ data: { id, agreed: managed ? JOIN_NOTICE : null } });
      await navigate({ to: "/dashboard/organizations/$slug", params: { slug } });
    } catch (error) {
      setProblem(errorOf(error, "Couldn't join."));
      setBusy(false);
    }
  }

  async function decline() {
    await authClient.organization.rejectInvitation({ invitationId: id });
    await navigate({ to: "/" });
  }

  return (
    <Card
      title={`Join ${organization}`}
      description={
        managed
          ? `${organization} invited you as ${role === "member" ? "a member" : `an ${ORG_ROLE_NAMES[role].toLowerCase()}`}. Your account, ${email}, stays yours, and you can leave at any time.`
          : `You're invited as an owner. You run the organization, and your account stays your own.`
      }
      problem={problem}
    >
      {managed && (
        <>
          <JoinNotice member={role === "member"} onDomain={onDomain} />
          {domains.length > 0 && !onDomain && (
            <p className="rounded-xl bg-card p-4 text-sm">
              To keep this account out of it, ask {organization} for an account on{" "}
              {new Intl.ListFormat("en-US", { type: "disjunction" }).format(domains)} instead. It
              manages that one, and can see and manage everything in it.
            </p>
          )}
          {asksAge && (
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-medium">When were you born?</legend>
              <BirthMonth
                month={born.month}
                year={born.year}
                onChange={(change) => setBorn((now) => ({ ...now, ...change }))}
              />
            </fieldset>
          )}
          <LabeledCheckbox
            label={`I agree to what ${organization} can do`}
            checked={agreed}
            onChange={setAgreed}
          />
        </>
      )}
      <div className="flex gap-2">
        <Button size="lg" disabled={busy} onClick={() => void accept()}>
          Join
        </Button>
        <Button variant="ghost" size="lg" disabled={busy} onClick={() => void decline()}>
          Decline
        </Button>
      </div>
    </Card>
  );
}
