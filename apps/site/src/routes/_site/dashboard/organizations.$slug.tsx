import { Alert, AlertDescription, AlertTitle } from "@sprocket/ui/chrome/alert";
import { ORG_ROLE_NAMES } from "@sprocket/course";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { db } from "void/db";
import { CreateAccounts } from "#lib/account/org/CreateAccounts.tsx";
import { Domain, LeavingRules } from "#lib/account/org/Rules.tsx";
import { Invitations } from "#lib/account/org/Invitations.tsx";
import { OrgPlan } from "#lib/account/org/OrgPlan.tsx";
import { OrgSettings } from "#lib/account/org/OrgSettings.tsx";
import { Leaving, People, Requests } from "#lib/account/org/People.tsx";
import { SingleSignOn } from "#lib/account/org/SingleSignOn.tsx";
import { pageHead } from "#lib/head.ts";
import { MadeNotice } from "#lib/organizations/MadeNotice.tsx";
import { OrgStatusBadge } from "#lib/organizations/OrgStatusBadge.tsx";
import { Page } from "#lib/Page.tsx";
import { orgPage } from "#lib/server/orgPage.ts";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { requireOrganizations } from "#lib/server/session.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";

// One that isn't yours is not found, the same as one that doesn't exist.
const load = createServerFn()
  .validator(({ slug, path }: { slug: string; path: string }) => ({
    slug: String(slug),
    path: String(path),
  }))
  .handler(async ({ data }) => {
    const session = await requireOrganizations(getRequest());
    if (!session) return signInFirst(data.path);
    const page = await orgPage(db, session.user.id, data.slug);
    if (!page) throw notFound();
    keepPrivate();
    return page;
  });

export const Route = createFileRoute("/_site/dashboard/organizations/$slug")({
  loader: ({ params, location }) => load({ data: { slug: params.slug, path: location.href } }),
  head: ({ loaderData }) => (loaderData ? pageHead(loaderData.org.name) : {}),
  component: OrganizationPage,
});

const TABS = [
  { value: "people", label: "People", managers: false },
  { value: "invitations", label: "Add People", managers: true },
  { value: "sso", label: "Single Sign-On", managers: true },
  { value: "plan", label: "Plan", managers: true },
  { value: "settings", label: "Settings", managers: true },
];

function OrganizationPage() {
  const page = Route.useLoaderData();
  const { org, me, role, online, offlineAllowed, domains, managed } = page;
  const manage = role === "owner" || role === "admin";
  const count = org.members.length;
  const [tab, setTab] = useState("people");
  /** Set when the Plan tab goes to the part of Settings that cancels it. */
  const [canceling, setCanceling] = useState(false);
  useEffect(() => {
    if (tab !== "settings" || !canceling) return;
    document.getElementById("cancel")?.scrollIntoView({ block: "center" });
    setCanceling(false);
  }, [tab, canceling]);
  return (
    <Page
      narrow
      title={org.name}
      description={
        role === "member"
          ? ORG_ROLE_NAMES[role]
          : `${ORG_ROLE_NAMES[role]}, ${count} ${count === 1 ? "person" : "people"}${
              org.seats ? ` of ${org.seats}` : ""
            }`
      }
      back={
        <Link to="/dashboard/organizations" className="text-sm text-muted-fg hover:text-fg">
          Organizations
        </Link>
      }
      actions={<OrgStatusBadge status={org.status} />}
    >
      {org.status === "pending" && manage && (
        <Alert className="p-4 text-sm">
          <AlertTitle>In review</AlertTitle>
          <AlertDescription className="text-sm">
            We're checking this organization. You can invite people and set up single sign-on now;
            members get its plan and can sign in with it once it's approved.
          </AlertDescription>
        </Alert>
      )}
      {org.status === "suspended" && (
        <Alert variant="destructive" className="p-4 text-sm">
          <AlertTitle>Suspended</AlertTitle>
          <AlertDescription className="text-sm">
            No one can sign in with this organization.
          </AlertDescription>
        </Alert>
      )}
      {role === "member" ? (
        <div className="grid gap-3 text-sm">
          {managed?.made ? (
            <MadeNotice organization={org.name} />
          ) : (
            <p>
              Your account is yours. Instructors and admins can see your name or username, and your
              email.
              {org.status === "approved" && " Admins can also see when you're online."} They can't
              open your own projects, or see your lesson progress, settings, or password.
            </p>
          )}
          {managed && (
            <div>
              <ButtonLink to="/dashboard/account" hash="managed" variant="outline">
                Your Account
              </ButtonLink>
            </div>
          )}
        </div>
      ) : (
        <Tabs value={tab} onValueChange={(next) => next && setTab(next)} className="gap-6">
          <TabsList>
            {TABS.filter((tab) => manage || !tab.managers).map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value}>
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="people" className="grid gap-8">
            <Requests organizationId={org.id} me={me} requests={page.requests} />
            <People org={org} me={me} manage={manage} online={online} />
            <Leaving organizationId={org.id} leaving={page.leaving} />
          </TabsContent>
          {manage && (
            <>
              <TabsContent value="invitations" className="grid gap-8">
                <CreateAccounts org={org} domains={domains} />
                <Invitations org={org} owner={role === "owner"} />
              </TabsContent>
              <TabsContent value="sso">
                <SingleSignOn org={org} />
              </TabsContent>
              <TabsContent value="plan">
                {page.plan && (
                  <OrgPlan
                    plan={page.plan}
                    approved={org.status === "approved"}
                    people={count}
                    seats={org.seats}
                    onCancel={
                      role === "owner"
                        ? () => {
                            setCanceling(true);
                            setTab("settings");
                          }
                        : undefined
                    }
                  />
                )}
              </TabsContent>
              <TabsContent value="settings" className="grid gap-8">
                <LeavingRules organizationId={org.id} rules={page.rules} />
                <Domain organizationId={org.id} domain={page.domain} suggested={org.domain} />
                <OrgSettings org={org} owner={role === "owner"} offlineAllowed={offlineAllowed} />
              </TabsContent>
            </>
          )}
        </Tabs>
      )}
    </Page>
  );
}
