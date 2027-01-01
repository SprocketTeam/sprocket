import { RiDownloadLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { Section } from "#lib/account/Section.tsx";
import { size } from "#lib/dashboard/format.ts";
import { projectFile } from "./projectFile.ts";

export function ChildProjects({
  childId,
  projects,
}: {
  childId: string;
  projects: { id: string; name: string; edited: string; bytes: number }[];
}) {
  return (
    <Section title="Projects in Sprocket Cloud">
      {projects.length ? (
        <ul className="divide-y rounded-xl bg-card">
          {projects.map((project) => (
            <li
              key={project.id}
              className="grid grid-cols-[1fr_auto_auto] items-center gap-4 px-4 py-2 text-sm sm:grid-cols-[1fr_9rem_5rem_auto]"
            >
              <span className="truncate font-medium">{project.name}</span>
              <span className="text-muted-fg max-sm:hidden">{project.edited}</span>
              <span className="text-right text-muted-fg tabular-nums">{size(project.bytes)}</span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Download ${project.name}`}
                tooltip="Download"
                role={undefined}
                render={
                  <a
                    href={projectFile(childId, project.id)}
                    download={`${project.name}.sprocket`}
                  />
                }
              >
                <RiDownloadLine />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-fg">
          No projects in Sprocket Cloud. Projects saved on a device don't show here.
        </p>
      )}
    </Section>
  );
}
