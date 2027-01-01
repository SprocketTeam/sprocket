import { Alert, AlertTitle } from "@sprocket/ui/chrome/alert";
import { EmptyCard } from "#lib/ui/EmptyCard.tsx";
import { RiPlayFill } from "@remixicon/react";
import { READY_LESSONS } from "@sprocket/course";
import { Progress } from "@sprocket/ui/chrome/progress";
import { Skeleton } from "@sprocket/ui/chrome/skeleton";
import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import type { ReactNode } from "react";
import { db } from "void/db";
import { Customize } from "#lib/dashboard/Customize.tsx";
import { useSections } from "#lib/dashboard/useSections.ts";
import { edited } from "#lib/dashboard/format.ts";
import { defaultSections, readHome, SECTION_NAMES, type HomeSection } from "#lib/dashboard/home.ts";
import { SharedTile } from "#lib/explore/SharedTile.tsx";
import { pageHead } from "#lib/head.ts";
import { TEMPLATES } from "#lib/home/catalog.ts";
import { TemplateCard } from "#lib/home/TemplateCard.tsx";
import { newsDate } from "#lib/news/news.ts";
import { Page } from "#lib/Page.tsx";
import { PREVIEWS } from "#lib/previews.ts";
import { homeOf } from "#lib/server/home.ts";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { readPicks } from "#lib/server/picks.ts";
import { sessionOf } from "#lib/server/session.ts";
import { askShared } from "#lib/server/sharedProjects.ts";
import { CoursesSoon } from "#lib/course/CoursesSoon.tsx";
import { finishedLessons } from "#lib/course/finished.ts";
import { cloudUsage } from "#lib/server/usage.ts";
import { useSite, useSiteLinks } from "#lib/site.ts";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";
import { MoreLink, PageSection } from "#lib/ui/PageSection.tsx";

const load = createServerFn()
  .validator((path: string) => String(path))
  .handler(async ({ data: path }) => {
    const request = getRequest();
    const session = await sessionOf(request);
    if (!session) return signInFirst(path);
    keepPrivate();
    const [home, usage, academy] = await Promise.all([
      homeOf(session.user.id).catch(() => readHome(null)),
      cloudUsage(request),
      finishedLessons(),
    ]);
    const recent = usage?.recent.map(({ id, name, updatedAt }) => ({
      id,
      name,
      edited: edited(updatedAt),
    }));
    // When the projects can't load, they still get their place, with what went wrong.
    const sections = home.sections ?? defaultSections(!recent || recent.length > 0);
    const explore = sections.some(({ id, shown }) => id === "explore" && shown);
    const picks = explore ? await readPicks(db, askShared).catch(() => ({ shown: null })) : null;
    return {
      home,
      sections,
      recent: recent ?? null,
      learning: academy,
      /** Null when they can't load, and missing while Explore is hidden. */
      picks: picks ? (picks.shown?.slice(0, 4) ?? null) : undefined,
    };
  });

export const Route = createFileRoute("/_site/dashboard/")({
  loader: ({ location }) => load({ data: location.href }),
  head: () => pageHead("Dashboard"),
  component: Home,
});

type More = "/dashboard/cloud" | "/dashboard/academy" | "/templates" | "/explore" | "/news";
const MORE: Record<HomeSection, { to: More; label: string } | null> = {
  projects: { to: "/dashboard/cloud", label: "All projects" },
  academy: { to: "/dashboard/academy", label: "All courses" },
  templates: PREVIEWS ? { to: "/templates", label: "All templates" } : null,
  explore: { to: "/explore", label: "See Explore" },
  news: { to: "/news", label: "All news" },
};

const SHOWN: Record<HomeSection, () => ReactNode> = {
  projects: Projects,
  academy: Academy,
  templates: Templates,
  explore: Explore,
  news: News,
};

function Home() {
  const { home, sections: saved } = Route.useLoaderData();
  const { sections, save, problem } = useSections(saved);
  return (
    <Page
      title="Home"
      actions={<Customize home={home} sections={sections} onChange={save} problem={problem} />}
    >
      {sections.map(({ id, shown }) => {
        if (!shown) return null;
        const more = MORE[id];
        const Shown = SHOWN[id];
        return (
          <PageSection
            key={id}
            title={SECTION_NAMES[id]}
            more={more && <MoreLink to={more.to}>{more.label}</MoreLink>}
          >
            <Shown />
          </PageSection>
        );
      })}
    </Page>
  );
}

