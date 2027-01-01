import { planOf, readCloudType, TRASH_DAYS, type KeptInCloud } from "@sprocket/course";
import { Alert, AlertTitle } from "@sprocket/ui/chrome/alert";
import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { CloudFiles, TrashFiles, type CloudRow } from "#lib/cloud/Files.tsx";
import {
  bytesOfKinds,
  kindOf,
  KINDS,
  readQuery,
  unusedReserve,
  writeQuery,
  type Kind,
} from "#lib/cloud/kinds.ts";
import { useCloudQuery } from "#lib/cloud/useCloudQuery.ts";
import { StorageBar } from "#lib/cloud/StorageBar.tsx";
import { edited, size } from "#lib/dashboard/format.ts";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { planFor } from "#lib/server/plan.ts";
import { sessionOf } from "#lib/server/session.ts";
import { ownedTeams } from "#lib/server/teams.ts";
import { cloudUsage, trashItems } from "#lib/server/usage.ts";
import { useSiteLinks } from "#lib/site.ts";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";
import { EmptyCard } from "#lib/ui/EmptyCard.tsx";

const DAY = 24 * 60 * 60 * 1000;

const load = createServerFn()
  .validator((data: { path: string; trash: boolean }) => ({
    path: String(data.path),
    trash: data.trash === true,
  }))
  .handler(async ({ data }) => {
    const request = getRequest();
    const session = await sessionOf(request);
    if (!session) return signInFirst(data.path);
    keepPrivate();
    const [plan, usage, teams, trash] = await Promise.all([
      planFor(session.user.id).catch(() => null),
      cloudUsage(request, true),
      ownedTeams(db, session.user.id),
      data.trash ? trashItems(request) : null,
    ]);
    const now = Date.now();
    // An older studio sends only the projects.
    const kept: KeptInCloud = usage?.kept ?? {
      projects: usage?.recent.map((project) => ({ ...project, type: null })) ?? [],
      shared: [],
      teams: [],
    };
    return {
      plan: plan?.plan.id ?? null,
      teams: teams.map(({ id, name }) => ({ id, name })),
      usage: usage && {
        used: usage.bytes + unusedReserve(usage),
        reserves: usage.reserves,
        bytes: bytesOfKinds(kept, usage),
        projects: kept.projects.map((p) => ({ ...p, when: edited(p.updatedAt) })),
        shared: kept.shared.map((p) => ({ ...p, when: edited(p.updatedAt) })),
        inTeams: kept.teams.map((p) => ({ ...p, when: edited(p.updatedAt) })),
      },
      trash: trash && {
        teams: trash.teams,
        items: trash.items.map(({ until, ...item }) => {
          const days = Math.max(1, Math.ceil((until - now) / DAY));
          return { ...item, when: days === 1 ? "1 day left" : `${days} days left` };
        }),
      },
    };
  });

export const Route = createFileRoute("/_site/dashboard/cloud")({
  validateSearch: ({ query }: { query?: string }): { query?: string } => ({
    query: writeQuery(readQuery(query)),
  }),
  loaderDeps: ({ search }) => ({ trash: readQuery(search.query).kind === "trash" }),
  // Typing in the search changes only the address.
  staleTime: Infinity,
  loader: ({ location, deps }) => load({ data: { path: location.href, trash: deps.trash } }),
  gcTime: 0,
  head: () => pageHead("Sprocket Cloud"),
  component: Cloud,
});

type Data = Awaited<ReturnType<typeof load>>;

function Cloud() {
  const { usage, plan: planId, teams, trash } = Route.useLoaderData();
  const { kind: show } = readQuery(Route.useSearch().query);
  if (!usage)
    return (
      <Page title="Sprocket Cloud">
        <Alert className="p-4 text-sm">
          <AlertTitle>Couldn't load your projects</AlertTitle>
        </Alert>
      </Page>
    );
  const limit = planId ? planOf(planId).limits.storageMb * 1024 * 1024 : null;
  return (
    <Page
      title="Sprocket Cloud"
      actions={
        <Link
          to="/dashboard/account"
          hash="plan"
          className="motion-hover text-sm text-muted-fg hover:text-fg"
        >
          Plan
        </Link>
      }
    >
      <div className="grid gap-8">
        <section aria-label="Storage" className="grid gap-3 rounded-xl bg-card p-4 text-sm">
          <StorageBar bytes={usage.bytes} used={usage.used} limit={limit} picked={show} />
        </section>
        <section className="grid gap-4">
          <div className="grid gap-1">
            <h2 className="font-heading text-lg font-medium">
              {KINDS.find(({ id }) => id === show)?.name ?? "Projects"}
            </h2>
            {show === "trash" && (
              <p className="text-sm text-muted-fg">
                Projects are deleted after {TRASH_DAYS} days. Until then they use storage.
              </p>
            )}
          </div>
          {show === "teams" && <TeamList usage={usage} teams={teams} />}
          {show === "trash" ? (
            <Trash trash={trash} />
          ) : (
            <Files usage={usage} show={show} teams={teams} />
          )}
        </section>
      </div>
    </Page>
  );
}

