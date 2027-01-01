import { RiArrowRightLine } from "@remixicon/react";
import { Link } from "@tanstack/react-router";
import { useSite } from "#lib/site.ts";
import { newsDate } from "./news.ts";

export function LatestNews() {
  const { latestNews } = useSite();
  if (!latestNews.length) return null;
  return (
    <section className="grid gap-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-heading text-2xl font-semibold tracking-tight">News</h2>
        <Link
          to="/news"
          className="motion-hover inline-flex items-center gap-1 text-sm text-muted-fg hover:text-fg"
        >
          All news
          <RiArrowRightLine className="size-3.5" />
        </Link>
      </div>
      <ul className="grid gap-4 md:grid-cols-3">
        {latestNews.map((item) => (
          <li key={item.slug}>
            <Link
              to="/news/$slug"
              params={{ slug: item.slug }}
              className="motion-hover grid h-full content-start gap-2 rounded-xl bg-card p-5 hover:bg-accent"
            >
              <time dateTime={item.date} className="text-xs text-muted-fg tabular-nums">
                {newsDate(item.date)}
              </time>
              <h3 className="font-heading font-medium text-balance">{item.title}</h3>
              <p className="text-sm text-pretty text-muted-fg">{item.summary}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
