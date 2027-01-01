import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { db } from "void/db";
import { NameCover } from "#lib/explore/NameCover.tsx";
import { SHELVES, type Shelf, type ShownPick } from "#lib/explore/picks.ts";
import { Facts, SharedTile } from "#lib/explore/SharedTile.tsx";
import { pageHead } from "#lib/head.ts";
import { Filters } from "#lib/home/Filters.tsx";
import { Page } from "#lib/Page.tsx";
import { readPicks } from "#lib/server/picks.ts";
import { askShared } from "#lib/server/sharedProjects.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";

const load = createServerFn().handler(async () => (await readPicks(db, askShared)).shown);

export const Route = createFileRoute("/_site/explore")({
  loader: () => load(),
  head: () => pageHead("Explore"),
  component: Explore,
});

const FILTERS: { id: "all" | Shelf; name: string }[] = [
  { id: "all", name: "All" },
  ...SHELVES.map(({ value, label }) => ({ id: value, name: label })),
];

function Explore() {
  const projects = Route.useLoaderData();
  return (
    <Page
      title="Explore"
      description={
        <>
          Projects here follow the{" "}
          <Link to="/guidelines" className="link">
            Community Guidelines
          </Link>
          .
        </>
      }
    >
      {projects?.length ? (
        <Projects projects={projects} />
      ) : (
        <p className="text-sm text-muted-fg">
          {projects ? "No projects yet" : "Couldn't load projects. Try again in a while."}
        </p>
      )}
    </Page>
  );
}

function Projects({ projects }: { projects: ShownPick[] }) {
  const [shelf, setShelf] = useState<"all" | Shelf>("all");
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase();
  const browsing = shelf === "all" && !words;
  const featured = projects.find((p) => p.featured);
  const groups = browsing
    ? SHELVES.map(({ value, label }) => ({
        name: label,
        projects: projects.filter((p) => p !== featured && p.shelf === value),
      })).filter((group) => group.projects.length)
    : [
        {
          name: "",
          projects: projects.filter(
            (p) =>
              (shelf === "all" || p.shelf === shelf) &&
              `${p.name} ${p.summary} ${p.maker}`.toLowerCase().includes(words),
          ),
        },
      ];
  return (
    <>
      <Filters
        options={FILTERS}
        picked={shelf}
        onPick={setShelf}
        search={search}
        onSearch={setSearch}
        label="Search projects"
      />

      {browsing && featured && (
        <section className="grid overflow-hidden rounded-xl bg-card md:grid-cols-[1fr_1.5fr] md:items-stretch">
          <div className="order-last grid min-w-0 content-center justify-items-start gap-4 p-5 sm:p-8 md:order-first">
            <div>
              <h2 className="font-heading text-2xl font-semibold tracking-tight wrap-anywhere">
                {featured.name}
              </h2>
              <Facts project={featured} />
            </div>
            <p className="text-pretty wrap-anywhere text-muted-fg">{featured.summary}</p>
            <ButtonLink to="/projects/id/$id" params={{ id: featured.id }}>
              Open Project
            </ButtonLink>
          </div>
          <NameCover id={featured.id} name={featured.name} className="h-full" />
        </section>
      )}

      {groups.map((group) => (
        <section key={group.name} className="grid gap-6">
          {group.name && (
            <h2 className="font-heading text-2xl font-semibold tracking-tight">{group.name}</h2>
          )}
          <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {group.projects.length ? (
              group.projects.map((project) => <SharedTile key={project.id} project={project} />)
            ) : (
              <p className="text-sm text-muted-fg">No matches</p>
            )}
          </div>
        </section>
      ))}
    </>
  );
}
