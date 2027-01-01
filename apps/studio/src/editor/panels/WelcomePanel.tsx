import { PRODUCT } from "@sprocket/course";
import {
  RiFileAddLine,
  RiFileLine,
  RiFolderOpenLine,
  RiUploadLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import { useStudio } from "../../project/store.ts";
import { newProjectRequest, openProjectRequest } from "../shell/commands.ts";
import { createNodeRequest } from "../scene/createNodeDialog.ts";
import { closeWelcome } from "../shell/dock/dock.ts";
import { useProjects } from "../projects/projectDialogs.ts";
import { openFile, openProject } from "../projects/actions.ts";
import { ago, useNow } from "../../time.ts";

export function WelcomePanel() {
  const workspace = useStudio((s) => s.workspace);
  const name = useStudio((s) => s.project.name);
  const recent = useProjects()
    .filter((p) => p.id !== workspace)
    .toSorted((a, b) => b.opened - a.opened)
    .slice(0, 5);
  const now = useNow();
  return (
    <div className="size-full overflow-auto bg-background">
      <div className="mx-auto grid max-w-xl gap-10 px-10 py-16">
        <header>
          <h1 className="text-3xl font-light tracking-tight">{PRODUCT}</h1>
          <p className="mt-1 text-muted-fg">{name}</p>
        </header>
        <Section title="Start">
          <Action
            icon={RiFileLine}
            onClick={() => {
              closeWelcome();
              createNodeRequest.set({ kind: "add", parentId: null });
            }}
          >
            Empty Project
          </Action>
          <Action icon={RiFileAddLine} onClick={() => newProjectRequest.set(true)}>
            New Project from Template…
          </Action>
          <Action icon={RiFolderOpenLine} onClick={() => openProjectRequest.set(true)}>
            Open…
          </Action>
          <Action icon={RiUploadLine} onClick={() => void openFile()}>
            Open File…
          </Action>
        </Section>
        {recent.length > 0 && (
          <Section title="Recent">
            {recent.map((p) => (
              <li key={p.id} className="flex items-baseline gap-3 text-sm">
                <button
                  type="button"
                  onClick={() => openProject(p.id)}
                  className="truncate text-primary outline-none hover:underline focus-visible:underline"
                >
                  {p.name}
                </button>
                <span className="shrink-0 text-xs text-muted-fg">{ago(p.opened, now)}</span>
              </li>
            ))}
          </Section>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-medium text-muted-fg">{title}</h2>
      <ul className="flex flex-col gap-1.5">{children}</ul>
    </section>
  );
}

function Action({
  icon: Icon,
  onClick,
  children,
}: {
  icon: RemixiconComponentType;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex items-center gap-2 text-sm text-primary outline-none hover:underline focus-visible:underline"
      >
        <Icon className="size-4" aria-hidden />
        {children}
      </button>
    </li>
  );
}
