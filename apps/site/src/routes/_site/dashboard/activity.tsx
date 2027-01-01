import { ACTIVITY_DAYS, readActivityDays, type ActivityDays } from "@sprocket/course";
import { Alert, AlertTitle } from "@sprocket/ui/chrome/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { DayChart } from "#lib/activity/DayChart.tsx";
import { ProjectNumbers } from "#lib/activity/ProjectNumbers.tsx";
import { SharedTile } from "#lib/explore/SharedTile.tsx";
import type { ShownProject } from "#lib/explore/picks.ts";
import { History } from "#lib/history/History.tsx";
import { pageHead } from "#lib/head.ts";
import { Page } from "#lib/Page.tsx";
import { pageNumber } from "#lib/people/pageNumber.ts";
import { activityOf, askViews, type Activity } from "#lib/server/activity.ts";
import { likedProjects } from "#lib/server/likes.ts";
import { keepsViews, viewedProjects } from "#lib/server/projectViews.ts";
import { getRequest, keepPrivate, signInFirst } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { askShared } from "#lib/server/sharedProjects.ts";
import { standingOf } from "#lib/server/standing.ts";
import { useSiteLinks } from "#lib/site.ts";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";
import { Choices } from "#lib/ui/Choices.tsx";
import { EmptyCard } from "#lib/ui/EmptyCard.tsx";

type Show = "liked" | "history";
const readShow = (show: unknown): Show | undefined =>
  show === "liked" || show === "history" ? show : undefined;

const load = createServerFn()
  .validator((data: { path: string; days: number; show?: Show; page: number }) => ({
    path: String(data.path),
    days: readActivityDays(data.days),
    show: readShow(data.show),
    page: pageNumber(data.page),
  }))
  .handler(async ({ data }) => {
    const session = await sessionOf(getRequest());
    if (!session) return signInFirst(data.path);
    keepPrivate();
    const userId = session.user.id;
    const { meets } = await standingOf(userId);
    if (data.show === "liked")
      return { meets, liked: await likedProjects(db, askShared, userId), activity: null };
    if (data.show === "history" && meets) {
      const { page } = data;
      const [keeps, viewed] = await Promise.all([
        keepsViews(db, userId),
        viewedProjects(db, askShared, userId, page),
      ]);
      return { meets, history: { keeps, page, ...viewed }, activity: null };
    }
    return { meets, activity: await activityOf(db, askViews, { userId, likes: meets }, data.days) };
  });

interface Search {
  days?: ActivityDays;
  show?: Show;
  page?: number;
}

export const Route = createFileRoute("/_site/dashboard/activity")({
  validateSearch: (search: { days?: unknown; show?: unknown; page?: unknown }): Search => ({
    ...(search.days !== undefined && { days: readActivityDays(search.days) }),
    ...(readShow(search.show) && { show: readShow(search.show) }),
    ...(pageNumber(search.page) > 1 && { page: pageNumber(search.page) }),
  }),
  loaderDeps: ({ search }) => ({
    days: readActivityDays(search.days),
    show: search.show,
    page: search.page ?? 1,
  }),
  loader: ({ location, deps }) => load({ data: { path: location.href, ...deps } }),
  gcTime: 0,
  head: () => pageHead("Activity"),
  component: ActivityPage,
});

const PERIODS = ACTIVITY_DAYS.map((days) => ({ id: String(days), name: `${days} days` }));

function ActivityPage() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const go = (search: Search) => void navigate({ search, resetScroll: false });
  const shown = data.activity;
  const tab = search.show === "history" && !data.meets ? undefined : search.show;
  return (
    <Page title="Activity">
      <Tabs
        value={tab ?? "yours"}
        onValueChange={(tab) => go({ days: search.days, show: readShow(tab) })}
        className="gap-6"
      >
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="yours">Your Projects</TabsTrigger>
            <TabsTrigger value="liked">Projects You Liked</TabsTrigger>
            {data.meets && <TabsTrigger value="history">History</TabsTrigger>}
          </TabsList>
          {!!shown?.projects.length && (
            <Choices
              label="Period"
              options={PERIODS}
              picked={String(readActivityDays(search.days))}
              onPick={(days) => go({ days: readActivityDays(days) })}
            />
          )}
        </div>
        <TabsContent value="yours" className="text-sm">
          {!tab && <Yours activity={shown} />}
        </TabsContent>
        <TabsContent value="liked" className="text-sm">
          {"liked" in data && <Liked projects={data.liked ?? null} />}
        </TabsContent>
        <TabsContent value="history" className="text-sm">
          {"history" in data && data.history && <History history={data.history} />}
        </TabsContent>
      </Tabs>
    </Page>
  );
}

function Yours({ activity }: { activity: Activity | null }) {
  const links = useSiteLinks();
  if (!activity)
    return (
      <Alert className="p-4 text-sm">
        <AlertTitle>Couldn't load your activity</AlertTitle>
      </Alert>
    );
  const { projects, views, likes, first } = activity;
  if (!projects.length)
    return (
      <EmptyCard
        title="You don't share any projects"
        description="Press Share in Sprocket Studio to make a link to a project. Its views and likes show here."
      >
        <ButtonAnchor href={links.studio} variant="secondary">
          Open Studio
        </ButtonAnchor>
      </EmptyCard>
    );
  return (
    <div className="grid gap-4">
      <div className={likes ? "grid gap-4 lg:grid-cols-2" : "grid gap-4"}>
        <DayChart title="Views" one="view" color="fill-chart-1" series={views} first={first} />
        {likes && (
          <DayChart title="Likes" one="like" color="fill-chart-2" series={likes} first={first} />
        )}
      </div>
      <ProjectNumbers projects={projects} likes={!!likes} />
      <p className="text-xs text-muted-fg">
        A view is someone opening your project. Each person counts once a day, and you don't count.
      </p>
    </div>
  );
}

function Liked({ projects }: { projects: ShownProject[] | null }) {
  if (!projects?.length)
    return (
      <p className="text-muted-fg">
        {projects ? "No likes yet" : "Couldn't load projects. Try again in a while."}
      </p>
    );
  return (
    <div className="grid gap-6">
      <p className="text-muted-fg">Only you can see this list.</p>
      <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
        {projects.map((project) => (
          <SharedTile key={project.id} project={project} />
        ))}
      </div>
    </div>
  );
}
