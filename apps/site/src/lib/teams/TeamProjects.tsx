import { TRASH_DAYS, type TeamWithProjects } from "@sprocket/course";
import { Alert, AlertTitle } from "@sprocket/ui/chrome/alert";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { useRouter } from "@tanstack/react-router";
import { Section } from "#lib/account/Section.tsx";
import { size } from "#lib/dashboard/format.ts";
import { toastMoved } from "#lib/cloud/useMany.ts";
import { useSiteLinks } from "#lib/site.ts";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";
import { trashTeamProject } from "./actions.ts";
import { useChange } from "./useChange.ts";

export type ShownProject = TeamWithProjects["projects"][number] & { edited: string };

export function TeamProjects({
  teamId,
  most,
  projects,
  organization = false,
}: {
  teamId: string;
  most: number | null;
  /** Null when the studio didn't answer. */
  projects: ShownProject[] | null;
  /** The team is an organization's, so its projects are never shared outside it. */
  organization?: boolean;
}) {
  const links = useSiteLinks();
  const router = useRouter();
  const { change, busy, problem } = useChange();
  const trash = (project: ShownProject) =>
    change(async () => {
      const id = await trashTeamProject({ data: { teamId, projectId: project.id } });
      toastMoved(`“${project.name}”`, id ? [id] : [], () => router.invalidate());
    });
  return (
    <Section
      title="Projects"
      description={projects && most !== null ? `${projects.length} of ${most}` : undefined}
      actions={
        <ButtonAnchor href={links.newTeamProject(teamId)} variant="secondary">
          New Project
        </ButtonAnchor>
      }
    >
      <FieldError className="text-sm">{problem}</FieldError>
      {!projects ? (
        <Alert className="p-4 text-sm">
          <AlertTitle>Couldn't load the team's projects</AlertTitle>
        </Alert>
      ) : projects.length ? (
        <ul className="divide-y overflow-hidden rounded-xl bg-card">
          {projects.map((project) => (
            <li key={project.id} className="flex items-center gap-2 pr-2">
              <a
                href={links.cloudProject(project.id, teamId)}
                className="motion-hover grid min-w-0 flex-1 grid-cols-[1fr_auto] items-center gap-4 px-4 py-3 text-sm hover:bg-accent sm:grid-cols-[1fr_9rem_5rem]"
              >
                <span className="truncate font-medium">{project.name}</span>
                <span className="text-muted-fg max-sm:hidden">{project.edited}</span>
                <span className="text-right text-muted-fg tabular-nums">{size(project.size)}</span>
              </a>
              {project.manage && (
                <Button
                  variant="ghost"
                  disabled={busy}
                  aria-label={`Delete ${project.name}`}
                  // Undo can't bring a shared link back, and an organization's teams have none.
                  confirm={
                    organization
                      ? undefined
                      : {
                          title: `Move “${project.name}” to the trash?`,
                          description: `It can be restored for ${TRASH_DAYS} days, and still uses the owner's storage until then. If it's shared, its link stops working now.`,
                          action: "Move to Trash",
                        }
                  }
                  onClick={() => void trash(project)}
                >
                  {organization ? "Delete" : "Delete…"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-fg">No projects</p>
      )}
    </Section>
  );
}
