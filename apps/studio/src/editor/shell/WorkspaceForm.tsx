import {
  RiDeleteBinLine,
  RiFileCopyLine,
  RiLayoutMasonryLine,
  RiPlayLine,
  RiSaveLine,
} from "@remixicon/react";
import type { SideView } from "@sprocket/lang";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldLegend, FieldSet } from "@sprocket/ui/chrome/field";
import { useAppForm } from "@sprocket/ui/form";
import { isListed, useCatalog } from "../../extensions/installed.ts";
import { useInstalled } from "../../extensions/store.ts";
import { store } from "../../project/store.ts";
import { savedSidebar } from "../sidebar/sidebar.ts";
import { followWorkspaceEdit, resetLayout } from "./dock/dock.ts";
import { TITLES } from "./dock/panels.ts";
import { Checklist, IconField, SettingsField } from "./WorkspaceFields.tsx";
import { captureCurrent, captureSource, currentFeatures } from "./workspaceCopies.ts";
import {
  choicesOf,
  editorExtensions,
  extensionPanels,
  PANEL_CHOICES,
  toggleExtension,
  withChoices,
  type PanelChoice,
} from "./workspaceFeatures.ts";
import { DEFAULT_ICON } from "./workspaceIcons.ts";
import { ADVANCED, BASIC, leaveReason, openBuiltIn, openSaved } from "./workspaceMenu.ts";
import {
  getWorkspace,
  openWorkspaces,
  removeWorkspace,
  saveWorkspace,
  useCurrentWorkspace,
  useWorkspaces,
  workspaceNameTaken,
  type SavedWorkspace,
} from "./workspaces.ts";

const SIDE_VIEW_ITEMS: { id: SideView; label: string }[] = [
  { id: "explorer", label: "Explorer" },
  { id: "search", label: "Search" },
  { id: "scm", label: "Source Control" },
  { id: "extensions", label: "Extensions" },
];

function nameProblem(name: string, except?: string) {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a name";
  if (workspaceNameTaken(trimmed, except)) return `“${trimmed}” already exists`;
  return undefined;
}

