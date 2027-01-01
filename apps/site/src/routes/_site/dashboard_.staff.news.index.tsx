import { Badge } from "@sprocket/ui/chrome/badge";
import { createFileRoute, Link } from "@tanstack/react-router";
import { pageHead } from "#lib/head.ts";
import { loadPosts } from "#lib/news/managePosts.ts";
import { newsDate } from "#lib/news/news.ts";
import { Page } from "#lib/Page.tsx";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { Details } from "#lib/ui/Details.tsx";

export const Route = createFileRoute("/_site/dashboard_/staff/news/")({
  loader: () => loadPosts(),
  head: ({ loaderData }) => (loaderData ? pageHead("Manage News") : {}),
  component: Posts,
});

function Posts() {
  const posts = Route.useLoaderData();
  return (
    <Page
      narrow
      title="Manage News"
      actions={
        <div className="flex gap-2">
          <ButtonLink to="/news" variant="outline">
            View News
          </ButtonLink>
          <ButtonLink to="/dashboard/staff/news/new">New Post</ButtonLink>
        </div>
      }
    >
      {posts.length ? (
        <ul className="divide-y overflow-hidden rounded-lg border bg-card">
          {posts.map((post) => (
            <li key={post.id}>
              <Link
                to="/dashboard/staff/news/$id"
                params={{ id: post.id }}
                className="motion-hover flex flex-wrap items-center gap-3 px-4 py-3 text-sm hover:bg-accent"
              >
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <span className="font-medium wrap-anywhere">{post.title}</span>
                  <Details className="text-xs text-muted-fg">
                    {post.author && <span>{post.author}</span>}
                    {post.published && post.date && (
                      <span>Published {newsDate(post.date, "long")}</span>
                    )}
                    <span>Edited {newsDate(post.updated, "long")}</span>
                  </Details>
                </div>
                {!post.published && <Badge variant="secondary">Draft</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-fg">No posts yet</p>
      )}
    </Page>
  );
}