function Projects() {
  const { recent } = Route.useLoaderData();
  const links = useSiteLinks();
  if (!recent)
    return (
      <Alert className="p-4 text-sm">
        <AlertTitle>Couldn't load your projects</AlertTitle>
      </Alert>
    );
  if (!recent.length)
    return (
      <EmptyCard title="No projects in Sprocket Cloud">
        <ButtonAnchor href={links.newProject} variant="secondary">
          New Project
        </ButtonAnchor>
      </EmptyCard>
    );
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {recent.map((project) => (
        <li key={project.id}>
          <a
            href={links.cloudProject(project.id)}
            className="motion-hover flex items-center gap-3 rounded-xl bg-card p-4 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <span
              className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted font-heading text-sm font-medium"
              aria-hidden="true"
            >
              {(project.name.trim()[0] ?? "?").toUpperCase()}
            </span>
            <span className="grid min-w-0 gap-0.5">
              <span className="truncate text-sm font-medium">{project.name}</span>
              <span className="text-xs text-muted-fg">Edited {project.edited}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function Academy() {
  const { learning } = Route.useLoaderData();
  const links = useSiteLinks();
  if (!learning.open) return <CoursesSoon notice={learning.notice} next="/dashboard" />;
  const finished = new Set(learning.done);
  const ready = READY_LESSONS;
  const next = ready.find((l) => !finished.has(l.id)) ?? ready[0];
  const count = ready.filter((l) => finished.has(l.id)).length;
  if (!next) return null;
  return (
    <div className="grid gap-3 rounded-xl bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <p className="truncate text-sm font-medium">{next.title}</p>
          <p className="truncate text-xs text-muted-fg">
            {next.course.title} / {next.unit.title}
          </p>
        </div>
        <ButtonAnchor href={links.lesson(next.id)}>
          <RiPlayFill />
          {count === 0 ? "Start" : "Continue"}
        </ButtonAnchor>
      </div>
      {count > 0 && (
        <>
          <Progress
            value={(count / ready.length) * 100}
            aria-labelledby="lessons-done"
            className="**:data-[slot=progress-indicator]:bg-success"
          />
          <p id="lessons-done" className="text-xs text-muted-fg tabular-nums">
            {count} of {ready.length} lessons done
          </p>
        </>
      )}
    </div>
  );
}

function Templates() {
  return (
    <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
      {TEMPLATES.filter((t) => t.id && !t.art)
        .slice(0, 4)
        .map((template) => (
          <TemplateCard key={template.id} template={template} />
        ))}
    </div>
  );
}

function Explore() {
  const { picks } = Route.useLoaderData();
  // It was just turned on, and loads now.
  if (picks === undefined)
    return (
      <div
        role="status"
        aria-label="Loading"
        className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4"
      >
        {["a", "b", "c", "d"].map((key) => (
          <Skeleton key={key} className="aspect-video rounded-xl" />
        ))}
      </div>
    );
  if (!picks?.length)
    return (
      <p className="text-sm text-muted-fg">
        {picks ? "No projects yet" : "Couldn't load projects. Try again in a while."}
      </p>
    );
  return (
    <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
      {picks.map((project) => (
        <SharedTile key={project.id} project={project} />
      ))}
    </div>
  );
}

function News() {
  const { latestNews } = useSite();
  if (!latestNews.length) return <p className="text-sm text-muted-fg">No news yet</p>;
  return (
    <ul className="divide-y overflow-hidden rounded-xl bg-card">
      {latestNews.map((item) => (
        <li key={item.slug}>
          <Link
            to="/news/$slug"
            params={{ slug: item.slug }}
            className="motion-hover flex items-baseline justify-between gap-3 px-4 py-3 text-sm hover:bg-accent"
          >
            <span className="min-w-0">{item.title}</span>
            <time dateTime={item.date} className="shrink-0 text-xs text-muted-fg">
              {newsDate(item.date)}
            </time>
          </Link>
        </li>
      ))}
    </ul>
  );
}