const EMPTY: Partial<Record<Kind, string>> = {
  shared: "You don't share any projects",
  teams: "No projects in your teams",
};

/** What each team uses, and has for itself. */
function TeamList({ usage, teams }: Pick<Data, "teams"> & { usage: NonNullable<Data["usage"]> }) {
  if (!teams.length) return null;
  const rows = teams.map(({ id, name }) => {
    const reserve = usage.reserves.find(({ team }) => team === id);
    const used =
      reserve?.used ??
      usage.inTeams.reduce((sum, { team, bytes }) => (team === id ? sum + bytes : sum), 0);
    return { id, name, said: reserve ? `${size(used)} of ${size(reserve.bytes)}` : size(used) };
  });
  return (
    <ul className="divide-y overflow-hidden rounded-xl bg-card text-sm">
      {rows.map(({ id, name, said }) => (
        <li key={id}>
          <Link
            to="/dashboard/teams/$id"
            params={{ id }}
            className="motion-hover flex justify-between gap-4 px-4 py-3 hover:bg-accent"
          >
            <span className="truncate font-medium">{name}</span>
            <span className="shrink-0 text-muted-fg tabular-nums">{said}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Files({
  usage,
  show,
  teams,
}: {
  usage: NonNullable<Data["usage"]>;
  show?: Kind;
  teams: Data["teams"];
}) {
  const links = useSiteLinks();
  const search = useCloudQuery();
  const shares = new Set(usage.shared.map(({ projectId }) => projectId));
  const names = new Map(teams.map(({ id, name }) => [id, name]));
  const files: CloudRow[] =
    show === "shared"
      ? usage.shared.map((copy): CloudRow => ({
          key: copy.id,
          id: copy.id,
          name: copy.name,
          kind: "shared",
          bytes: copy.bytes,
          at: copy.updatedAt,
          when: copy.when,
          href: `/projects/id/${copy.id}`,
        }))
      : show === "teams"
        ? usage.inTeams.map((project): CloudRow => ({
            key: `${project.team}:${project.id}`,
            id: project.id,
            name: project.name,
            kind: "teams",
            place: names.get(project.team),
            bytes: project.bytes,
            at: project.updatedAt,
            when: project.when,
            href: links.cloudProject(project.id, project.team),
          }))
        : usage.projects
            .map((project): CloudRow => ({
              key: project.id,
              id: project.id,
              name: project.name,
              kind: kindOf(project.type),
              bytes: project.bytes,
              at: project.updatedAt,
              when: project.when,
              href: links.cloudProject(project.id),
              shared: shares.has(project.id),
            }))
            .filter(({ kind }) => !show || kind === show);
  return (
    <CloudFiles
      files={files}
      search={search}
      empty={
        show ? (
          <EmptyCard title={EMPTY[show] ?? "No projects"} />
        ) : (
          <EmptyCard
            title="No projects in Sprocket Cloud"
            description="Upload a project from Sprocket Studio to open it on any device."
          >
            <ButtonAnchor href={links.newProject} variant="secondary">
              New Project
            </ButtonAnchor>
          </EmptyCard>
        )
      }
    />
  );
}

function Trash({ trash }: { trash: Data["trash"] }) {
  const search = useCloudQuery();
  if (!trash)
    return (
      <Alert className="p-4 text-sm">
        <AlertTitle>Couldn't load your trash</AlertTitle>
      </Alert>
    );
  return (
    <>
      {!trash.teams && (
        <Alert className="p-4 text-sm">
          <AlertTitle>Couldn't load what's from your teams</AlertTitle>
        </Alert>
      )}
      <TrashFiles
        files={trash.items.map((item) => ({
          key: item.id,
          id: item.id,
          name: item.name,
          kind: kindOf(readCloudType(item.type)),
          place: item.team?.name,
          bytes: item.size,
          at: item.deletedAt,
          when: item.when,
        }))}
        search={search}
        empty={<EmptyCard title="The trash is empty" />}
      />
    </>
  );
}
