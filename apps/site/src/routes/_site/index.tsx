import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { COURSES } from "@sprocket/course";
import { CourseCard } from "#lib/course/CourseCard.tsx";
import { pageHead } from "#lib/head.ts";
import { TEMPLATES } from "#lib/home/catalog.ts";
import { Demo } from "#lib/home/Demo.tsx";
import { Faq } from "#lib/home/Faq.tsx";
import { StudioPicture } from "#lib/home/StudioPicture.tsx";
import { TemplateCard } from "#lib/home/TemplateCard.tsx";
import { LatestNews } from "#lib/news/LatestNews.tsx";
import { PREVIEWS } from "#lib/previews.ts";
import { toStartPage } from "#lib/server/home.ts";
import { getRequest, originOf } from "#lib/server/page.ts";
import { sessionOf } from "#lib/server/session.ts";
import { useSiteLinks } from "#lib/site.ts";
import { ButtonAnchor, ButtonLink } from "#lib/ui/ButtonLink.tsx";
import { MoreLink, PageSection } from "#lib/ui/PageSection.tsx";

// Arriving from outside the site (typed, bookmarked, or from the studio) goes to their start page when signed in; links inside the site stay here.
const load = createServerFn().handler(async () => {
  const request = getRequest();
  const site = request.headers.get("sec-fetch-site");
  const inside =
    site === "same-origin" ||
    (!site && request.headers.get("referer")?.startsWith(originOf(request)));
  if (inside) return;
  const session = await sessionOf(request).catch(() => null);
  if (session) await toStartPage(session.user.id, originOf(request));
});

export const Route = createFileRoute("/_site/")({
  loader: () => load(),
  head: () =>
    pageHead("Sprocket: build real apps and games", {
      whole: true,
      description:
        "A studio for apps and games in blocks or TypeScript, with templates, multiplayer, and courses.",
    }),
  component: Home,
});

const TOOLS = [
  {
    picture: "scene",
    name: "Scenes and prefabs",
    body: "Place things by hand, set them up in the Inspector, and use one prefab as many times as you need.",
  },
  {
    picture: "sprite",
    name: "Sprite editor",
    body: "Draw with layers, gradients, and frames, or import a PNG or SVG.",
  },
];

const FEATURES = [
  { name: "Change it while it runs", body: "Scripts pick up your edits without a restart." },
  { name: "Sound and a mixer", body: "Music, effects, and a volume slider for each group." },
  { name: "Physics and collisions", body: "Gravity, velocity, and signals when things touch." },
  { name: "Extensions", body: "Add blocks, panels, and themes, or write one yourself." },
  { name: "Version history", body: "Git built in, with branches and a view of what changed." },
  { name: "Export and embed", body: "One HTML file, or a runner inside your own site." },
];

const IMPORTS = [".sb3", ".sb2", ".pmp"];

// The demos above already have four others.
const STARTERS = ["rhythm", "simple-platformer", "website", "quiz"].map((id) =>
  TEMPLATES.find((template) => template.id === id)!,
);

const FIRST_COURSES = COURSES.filter((course) => course.status === "open").slice(0, 3);
const NOTHING_DONE: ReadonlySet<string> = new Set();

