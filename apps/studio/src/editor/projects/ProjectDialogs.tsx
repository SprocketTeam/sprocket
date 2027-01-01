import { RiArrowLeftLine, RiFileLine } from "@remixicon/react";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Pages } from "@sprocket/ui/chrome/pages";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { rewardEarlyPunishLate, useAppForm, useFieldControlId } from "@sprocket/ui/form";
import type { AnyFieldApi } from "@tanstack/react-form";
import {
  clearLinkedTemplate,
  clearRenameTarget,
  createProjectIn,
  linkedTeam,
  linkedTemplateId,
  renameTarget,
  TEMPLATE_ICONS,
} from "./projectDialogs.ts";
import { OpenProjectDialog } from "./OpenProjectDialog.tsx";
import { ExportDialog } from "./ExportDialog.tsx";
import { KindCards } from "./KindCards.tsx";
import { ProjectInfoDialog } from "./ProjectInfoDialog.tsx";
import { ProjectLinkDialog } from "./ProjectLinkDialog.tsx";
import { findEntry } from "../../project/files.ts";
import { useStudio } from "../../project/store.ts";
import type { Project, ProjectType } from "../../project/model.ts";
import { makeTemplate, TEMPLATE_OFFLINE } from "../../project/templateFetch.ts";
import { TEMPLATE_INFO } from "../../project/templateList.ts";
import { PROJECT_KINDS, type ProjectKind } from "./projectKinds.ts";
import { newProjectRequest, renameProjectRequest } from "../shell/commands.ts";
import { newProject, renameProject } from "./actions.ts";
import { builtInWorkspace } from "../shell/workspaces.ts";
import { useKept } from "../../ui/useKept.ts";

const useRequest = (request: typeof newProjectRequest) =>
  useSyncExternalStore(request.subscribe, request.get, () => false);

function nameProblem(name: string) {
  return name.trim() ? undefined : "Enter a name";
}

export function ProjectDialogs() {
  return (
    <>
      <NewProjectDialog />
      <OpenProjectDialog />
      <ProjectLinkDialog />
      <ExportDialog />
      <RenameProjectDialog />
      <ProjectInfoDialog />
    </>
  );
}

const kindFor = (type: ProjectType) =>
  PROJECT_KINDS.flatMap((g) => g.kinds).find((k) => k.type === type) ?? null;

function NewProjectDialog() {
  const open = useRequest(newProjectRequest);
  const [kind, setKind] = useState<ProjectKind | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    const linked = open && TEMPLATE_INFO.find((t) => t.id === linkedTemplateId());
    if (linked) setKind(kindFor(linked.type));
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => newProjectRequest.set(next)}
      onOpenChangeComplete={(opened) => {
        if (opened) return;
        setKind(null);
        clearLinkedTemplate();
      }}
    >
      <DialogContent className="sm:max-w-3xl">
        <Pages
          page={kind?.id ?? "kind"}
          fade
          focus="input, .option-card:enabled"
          onBack={kind ? () => setKind(null) : undefined}
        >
          {kind?.type ? (
            <NewProjectForm kind={kind} type={kind.type} onBack={() => setKind(null)} />
          ) : (
            <KindPicker onPick={setKind} />
          )}
        </Pages>
      </DialogContent>
    </Dialog>
  );
}

function KindPicker({ onPick }: { onPick: (kind: ProjectKind) => void }) {
  return (
    <div className="grid gap-4">
      <DialogHeader>
        <DialogTitle>New Project</DialogTitle>
        {/*<DialogDescription>What do you want to make or learn?</DialogDescription>*/}
      </DialogHeader>
      <div className="-mx-1 scroll-fade flex max-h-[min(36rem,70vh)] flex-col gap-4 overflow-y-auto px-1 pb-1">
        <KindCards onPick={onPick} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => newProjectRequest.set(false)}>
          Cancel
        </Button>
      </DialogFooter>
    </div>
  );
}

