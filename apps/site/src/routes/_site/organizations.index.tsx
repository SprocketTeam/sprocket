import { FEATURE_NAMES, PLANS } from "@sprocket/course";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { getRequest } from "#lib/server/page.ts";
import { requireOrganizations } from "#lib/server/session.ts";
import { SetUpForm } from "#lib/organizations/SetUpForm.tsx";
import { useSite } from "#lib/site.ts";
import { ButtonAnchor, ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { PageSection } from "#lib/ui/PageSection.tsx";

// Hidden from the public until organizations open (ADR 0049).
const load = createServerFn().handler(async () => {
  await requireOrganizations(getRequest());
  return true;
});

export const Route = createFileRoute("/_site/organizations/")({
  loader: () => load(),
  head: ({ loaderData }) => (loaderData ? pageHead("Organizations") : {}),
  component: Organizations,
});

const POINTS = [
  {
    title: "One sign-in",
    body: "Connect Google Workspace, Microsoft Entra ID, Clever, ClassLink, or any SAML identity provider. People sign in with the email they already have.",
  },
  {
    title: "Roles",
    body: "Owners and admins manage people and settings, instructors see the roster and lesson solutions, and members learn and build.",
  },
  {
    title: "Plus for everyone",
    body: "Every member gets extra Academy content, AI integration (soon), and room to spare in Sprocket Cloud.",
  },
  {
    title: "Private by default",
    body: "No ads, no tracking, and no training AI on anyone's work. Personal projects stay on each person's device unless they publish them.",
  },
];

function Organizations() {
  const { account } = useSite();
  return (
    <Page
      title="Sprocket for your organization"
      description="Accounts for a whole school, club, or company, with single sign-on and roles. Fill in the form, and members can sign in once we've checked it, usually within a few days."
    >
      <div className="flex flex-wrap gap-3">
        <ButtonAnchor href="#set-up" hero>
          Set Up an Organization
        </ButtonAnchor>
        {account?.organizations && (
          <ButtonLink to="/dashboard/organizations" variant="secondary" hero>
            Your Organizations
          </ButtonLink>
        )}
      </div>

      <section className="grid gap-4 sm:grid-cols-2">
        {POINTS.map((point) => (
          <div key={point.title} className="rounded-xl bg-card p-5">
            <h2 className="font-heading font-medium">{point.title}</h2>
            <p className="mt-0.5 text-sm text-pretty text-muted-fg">{point.body}</p>
          </div>
        ))}
      </section>

      <PageSection title="Plans">
        <div className="grid gap-4 md:grid-cols-3">
          {Object.values(PLANS).map((plan) => (
            <div key={plan.id} className="flex flex-col gap-4 rounded-xl bg-card p-5">
              <div>
                <h3 className="font-heading font-medium">{plan.name}</h3>
                <p className="text-sm text-muted-fg">
                  {plan.price ?? (plan.available ? "Ask us" : "Coming later")}
                </p>
              </div>
              <p className="text-sm">{plan.summary}</p>
              <ul className="flex flex-col gap-1.5 text-sm text-muted-fg">
                {[...plan.highlights, ...plan.features.map((f) => FEATURE_NAMES[f])].map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </PageSection>

      <section id="set-up" className="grid scroll-mt-20 gap-6 lg:grid-cols-[1fr_1.4fr] lg:gap-16">
        <div className="grid content-start gap-3">
          <h2 className="font-heading text-2xl font-semibold tracking-tight">
            Set up an organization
          </h2>
          <p className="text-pretty text-muted-fg">
            You'll be its owner. You can invite people right away. They get its plan and single
            sign-on once we've checked it.
          </p>
        </div>
        {account?.organizations ? (
          <SetUpForm />
        ) : (
          <div className="grid content-start justify-items-start gap-4 rounded-xl bg-card p-5">
            {account ? (
              <p className="text-sm">Your account can't set up an organization.</p>
            ) : (
              <>
                <p className="text-sm">Sign in first, so the organization has an owner.</p>
                <ButtonAnchor href={`/signin?next=${encodeURIComponent("/organizations#set-up")}`}>
                  Sign In
                </ButtonAnchor>
              </>
            )}
          </div>
        )}
      </section>
    </Page>
  );
}
