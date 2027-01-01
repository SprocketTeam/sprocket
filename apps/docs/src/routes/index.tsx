import { RiSearchLine } from "@remixicon/react";
import { Kbd } from "@sprocket/ui/chrome/kbd";
import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useSearchContext } from "fumadocs-ui/contexts/search";
import { AreaIconImage } from "../components/area-icon.tsx";
import { Header } from "../components/header.tsx";
import { AccountProvider } from "../lib/account.tsx";
import { AREAS, QUESTIONS } from "../lib/areas.ts";
import { source } from "../lib/source.ts";

// The build has no planned pages, so a link to one goes too.
const areas = createServerFn({ method: "GET" }).handler(async () =>
  AREAS.map((area) => ({
    ...area,
    links: area.links.filter(({ href }) => source.getPage(href.slice(1).split("/"))),
  })),
);

export const Route = createFileRoute("/")({
  loader: () => areas(),
  staleTime: Infinity,
  component: Home,
});

function Home() {
  const shown = Route.useLoaderData();
  return (
    <AccountProvider>
      <Header />
      <main className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-14 px-6 pt-14 pb-24">
        <section className="grid gap-x-12 gap-y-6 lg:grid-cols-2 lg:items-end">
          <h1 className="font-heading text-4xl leading-[1.02] font-semibold tracking-[-0.035em] text-balance sm:text-5xl">
            Create, learn, explore
          </h1>
          <SearchBox />
        </section>

        <section aria-label="Areas" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((area) => (
            <div key={area.href} className="grid content-start gap-4 rounded-xl bg-card p-5">
              <div className="grid gap-1">
                <h2 className="font-heading text-xl font-semibold tracking-tight">
                  <DocLink
                    href={area.href}
                    className="flex items-center gap-2.5 underline-offset-4 hover:underline"
                  >
                    <AreaIconImage icon={area.icon} className="size-5 text-muted-fg" />
                    {area.title}
                  </DocLink>
                </h2>
                <p className="text-sm text-pretty text-muted-fg">{area.description}</p>
              </div>
              <Links links={area.links} />
            </div>
          ))}
        </section>

        <section className="grid gap-6 lg:grid-cols-[1fr_2fr] lg:gap-16">
          <h2 className="font-heading text-3xl font-semibold tracking-tight text-balance">
            Common questions
          </h2>
          <Links links={QUESTIONS} className="gap-x-10 sm:grid-cols-2" />
        </section>
      </main>
    </AccountProvider>
  );
}

function Links({
  links,
  className = "",
}: {
  links: { title: string; href: string }[];
  className?: string;
}) {
  return (
    <ul className={`grid text-sm ${className}`}>
      {links.map(({ title, href }) => (
        <li key={href}>
          <DocLink
            href={href}
            className="motion-hover -mx-2 block rounded-md px-2 py-1.5 text-muted-fg hover:bg-accent hover:text-fg"
          >
            {title}
          </DocLink>
        </li>
      ))}
    </ul>
  );
}

function DocLink({
  href,
  className,
  children,
}: {
  href: string;
  className: string;
  children: React.ReactNode;
}) {
  const [page = "", hash] = href.split("#");
  return (
    <Link to="/$" params={{ _splat: page.slice(1) }} hash={hash} className={className}>
      {children}
    </Link>
  );
}

function SearchBox() {
  const { setOpenSearch, hotKey } = useSearchContext();
  return (
    <button
      type="button"
      onClick={() => setOpenSearch(true)}
      className="motion-hover flex h-12 w-full items-center gap-3 rounded-lg border border-input bg-input/30 px-4 text-start text-muted-fg outline-none hover:bg-input/50 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
    >
      <RiSearchLine className="size-5" aria-hidden />
      Search the docs
      <span className="ms-auto flex gap-1 max-sm:hidden">
        {hotKey.map((key, i) => (
          <Kbd key={i}>{key.display}</Kbd>
        ))}
      </span>
    </button>
  );
}
