import { createFileRoute, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { pageHead } from "#lib/head.ts";
import { TEMPLATES } from "#lib/home/catalog.ts";
import { Filters } from "#lib/home/Filters.tsx";
import { TemplateCard } from "#lib/home/TemplateCard.tsx";
import { Page } from "#lib/Page.tsx";
import { PREVIEWS } from "#lib/previews.ts";

export const Route = createFileRoute("/_site/templates")({
  loader: () => {
    if (!PREVIEWS) throw notFound();
  },
  head: () => (PREVIEWS ? pageHead("Templates") : {}),
  component: Templates,
});

type Shelf = "all" | "game" | "app" | "multiplayer" | "ready";
const SHELVES: { id: Shelf; name: string }[] = [
  { id: "all", name: "All" },
  { id: "game", name: "Games" },
  { id: "app", name: "Apps" },
  { id: "multiplayer", name: "Multiplayer" },
  { id: "ready", name: "Ready now" },
];

function Templates() {
  const [shelf, setShelf] = useState<Shelf>("all");
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase();
  const found = TEMPLATES.filter(
    (t) =>
      (shelf === "all" ||
        (shelf === "multiplayer" ? t.multiplayer : shelf === "ready" ? t.id : t.kind === shelf)) &&
      `${t.name} ${t.summary}`.toLowerCase().includes(words),
  );
  return (
    <Page
      title="Templates"
      description="Pick one to open it in Sprocket Studio as your own project."
    >
      <Filters
        options={SHELVES}
        picked={shelf}
        onPick={setShelf}
        search={search}
        onSearch={setSearch}
        label="Search templates"
      />
      <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {found.length ? (
          found.map((template) => <TemplateCard key={template.name} template={template} />)
        ) : (
          <p className="text-sm text-muted-fg">No matches</p>
        )}
      </div>
    </Page>
  );
}
