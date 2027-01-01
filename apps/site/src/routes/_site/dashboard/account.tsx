import { accountName } from "@sprocket/course";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { db, eq } from "void/db";
import { ConnectedApps } from "#lib/account/apps/ConnectedApps.tsx";
import type { Provider } from "#lib/account/client.ts";
import { SIGN_OUT } from "#lib/account/switching.ts";
import { FullAccount } from "#lib/account/FullAccount.tsx";
import { Section } from "#lib/account/Section.tsx";
import { ManagedNotice } from "#lib/children/ManagedNotice.tsx";
import { BanNotice } from "#lib/account/sections/BanNotice.tsx";
import { sessionAndBan } from "#lib/server/bansSession.ts";
import { DeleteSection } from "#lib/account/sections/DeleteSection.tsx";
import { DevicesSection } from "#lib/account/sections/DevicesSection.tsx";
import { DownloadSection } from "#lib/account/sections/DownloadSection.tsx";
import { OrganizationsSection } from "#lib/account/sections/OrganizationsSection.tsx";
import { ParentSection } from "#lib/account/sections/ParentSection.tsx";
import { PlanSection } from "#lib/account/sections/PlanSection.tsx";
import { SignInSection } from "#lib/account/sections/SignInSection.tsx";
import { UnusedAccount } from "#lib/account/sections/UnusedAccount.tsx";
import { TeenAccount } from "#lib/account/TeenAccount.tsx";
import { readHome } from "#lib/dashboard/home.ts";
import { StartPage } from "#lib/dashboard/StartPage.tsx";
import { ErrorBoundary } from "#lib/ErrorNotice.tsx";
import { pageHead } from "#lib/head.ts";
import { logError } from "#lib/logError.ts";
import { Page } from "#lib/Page.tsx";
import { BlockedPeople } from "#lib/people/BlockedPeople.tsx";
import { OnlineStatus } from "#lib/people/OnlineStatus.tsx";
import { RANK } from "#lib/profile/rank.ts";
import { ProfileEditor } from "#lib/profile/ProfileEditor.tsx";
import {
  appRefusal,
  appsOpen,
  auth,
  childAccountsOpen,
  socialProviders,
} from "#lib/server/auth.ts";
import { isChild, teenFrom } from "#lib/server/childAccounts.ts";
import { blockedBy, mayMeet } from "#lib/server/follows.ts";
import { ManagedAccount } from "#lib/organizations/ManagedAccount.tsx";
import { emailManagedBy } from "#lib/server/managed.ts";
import { managedView } from "#lib/server/managedView.ts";
import { homeOf } from "#lib/server/home.ts";
import { organizationsOpen } from "#lib/server/organizations.ts";
import { getRequest, signInFirst } from "#lib/server/page.ts";
import { parentOf } from "#lib/server/parentLinks.ts";
import { planFor } from "#lib/server/plan.ts";
import { presenceOf } from "#lib/server/presence.ts";
import { bioReviewOf, profileOf } from "#lib/server/profile.ts";
import { ButtonAnchor, ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { sessionOf } from "#lib/server/session.ts";
import { unusedYearsOf } from "#lib/server/unused.ts";
import { usernameSignInOffBy } from "#lib/server/usernamePolicy.ts";
import { renamesLeft } from "#lib/server/usernames.ts";
import { canSwitch } from "#lib/server/teenAccounts.ts";
import * as schema from "../../../../db/schema.ts";

const load = createServerFn()
  .validator((path: unknown) => String(path))
  .handler(async ({ data: path }) => {
    const request = getRequest();
    const session = await sessionOf(request);
    if (!session) return signInFirst(path);
    const { ban } = await sessionAndBan(request);
    const { user } = session;
    const headers = request.headers;
    const child = isChild(user);
    const open = organizationsOpen(user.email) && !child;
    // A section that can't load says so, and the rest of the page still shows.
    const failed: { plan?: string; organizations?: string; security?: string; apps?: string } = {};
    const section = <T,>(name: keyof typeof failed, data: Promise<T>) =>
      data.catch((error: unknown) => {
        failed[name] = logError(error, `/dashboard/account ${name}`).id;
        return null;
      });
    const signIn = async () => {
      // The server refuses a child's session the lists below, and the password is the only way in.
      if (child) {
        const [found] = await db
          .select({ id: schema.account.id })
          .from(schema.account)
          .where(eq(schema.account.userId, user.id));
        return {
          passwordId: found?.id ?? null,
          others: 0,
          twoFactor: false,
          connected: [],
          passkeys: [],
        };
      }
      const [accounts, passkeys] = await Promise.all([
        auth().api.listUserAccounts({ headers }),
        auth().api.listPasskeys({ headers }),
      ]);
      return {
        passwordId: accounts.find((a) => a.providerId === "credential")?.id ?? null,
        others: accounts.filter((a) => a.providerId !== "credential").length + passkeys.length,
        twoFactor: !!user.twoFactorEnabled,
        connected: accounts.flatMap(({ id, providerId }): { id: string; provider: Provider }[] =>
          providerId === "google" || providerId === "github" ? [{ id, provider: providerId }] : [],
        ),
        passkeys: passkeys.map((p) => ({
          id: p.id,
          name: p.name || "Passkey",
          since: p.createdAt ? new Date(p.createdAt).toISOString() : null,
        })),
      };
    };
    const apps = async () => ({
      ...(await auth().api.listApps({ headers })),
      refused: (await appRefusal(user)) !== null,
    });
    const adultFrom = async () => {
      if (user.ageGroup !== "teen" && !child) return null;
      const [row] = await db
        .select({ from: schema.user.adultFrom })
        .from(schema.user)
        .where(eq(schema.user.id, user.id));
      return row?.from ?? null;
    };
    const [
      plan,
      sessions,
      orgs,
      security,
      myApps,
      home,
      from,
      profile,
      bioReview,
      presence,
      meets,
      blocked,
      unusedYears,
      managed,
      renames,
      usernameOffBy,
      parent,
      emailOrganization,
    ] = await Promise.all([
      section("plan", planFor(user.id)),
      // Better Auth only lists sessions for one under a day old; an older one sees just itself.
      auth()
        .api.listSessions({ headers })
        .catch(() => [session.session]),
      open ? section("organizations", auth().api.listOrganizations({ headers })) : null,
      section("security", signIn()),
      appsOpen() && !child ? section("apps", apps()) : null,
      homeOf(user.id).catch(() => readHome(null)),
      adultFrom(),
      profileOf(user.id).catch(() => null),
      bioReviewOf(user.id).catch(() => null),
      presenceOf(db, user.id).catch(() => null),
      mayMeet(db, user.id).catch(() => false),
      blockedBy(db, user.id).catch(() => []),
      child ? null : unusedYearsOf(db, user.id),
      open ? managedView(db, user.id, childAccountsOpen()) : null,
      auth().$context.then(({ adapter }) => renamesLeft(adapter, user.id)),
      usernameSignInOffBy(db, user.id),
      user.ageGroup === "teen" ? parentOf(db, user.id) : null,
      emailManagedBy(db, user.id),
    ]);
    return {
      user: {
        name: user.name,
        email: child ? "" : user.email,
        emailVerified: user.emailVerified,
        username: user.username ?? "",
        usernameSignIn: !!user.usernameSignIn,
        ageGroup: user.ageGroup ?? null,
      },
      ban:
        ban?.kind === "sharing" && ban.until
          ? { reason: ban.reason, until: ban.until.toISOString() }
          : null,
      children: user.ageGroup === "adult" && childAccountsOpen(),
      canSwitch: !child && canSwitch(from, new Date()),
      parent,
      canBeTeen: child && !!from && canSwitch(teenFrom(from), new Date()),
      usernameOffBy,
      emailManagedBy: emailOrganization,
      home,
      renames: { left: renames.left, next: renames.next?.toISOString() ?? null },
      providers: child ? [] : (Object.keys(socialProviders()) as Provider[]),
      profile:
        profile && !profile.hidden
          ? {
              color: profile.color,
              bio: profile.bio,
              visible: profile.visible,
              projects: profile.projects,
              named: profile.named,
              adult: profile.adult,
            }
          : null,
      bioReview: profile && !profile.hidden && !profile.teen ? bioReview : null,
      presence:
        presence && (meets || presence.organizations.length)
          ? { ...presence, friends: meets }
          : null,
      blocked: meets ? blocked : [],
      unusedYears,
      managed,
      failed,
      security,
      apps: myApps,
      plan: plan?.plan.id ?? null,
      sessions: sessions.map((s) => ({
        id: s.id,
        userAgent: s.userAgent ?? null,
        createdAt: new Date(s.createdAt).toISOString(),
        current: s.id === session.session.id,
      })),
      organizations: open
        ? (orgs ?? []).map((org) => ({ id: org.id, name: org.name, slug: org.slug }))
        : null,
    };
  });

export const Route = createFileRoute("/_site/dashboard/account")({
  validateSearch: (search: { error?: string }) => search,
  loader: ({ location }) => load({ data: location.pathname + location.searchStr }),
  head: () => pageHead("Account"),
  component: Account,
});

function Account() {
  const data = Route.useLoaderData();
  const { error } = Route.useSearch();
  const { user, failed, security, organizations, apps } = data;
  const teen = user.ageGroup === "teen";
  // Under 13 (ADR 0079): no email, passkeys, or plans of their own.
  const child = user.ageGroup === "child";
  return (
    <Page
      title="Account"
      description={`${accountName(user)} (${RANK})`}
      narrow
      actions={
        <ButtonAnchor size="lg" variant="outline" href={SIGN_OUT}>
          Sign Out
        </ButtonAnchor>
      }
    >
      {data.ban && <BanNotice {...data.ban} />}
      {child && <ManagedNotice />}
      {data.managed && (
        <ErrorBoundary title="Couldn't load who manages your account">
          <ManagedAccount view={data.managed} />
        </ErrorBoundary>
      )}
      <ErrorBoundary title="Couldn't load your profile">
        <ProfileEditor
          user={user}
          renames={data.renames}
          teen={teen || child}
          profile={data.profile}
          bioReview={data.bioReview}
        />
      </ErrorBoundary>
      {data.presence && (
        <ErrorBoundary>
          <OnlineStatus {...data.presence} />
        </ErrorBoundary>
      )}
      {data.blocked.length > 0 && (
        <ErrorBoundary>
          <BlockedPeople people={data.blocked} />
        </ErrorBoundary>
      )}
      <ErrorBoundary>
        <Section id="home" title="Home">
          <div className="rounded-xl bg-card p-4">
            <StartPage start={data.home.start} />
          </div>
        </Section>
      </ErrorBoundary>
      <ErrorBoundary title="Couldn't load how you sign in">
        <SignInSection
          email={user.email}
          emailVerified={user.emailVerified}
          emailManagedBy={data.emailManagedBy}
          child={child}
          usernameSignIn={user.usernameSignIn}
          usernameOffBy={data.usernameOffBy}
          security={security}
          providers={data.providers}
          linkError={error}
          failed={failed.security}
        />
      </ErrorBoundary>
      <ErrorBoundary title="Couldn't load your plan">
        <PlanSection plan={data.plan} child={child} failed={failed.plan} />
      </ErrorBoundary>
      {child && data.canBeTeen && (
        <ErrorBoundary>
          <TeenAccount />
        </ErrorBoundary>
      )}
      {data.parent && (
        <ErrorBoundary title="Couldn't load your parent or guardian">
          <ParentSection link={data.parent.link} verified={user.emailVerified} />
        </ErrorBoundary>
      )}
      {teen && data.canSwitch && (
        <ErrorBoundary>
          <FullAccount />
        </ErrorBoundary>
      )}
      {data.children && (
        <ErrorBoundary>
          <Section
            title="Children"
            description="Make accounts for your children under 13, and see their projects, lessons, and sign-ins."
          >
            <div>
              <ButtonLink to="/dashboard/children" variant="outline">
                Manage Children
              </ButtonLink>
            </div>
          </Section>
        </ErrorBoundary>
      )}
      {organizations && (
        <ErrorBoundary title="Couldn't load your organizations">
          <OrganizationsSection organizations={organizations} failed={failed.organizations} />
        </ErrorBoundary>
      )}
      {!!apps?.connected.length && (
        <ErrorBoundary title="Couldn't load your apps">
          <ConnectedApps apps={apps.connected} />
        </ErrorBoundary>
      )}
      <ErrorBoundary title="Couldn't load your devices">
        <DevicesSection sessions={data.sessions} />
      </ErrorBoundary>
      <ErrorBoundary>
        <DownloadSection />
      </ErrorBoundary>
      <ErrorBoundary>
        <DeleteSection>
          {!child && <UnusedAccount years={data.unusedYears} verified={user.emailVerified} />}
        </DeleteSection>
      </ErrorBoundary>
    </Page>
  );
}
