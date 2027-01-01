import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { pageHead } from "#lib/head.ts";
import { newsDate } from "#lib/news/news.ts";
import { Page } from "#lib/Page.tsx";
import { newsItems } from "#lib/server/news.ts";

const load = createServerFn().handler(() => newsItems(db));

export const Route = createFileRoute("/_site/news/")({
  loader: () => load(),
  head: () => pageHead("News", { description: "What's new in Sprocket." }),
  component: News,
});

function News() {
  const items = Route.useLoaderData();
  return (
    <Page title="News" narrow>
      {items.length ? (
        <ol className="divide-y border-y">
          {items.map((item) => (
            <li key={item.slug}>
              <Link
                to="/news/$slug"
                params={{ slug: item.slug }}
                className="group grid gap-x-8 gap-y-1 py-6 sm:grid-cols-[10rem_1fr]"
              >
                <time dateTime={item.date} className="text-sm text-muted-fg tabular-nums sm:pt-0.5">
                  {newsDate(item.date, "long")}
                </time>
                <div className="grid gap-1">
                  <h2 className="font-heading text-lg font-medium group-hover:underline">
                    {item.title}
                  </h2>
                  <p className="text-pretty text-muted-fg">{item.summary}</p>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-fg">No news yet</p>
      )}
    </Page>
  );
}
