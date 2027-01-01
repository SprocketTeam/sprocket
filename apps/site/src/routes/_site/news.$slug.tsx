import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { pageHead } from "#lib/head.ts";
import { PostArticle } from "#lib/news/PostArticle.tsx";
import { postAt } from "#lib/server/news.ts";
import { getRequest, keepPrivate } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { mayDo } from "#lib/server/staffOnly.ts";
import { ButtonLink } from "#lib/ui/ButtonLink.tsx";

const load = createServerFn()
  .validator((slug: string) => String(slug))
  .handler(async ({ data }) => {
    const session = await sessionOf(getRequest()).catch(() => null);
    const staff = await mayDo(session?.user, "news").catch(() => false);
    const post = await postAt(db, data, staff);
    if (!post) throw notFound();
    if (staff) keepPrivate();
    return post;
  });

export const Route = createFileRoute("/_site/news/$slug")({
  loader: ({ params }) => load({ data: params.slug }),
  head: ({ loaderData: post }) =>
    post
      ? {
          meta: [
            ...pageHead(post.title, { description: post.summary }).meta,
            { property: "og:type", content: "article" },
            { property: "og:title", content: post.title },
            { property: "og:description", content: post.summary },
          ],
        }
      : {},
  component: Post,
});

function Post() {
  const { id, title, date, published, body } = Route.useLoaderData();
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-16">
      <article className="grid max-w-2xl gap-8">
        <div className="-mb-5 flex items-center justify-between gap-4">
          <Link to="/news" className="motion-hover text-sm text-muted-fg hover:text-fg">
            News
          </Link>
          {id && (
            <ButtonLink variant="outline" to="/dashboard/staff/news/$id" params={{ id }}>
              Edit
            </ButtonLink>
          )}
        </div>
        <PostArticle title={title} date={date} draft={!published} body={body} />
      </article>
    </main>
  );
}