function Home() {
  const links = useSiteLinks();
  return (
    <main className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-24 px-6 pt-12 pb-24 sm:gap-32 sm:pt-20">
      <section className="grid min-w-0 gap-6">
        <h1 className="max-w-[18ch] font-heading text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-6xl">
          Build real apps and games, in blocks or code.
        </h1>
        <StudioPicture>
          <div className="grid gap-6">
            <p className="max-w-[48ch] text-lg text-pretty text-muted-fg">
              Sprocket is a full programming studio in your browser. Start with a template, change
              anything, and press Run.
            </p>
            <div className="flex flex-wrap gap-3">
              <ButtonAnchor href={links.studio} hero>
                Open Studio
              </ButtonAnchor>
              <ButtonLink to="/academy" variant="secondary" hero>
                See Courses
              </ButtonLink>
            </div>
          </div>
        </StudioPicture>
      </section>

      <PageSection
        title="Run one, then change it"
        description="Each of these is a template. Open it and it's yours: the code, the art, and the sound."
      >
        <Demo />
      </PageSection>

      {/* After v1: the importer isn't built. */}
      {PREVIEWS && (
        <section className="grid gap-6 rounded-xl bg-card p-6 sm:p-10 lg:grid-cols-[1fr_auto] lg:items-center lg:gap-16">
          <div className="grid gap-2">
            <h2 className="font-heading text-2xl font-semibold tracking-tight text-balance">
              Import from Scratch, TurboWarp, and PenguinMod
            </h2>
            <p className="max-w-[60ch] text-pretty text-muted-fg">
              Open a project file, and its sprites, sounds, and scripts become a Sprocket project
              that you can keep building in blocks or code.
            </p>
          </div>
          <ul className="flex flex-wrap gap-2 font-mono text-sm text-muted-fg">
            {IMPORTS.map((file) => (
              <li key={file} className="rounded-lg bg-muted px-3 py-2">
                {file}
              </li>
            ))}
          </ul>
        </section>
      )}

      <PageSection title="Everything a project needs is in Sprocket Studio">
        <ul className="grid gap-6 md:grid-cols-2">
          {TOOLS.map((tool) => (
            <li key={tool.name}>
              <img
                src={`/studio/${tool.picture}.webp`}
                srcSet={`/studio/${tool.picture}-768.webp 768w, /studio/${tool.picture}.webp 1280w`}
                sizes="(min-width: 80rem) 38rem, (min-width: 48rem) 47vw, 92vw"
                alt=""
                width="1280"
                height="800"
                loading="lazy"
                className="drag-none block h-auto w-full rounded-xl border"
              />
              <h3 className="mt-3 font-heading font-medium">{tool.name}</h3>
              <p className="mt-0.5 text-sm text-pretty text-muted-fg">{tool.body}</p>
            </li>
          ))}
        </ul>
        <dl className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div key={feature.name} className="border-t py-4">
              <dt className="font-heading font-medium">{feature.name}</dt>
              <dd className="mt-0.5 text-sm text-pretty text-muted-fg">{feature.body}</dd>
            </div>
          ))}
        </dl>
      </PageSection>

      <section className="grid gap-8 lg:grid-cols-[1fr_1.4fr] lg:items-center lg:gap-16">
        <div className="grid gap-4">
          <h2 className="font-heading text-2xl font-semibold tracking-tight text-balance">
            Networking batteries included
          </h2>
          <p className="text-pretty text-muted-fg">
            The Networking extension puts up to 8 players in a room. If someone's connection drops,
            they come back with their score. If the host leaves, the next player takes over and the
            round goes on.
          </p>
          <div>
            <ButtonAnchor href={links.template("star-rush")} variant="secondary">
              Make a Multiplayer Game
            </ButtonAnchor>
          </div>
        </div>
        <img
          src="/covers/star-rush.jpg"
          alt="Six players collecting coins in the Multiplayer Game template, with everyone's score along the top"
          width="640"
          height="360"
          loading="lazy"
          className="drag-none block h-auto w-full rounded-xl border"
        />
      </section>

      {PREVIEWS && (
        <PageSection
          title="Start from a template"
          more={<MoreLink to="/templates">All templates</MoreLink>}
        >
          <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {STARTERS.map((template) => (
              <TemplateCard key={template.id} template={template} />
            ))}
          </div>
        </PageSection>
      )}

      <PageSection
        title="New to code? Take a course"
        description="Short lessons inside Sprocket Studio, where you build a small program in each one."
        more={<MoreLink to="/academy">All courses</MoreLink>}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FIRST_COURSES.map((course) => (
            <CourseCard key={course.id} course={course} done={NOTHING_DONE} />
          ))}
        </div>
      </PageSection>

      <Faq />

      <LatestNews />
    </main>
  );
}