export function WorkspaceForm({
  workspace,
  copyFrom = "current",
  onSaved,
  onDuplicate,
  onDeleted,
}: {
  /** The one to edit; a new one without it. */
  workspace?: SavedWorkspace;
  copyFrom?: string;
  onSaved: (name: string) => void;
  onDuplicate?: () => void;
  onDeleted?: () => void;
}) {
  const { saved } = useWorkspaces();
  const current = useCurrentWorkspace();
  const reason = leaveReason(current);
  const isOpen = !!workspace && current.kind === "saved" && current.name === workspace.name;
  const here = useInstalled();
  const installed = useCatalog()
    .filter((entry) => entry.running && isListed(entry) && here(entry.extension.id))
    .map((entry) => entry.extension);
  const listed = editorExtensions(installed);
  const panels: PanelChoice[] = [
    ...PANEL_CHOICES.map((name) => ({ name, title: TITLES[name] })),
    ...extensionPanels(listed),
  ];
  const known = panels.map((p) => p.name);
  const features = workspace ? (workspace.features ?? {}) : currentFeatures();
  const sidebar = savedSidebar();

  const form = useAppForm({
    defaultValues: {
      name: workspace?.name ?? "",
      icon: workspace?.icon ?? DEFAULT_ICON,
      sidebar: workspace?.includes.sidebar ?? true,
      blockTheme: workspace?.includes.blockTheme ?? false,
      locked: !!workspace?.locked,
      ...choicesOf(features, known, installed),
      // A new one saves how its editors are arranged, and keeping the open ones would drop that.
      ...(!workspace && { keepOpenEditors: false }),
      copyFrom,
    },
    errorVisibility: ({ fieldState, state }) =>
      fieldState.meta.isDirty || state.submissionAttempts > 0,
    onSubmit: ({ value }) => {
      const name = value.name.trim();
      const { icon, locked } = value;
      const includes = { sidebar: value.sidebar, blockTheme: value.blockTheme };
      if (workspace) {
        // Its layout may have been saved again since this opened.
        const latest = getWorkspace(workspace.name) ?? workspace;
        const now = captureCurrent();
        saveWorkspace(
          {
            ...latest,
            name,
            icon,
            includes,
            locked,
            features: withChoices(latest.features ?? {}, value, known),
            sidebar: latest.sidebar ?? (includes.sidebar ? now.sidebar : undefined),
            blockTheme: latest.blockTheme ?? (includes.blockTheme ? now.blockTheme : undefined),
          },
          workspace.name,
        );
        if (isOpen) followWorkspaceEdit();
        onSaved(name);
      } else {
        saveWorkspace({
          name,
          icon,
          ...captureSource(value.copyFrom),
          includes,
          locked,
          features: withChoices(features, value, known),
        });
        openSaved(name);
        openWorkspaces(null);
      }
    },
  });

  return (
    <form.AppForm>
      <form.Form>
        <h3 className="font-heading text-sm font-medium">
          {workspace ? workspace.name : "New Workspace"}
        </h3>
        <form.Field
          name="name"
          validators={[
            {
              triggers: ["change", "blur"],
              run: ({ value }: { value: string }) => nameProblem(value, workspace?.name),
            },
          ]}
        >
          {(field) => (
            <field.TextField
              label="Name"
              autoFocus={!workspace}
              autoComplete="off"
              restoreWhenEmpty
            />
          )}
        </form.Field>
        <form.Field name="icon">
          {(field) => <IconField value={field.value} onChange={(v) => field.handleChange(v)} />}
        </form.Field>
        {!workspace && (
          <form.Field name="copyFrom">
            {(field) => (
              <field.RadioField
                label="Copy layout from"
                options={[
                  { value: "current", label: "Current layout" },
                  { value: BASIC, label: "Basic" },
                  { value: ADVANCED, label: "Advanced" },
                  ...saved.map((w) => ({ value: `saved:${w.name}`, label: w.name })),
                ]}
              />
            )}
          </form.Field>
        )}
        <FieldSet>
          <FieldLegend variant="label">Layout</FieldLegend>
          <form.Field name="keepOpenEditors">
            {(field) => (
              <field.CheckboxField
                label="Keep open editors"
                description="Switching to this workspace doesn't change the tabs in the editor area."
              />
            )}
          </form.Field>
          <form.Field name="locked">
            {(field) => (
              <field.CheckboxField
                label="Lock panels"
                description="Panels can't be moved or closed. Script tabs still open and close."
              />
            )}
          </form.Field>
          <form.Field name="sidebar">
            {(field) => (
              <field.CheckboxField
                label="Include the side bar"
                description={`${sidebar.view}, ${sidebar.open ? "open" : "closed"}, ${sidebar.width}px wide`}
              />
            )}
          </form.Field>
          <form.Field name="blockTheme">
            {(field) => (
              <field.CheckboxField
                label="Include the block style"
                description={store.state.blockTheme === "dark" ? "Dark blocks" : "Colorful blocks"}
              />
            )}
          </form.Field>
        </FieldSet>
        <form.Field name="hiddenPanels">
          {(field) => (
            <Checklist
              legend="Panels"
              items={panels.map((p) => ({ id: p.name, label: p.title }))}
              isOn={(id) => !field.value.includes(id)}
              onToggle={(id, on) =>
                field.handleChange(on ? field.value.filter((p) => p !== id) : [...field.value, id])
              }
            />
          )}
        </form.Field>
        <form.Field name="sideViews">
          {(field) => (
            <Checklist
              legend="Side bar views"
              items={SIDE_VIEW_ITEMS}
              isOn={(id) => field.value.some((v) => v === id)}
              onToggle={(id, on) =>
                field.handleChange(
                  SIDE_VIEW_ITEMS.map((v) => v.id).filter((v) =>
                    v === id ? on : field.value.includes(v),
                  ),
                )
              }
              atLeastOne="A workspace needs a side bar view."
            />
          )}
        </form.Field>
        {listed.length > 0 && (
          <form.Field name="extensions">
            {(field) => (
              <Checklist
                legend="Extensions"
                items={listed.map((e) => ({ id: e.id, label: e.name }))}
                isOn={(id) => field.value === null || field.value.includes(id)}
                onToggle={(id, on) =>
                  field.handleChange(
                    toggleExtension(
                      field.value,
                      listed.map((e) => e.id),
                      id,
                      on,
                    ),
                  )
                }
              />
            )}
          </form.Field>
        )}
        <form.Field name="settings">
          {(field) => <SettingsField value={field.value} onChange={(v) => field.handleChange(v)} />}
        </form.Field>
        <div className="flex flex-wrap gap-2">
          {workspace ? (
            <>
              <form.Submit>Save</form.Submit>
              <Button
                type="button"
                variant="outline"
                disabledWhy={isOpen ? "It's already open." : reason}
                onClick={() => {
                  openSaved(workspace.name);
                  openWorkspaces(null);
                }}
              >
                <RiPlayLine /> Open
              </Button>
              {!isOpen && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    saveWorkspace({ ...workspace, ...captureCurrent() }, workspace.name)
                  }
                >
                  <RiSaveLine /> Use Current Layout
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                confirm={{ title: `Reset ${workspace.name}'s layout?`, action: "Reset" }}
                onClick={() => {
                  if (isOpen) resetLayout();
                  else saveWorkspace({ ...workspace, dock: {} }, workspace.name);
                }}
              >
                <RiLayoutMasonryLine /> Reset Layout
              </Button>
              <Button type="button" variant="outline" onClick={onDuplicate}>
                <RiFileCopyLine /> Duplicate
              </Button>
              <Button
                type="button"
                variant="destructive"
                confirm={{ title: `Delete ${workspace.name}?`, action: "Delete" }}
                onClick={() => {
                  if (isOpen) openBuiltIn("advanced");
                  removeWorkspace(workspace.name);
                  onDeleted?.();
                }}
              >
                <RiDeleteBinLine /> Delete
              </Button>
            </>
          ) : (
            <>
              <form.Submit>Create</form.Submit>
              <Button type="button" variant="ghost" onClick={() => openWorkspaces(null)}>
                Cancel
              </Button>
            </>
          )}
        </div>
      </form.Form>
    </form.AppForm>
  );
}
