import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { tidyUsername } from "#lib/account/username.ts";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { pageNumber } from "#lib/people/pageNumber.ts";
import { Pager } from "#lib/people/Pager.tsx";
import { PeopleList } from "#lib/people/PeopleList.tsx";
import { listOf } from "#lib/server/follows.ts";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";

const load = createServerFn()
  .validator((data: { username: string; list: string; page: number }) => ({
    username: tidyUsername(String(data.username)),
    list: String(data.list),
    page: pageNumber(data.page),
  }))
  .handler(async ({ data: { username, list, page } }) => {
    if (list !== "followers" && list !== "following") throw notFound();
    // Before looking anyone up, so signing in is the answer for every username.
    const session = await sessionOf(getRequest());
    if (!session) return signInFirst(`/@${username}/${list}`);
    keepPrivate();
    const found = await listOf(db, session.user.id, username, list, page);
    if (!found) throw notFound({ data: "There's no profile here." });
    return { ...found, username, list: list as "followers" | "following", page };
  });

export const Route = createFileRoute("/_site/@{$username}_/$list")({
  validateSearch: (search: { page?: string }) => search,
  loaderDeps: ({ search }) => ({ page: pageNumber(search.page) }),
  loader: ({ params, deps }) => load({ data: { ...params, ...deps } }),
  head: ({ loaderData }) =>
    loaderData ? pageHead(`${TITLES[loaderData.list]} of @${loaderData.username}`) : {},
  component: ListPage,
});

const TITLES = { followers: "Followers", following: "Following" };

function ListPage() {
  const { mine, username, list, page, people, more } = Route.useLoaderData();
  return (
    <Page
      narrow
      title={TITLES[list]}
      back={
        <Link
          to="/@{$username}"
          params={{ username }}
          className="text-sm text-muted-fg hover:text-fg"
        >
          {username}
        </Link>
      }
    >
      {people.length ? (
        <PeopleList
          people={people}
          action={mine ? (list === "followers" ? "remove" : "unfollow") : undefined}
        />
      ) : (
        <p className="text-sm text-muted-fg">
          {list === "followers" ? "No followers" : "Not following anyone"}
        </p>
      )}
      <Pager page={page} more={more} />
    </Page>
  );
}
