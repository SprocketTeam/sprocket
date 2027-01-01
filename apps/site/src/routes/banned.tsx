import { Button } from "@sprocket/ui/chrome/button";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { db, eq } from "void/db";
import { Card } from "#lib/account/Card.tsx";
import { authClient, errorOf, problemOf } from "#lib/account/client.ts";
import { everything } from "#lib/account/everything.ts";
import { browserName } from "#lib/account/sections/browserName.ts";
import { LocalDate } from "#lib/account/sections/LocalDate.tsx";
import { pageHead } from "#lib/head.ts";
import { APPEALS } from "#lib/server/bans.ts";
import { sessionAndBan } from "#lib/server/bansSession.ts";
import { isChild } from "#lib/server/childAccounts.ts";
import { homeOf } from "#lib/server/home.ts";
import { getRequest, goTo, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { planFor } from "#lib/server/plan.ts";
import { profileOf } from "#lib/server/profile.ts";
import { useSiteLinks } from "#lib/site.ts";
import { SIGN_OUT } from "#lib/account/switching.ts";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";
import * as schema from "../../db/schema.ts";

/** Whoever is signed in and banned. Anyone else goes to another page. */
async function banned() {
  const { session, ban } = await sessionAndBan(getRequest());
  if (!session) return signInFirst("/banned");
  if (ban?.kind !== "account") return goTo("/dashboard/account");
  return { user: session.user, ban };
}

const load = createServerFn().handler(async () => {
  keepPrivate();
  const { user, ban } = await banned();
  return {
    username: user.username ?? "",
    reason: ban.reason,
    since: ban.since.toISOString(),
    until: ban.until?.toISOString() ?? null,
    appeals: APPEALS,
  };
});

/** The site's part of the download. The account server refuses a banned session its own lists. */
const accountDetails = createServerFn().handler(async () => {
  const { user, ban } = await banned();
  const mine = user.id;
  const [plan, home, profile, ways, passkeys, sessions, organizations, apps] = await Promise.all([
    planFor(mine),
    homeOf(mine),
    profileOf(mine),
    db
      .select({ provider: schema.account.providerId })
      .from(schema.account)
      .where(eq(schema.account.userId, mine)),
    db
      .select({ name: schema.passkey.name, since: schema.passkey.createdAt })
      .from(schema.passkey)
      .where(eq(schema.passkey.userId, mine)),
    db
      .select({ device: schema.session.userAgent, since: schema.session.createdAt })
      .from(schema.session)
      .where(eq(schema.session.userId, mine)),
    db
      .select({ name: schema.organization.name, role: schema.member.role })
      .from(schema.member)
      .innerJoin(schema.organization, eq(schema.member.organizationId, schema.organization.id))
      .where(eq(schema.member.userId, mine)),
    db
      .select({
        name: schema.oauthClient.name,
        project: schema.oauthClient.softwareId,
        redirects: schema.oauthClient.redirectUris,
      })
      .from(schema.oauthClient)
      .where(eq(schema.oauthClient.userId, mine)),
  ]);
  return {
    name: user.name,
    username: user.username ?? "",
    email: isChild(user) ? "" : user.email,
    createdAt: new Date(user.createdAt).toISOString(),
    profile: profile && { color: profile.color, bio: profile.bio },
    home,
    plan: plan.plan.id,
    signIn: {
      ways: ways.map((way) => way.provider),
      twoFactor: !!user.twoFactorEnabled,
      passkeys: passkeys.map((p) => ({ name: p.name, since: p.since?.toISOString() ?? null })),
    },
    organizations,
    apps: apps.map((app) => ({ ...app, redirects: app.redirects ?? [] })),
    devices: sessions.map((s) => ({
      device: browserName(s.device),
      since: s.since.toISOString(),
    })),
    ban: { reason: ban.reason, since: ban.since.toISOString() },
  };
});

export const Route = createFileRoute("/banned")({
  loader: () => load(),
  head: () => pageHead("Account banned"),
  component: Banned,
});

function Banned() {
  const { username, reason, since, until, appeals } = Route.useLoaderData();
  const { studio } = useSiteLinks();
  const [downloading, setDownloading] = useState<string>();
  const [problem, setProblem] = useState<string>();

  async function download() {
    setProblem(undefined);
    setDownloading("Downloading…");
    try {
      const zip = await everything(studio, await accountDetails(), (done, total) => {
        if (total) setDownloading(`Downloading ${done} of ${total}…`);
      });
      const url = URL.createObjectURL(zip);
      Object.assign(document.createElement("a"), { href: url, download: "Sprocket.zip" }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      setProblem(errorOf(error, "Couldn't download your data."));
    }
    setDownloading(undefined);
  }

  async function deleteAccount() {
    setProblem(undefined);
    const { error } = await authClient.deleteUser({ callbackURL: "/" });
    if (!error) return location.assign("/");
    setProblem(problemOf(error, "Couldn't delete your account."));
  }

  const subject = encodeURIComponent(`Appeal for @${username}`);
  return (
    <Card title="Your account is banned" problem={problem}>
      <dl className="grid gap-3 rounded-xl bg-card p-4 text-sm">
        <div>
          <dt className="text-muted-fg">Account</dt>
          <dd>@{username}</dd>
        </div>
        <div>
          <dt className="text-muted-fg">Why</dt>
          <dd className="whitespace-pre-wrap wrap-anywhere">{reason}</dd>
        </div>
        <div>
          <dt className="text-muted-fg">Banned on</dt>
          <dd>
            <LocalDate date={since} />
          </dd>
        </div>
        <div>
          <dt className="text-muted-fg">Ends</dt>
          <dd>{until ? <LocalDate date={until} /> : "Never, unless an appeal is accepted"}</dd>
        </div>
      </dl>
      <p className="text-sm">
        You can't use this account in Sprocket, and nobody can see its profile or the projects you
        shared. If you think this is a mistake, email{" "}
        <a className="link" href={`mailto:${appeals}?subject=${subject}`}>
          {appeals}
        </a>
        .
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="lg" render={<a href={`mailto:${appeals}?subject=${subject}`} />}>
          Appeal
        </Button>
        <Button
          size="lg"
          variant="outline"
          disabled={!!downloading}
          onClick={() => void download()}
        >
          {downloading ?? "Download My Data"}
        </Button>
        <ButtonAnchor size="lg" variant="outline" href={SIGN_OUT}>
          Sign Out
        </ButtonAnchor>
        <Button
          size="lg"
          variant="destructive"
          confirm={{
            title: "Delete your account?",
            description:
              "This can't be undone. Your lesson progress and your projects in Sprocket Cloud are deleted. The ban stays, so you can't make a new account with the same email.",
            action: "Delete Account",
          }}
          onClick={() => void deleteAccount()}
        >
          Delete Account…
        </Button>
      </div>
    </Card>
  );
}