function NewProjectForm({
  kind,
  type,
  onBack,
}: {
  kind: ProjectKind;
  type: ProjectType;
  onBack: () => void;
}) {
  const templates = TEMPLATE_INFO.filter((t) => t.type === type);
  const [template, setTemplate] = useState(
    () => (templates.find((t) => t.id === linkedTemplateId()) ?? templates[0])?.id ?? "empty",
  );
  const [team] = useState(linkedTeam);
  const form = useAppForm({
    defaultValues: { name: "Untitled", workspace: builtInWorkspace() as string },
    onSubmit: async ({ value, createValidationError }) => {
      let project: Project;
      try {
        project = await makeTemplate(template);
      } catch {
        return createValidationError({ form: TEMPLATE_OFFLINE, fields: {} });
      }
      newProjectRequest.set(false);
      createProjectIn(value.workspace === "basic" ? "basic" : "advanced", () =>
        newProject(template, project, value.name, team),
      );
      return undefined;
    },
  });
  return (
    <form.AppForm>
      <form.Form>
        <DialogHeader>
          <DialogTitle>
            New {kind.name}
            {team && ` in ${team.name}`}
          </DialogTitle>
          <DialogDescription>
            Start empty, or from a template you can change however you like.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <form.Field
            name="name"
            validators={[
              rewardEarlyPunishLate(({ value }: { value: string }) => nameProblem(value)),
            ]}
          >
            {(field) => (
              <field.TextField label="Name" autoFocus autoComplete="off" restoreWhenEmpty />
            )}
          </form.Field>
          <form.Field name="workspace">
            {(field) => (
              <field.Field>
                <field.Label>Workspace</field.Label>
                <WorkspaceSelect field={field} />
              </field.Field>
            )}
          </form.Field>
        </div>
        <div
          role="radiogroup"
          aria-label="Template"
          className="grid grid-cols-2 gap-2 sm:grid-cols-3"
        >
          {templates.map((t) => {
            const Icon = TEMPLATE_ICONS[t.id] ?? RiFileLine;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={template === t.id}
                onClick={() => setTemplate(t.id)}
                onDoubleClick={() => void form.handleSubmit()}
                className="option-card flex flex-col items-start gap-1 rounded-lg border p-3 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="size-5 text-muted-fg" aria-hidden />
                <span className="text-sm font-medium">{t.name}</span>
                <span className="text-xs text-muted-fg">{t.description}</span>
              </button>
            );
          })}
        </div>
        <form.FormAlert />
        <DialogFooter className="sm:justify-between">
          <Button type="button" variant="ghost" onClick={onBack}>
            <RiArrowLeftLine data-icon="inline-start" />
            Back
          </Button>
          <form.Submit>Create</form.Submit>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
}

const WORKSPACES: Record<string, string> = { basic: "Basic", advanced: "Advanced" };

function WorkspaceSelect({ field }: { field: AnyFieldApi }) {
  return (
    <Select
      value={field.value as string}
      onValueChange={(value) => value !== null && field.handleChange(value)}
    >
      <SelectTrigger id={useFieldControlId(field)} className="w-full">
        <SelectValue>{(value: string) => WORKSPACES[value]}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {Object.entries(WORKSPACES).map(([value, label]) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function RenameProjectDialog() {
  const open = useRequest(renameProjectRequest);
  const current = useStudio((s) => s.workspace);
  const id = useKept(open ? (renameTarget() ?? current) : null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        renameProjectRequest.set(next);
        if (!next) clearRenameTarget();
      }}
    >
      <DialogContent>{id && <RenameForm id={id} />}</DialogContent>
    </Dialog>
  );
}

function RenameForm({ id }: { id: string }) {
  const openName = useStudio((s) => (s.workspace === id ? s.project.name : undefined));
  const form = useAppForm({
    defaultValues: { name: openName ?? findEntry(id)?.name ?? "" },
    onSubmit: ({ value }) => {
      renameProject(id, value.name);
      renameProjectRequest.set(false);
      clearRenameTarget();
    },
  });
  return (
    <form.AppForm>
      <form.Form>
        <DialogHeader>
          <DialogTitle>Rename Project</DialogTitle>
        </DialogHeader>
        <form.Field
          name="name"
          validators={[rewardEarlyPunishLate(({ value }: { value: string }) => nameProblem(value))]}
        >
          {(field) => (
            <field.TextField
              label="Name"
              autoFocus
              autoComplete="off"
              restoreWhenEmpty
              onFocus={(e) => e.currentTarget.select()}
            />
          )}
        </form.Field>
        <form.FormAlert />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => renameProjectRequest.set(false)}>
            Cancel
          </Button>
          <form.Submit>Rename</form.Submit>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
}
