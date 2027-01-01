import { RiPushpinFill, RiPushpinLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Link } from "@tanstack/react-router";
import { useChange } from "#lib/teams/useChange.ts";
import { monthOf } from "./monthOf.ts";
import { MOST_PINS, type ProfileProject } from "./pinned.ts";
import { setPin } from "./setPin.ts";

/** What someone shares on their profile, with the ones they pinned first. */
export function ProfileProjects({
  projects,
  mine,
  shows,
}: {
  /** Null when the studio doesn't answer. */
  projects: ProfileProject[] | null;
  mine: boolean;
  /** Whether the profile lists projects at all. */
  shows: boolean;
}) {
  const { change, busy, problem } = useChange();
  const pinned = projects?.filter((project) => project.pinned) ?? [];
  const others = projects?.filter((project) => !project.pinned) ?? [];
  const list = (some: ProfileProject[]) => (
    <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {some.map((project) => (
        <li key={project.id} className="relative">
          <Link
            to="/projects/$number"
            params={{ number: String(project.number) }}
            className="grid h-full content-between gap-3 rounded-xl bg-card p-4 outline-offset-2 hover:bg-accent focus-visible:outline-2"
          >
            <span
              className={
                mine
                  ? "pr-8 font-heading font-medium wrap-anywhere"
                  : "font-heading font-medium wrap-anywhere"
              }
            >
              {project.name}
            </span>
            <span className="text-sm text-muted-fg">Updated {monthOf(project.updatedAt)}</span>
          </Link>
          {mine && (
            <Button
              size="icon"
              variant="ghost"
              className="absolute top-3 right-3"
              aria-label={`${project.pinned ? "Unpin" : "Pin"} ${project.name}`}
              tooltip={project.pinned ? "Unpin" : "Pin"}
              disabledWhy={
                !project.pinned && pinned.length >= MOST_PINS
                  ? `You can pin ${MOST_PINS} projects. Unpin one first`
                  : undefined
              }
              onClick={() => {
                if (!busy)
                  void change(() => setPin({ data: { id: project.id, pinned: !project.pinned } }));
              }}
            >
              {project.pinned ? <RiPushpinFill /> : <RiPushpinLine />}
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
  return (
    <>
      {pinned.length > 0 && (
        <section className="mt-10" aria-labelledby="pinned">
          <h2 id="pinned" className="font-heading text-xl font-semibold tracking-tight">
            Pinned
          </h2>
          {list(pinned)}
        </section>
      )}
      <FieldError className="mt-4 text-sm">{problem}</FieldError>
      {(projects === null || others.length > 0 || (mine && !pinned.length)) && (
        <section className="mt-10" aria-labelledby="projects">
          <h2 id="projects" className="font-heading text-xl font-semibold tracking-tight">
            Projects
          </h2>
          {projects === null ? (
            <p className="mt-3 text-sm text-muted-fg">
              Couldn't load projects. Try again in a while.
            </p>
          ) : others.length ? (
            list(others)
          ) : (
            <p className="mt-3 text-sm text-muted-fg">
              {shows ? (
                "To add a project, make it public in its Share dialog in Sprocket Studio."
              ) : (
                <>
                  Your profile doesn't show projects.{" "}
                  <Link to="/dashboard/account" hash="profile" className="link">
                    Change it in Account
                  </Link>
                </>
              )}
            </p>
          )}
        </section>
      )}
    </>
  );
}
