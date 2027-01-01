import { useState } from "react";
import {
  RiAddLine,
  RiArrowGoBackLine,
  RiFileCopyLine,
  RiLayoutMasonryLine,
  RiPlayLine,
} from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@sprocket/ui/chrome/item";
import { useKept } from "../../ui/useKept.ts";
import { ACADEMY_ID } from "../../extensions/owned.ts";
import { runCommand } from "./commands.ts";
import { resetLayout } from "./dock/dock.ts";
import { WorkspaceForm } from "./WorkspaceForm.tsx";
import { WorkspaceIcon } from "./WorkspaceIcon.tsx";
import { duplicateWorkspace } from "./workspaceCopies.ts";
import {
  ADVANCED,
  BASIC,
  leaveReason,
  useWorkspaceGroups,
  valueOf,
  type WorkspaceEntry,
} from "./workspaceMenu.ts";
import {
  getWorkspace,
  openWorkspaces,
  ownerName,
  useCurrentWorkspace,
  useWorkspaceDialog,
  useWorkspaces,
  type WorkspaceDialogTarget,
} from "./workspaces.ts";

const DESCRIPTIONS: Record<string, string> = {
  [BASIC]: "One tab to edit and play, without the Signals, Mixer, and Debugger panels.",
  [`ext:${ACADEMY_ID}`]:
    "The workspace for lessons. Each lesson picks the panels, blocks, and commands it needs. Open goes to your last lesson.",
  [ADVANCED]: "See and use all the features of the editor. For power-users and tinkerers.",
};

const selectedBy = ({ select }: WorkspaceDialogTarget): string =>
  select === "basic" ? BASIC : select === "create" ? ADVANCED : select;

export function WorkspacesDialog() {
  const target = useWorkspaceDialog();
  const shown = useKept(target);
  return (
    <Dialog open={target !== null} onOpenChange={(next) => !next && openWorkspaces(null)}>
      <DialogContent size="large">{shown && <WorkspacesBody target={shown} />}</DialogContent>
    </Dialog>
  );
}

function WorkspacesBody({ target }: { target: WorkspaceDialogTarget }) {
  const groups = useWorkspaceGroups();
  useWorkspaces();
  const current = valueOf(useCurrentWorkspace());
  const [selected, setSelected] = useState(() => selectedBy(target));
  const workspace = selected.startsWith("saved:")
    ? getWorkspace(selected.slice("saved:".length))
    : undefined;
  const entry = groups.flatMap((g) => g.entries).find((e) => e.value === selected);
  const select = (name: string | undefined) => name && setSelected(`saved:${name}`);

  return (
    <>
      <DialogHeader>
        <DialogTitle>Workspaces</DialogTitle>
        <DialogDescription>
          A workspace sets where your panels are and what the editor offers: panels, menus,
          commands, extensions, and settings.
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-h-0 grid-cols-[15rem_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto border-r p-2">
          <Button
            variant="outline"
            size="sm"
            className="shrink-0 justify-start"
            aria-pressed={selected === "new"}
            onClick={() => setSelected("new")}
          >
            <RiAddLine /> New Workspace
          </Button>
          {groups.map((group) => (
            <section key={group.label} aria-label={group.label} className="flex flex-col gap-px">
              <h3 className="px-2 py-1 text-xs text-muted-fg">{group.label}</h3>
              {group.entries.map((e) => (
                <WorkspaceRow
                  key={e.value}
                  entry={e}
                  selected={e.value === selected}
                  open={e.value === current}
                  onSelect={() => setSelected(e.value)}
                />
              ))}
            </section>
          ))}
        </div>
        <div className="min-h-0 overflow-y-auto p-4">
          {selected === "new" ? (
            <WorkspaceForm key="new" copyFrom={target.copyFrom} onSaved={select} />
          ) : workspace ? (
            <WorkspaceForm
              key={workspace.name}
              workspace={workspace}
              onSaved={select}
              onDuplicate={() => select(duplicateWorkspace(selected))}
              onDeleted={() => setSelected(ADVANCED)}
            />
          ) : (
            entry && (
              <WorkspaceDetails
                entry={entry}
                open={entry.value === current}
                onDuplicate={() => select(duplicateWorkspace(selected))}
              />
            )
          )}
        </div>
      </div>
    </>
  );
}

function WorkspaceRow({
  entry,
  selected,
  open,
  onSelect,
}: {
  entry: WorkspaceEntry;
  selected: boolean;
  open: boolean;
  onSelect: () => void;
}) {
  return (
    <Item
      size="xs"
      className="flex-nowrap gap-2 px-2 py-1.5"
      render={<button type="button" />}
      aria-current={selected || undefined}
      onClick={onSelect}
    >
      <ItemMedia variant="icon">
        <WorkspaceIcon name={entry.icon} />
      </ItemMedia>
      <ItemContent className="min-w-0 group-data-[size=xs]/item:gap-0">
        <ItemTitle className="block w-full truncate">{entry.name}</ItemTitle>
        {entry.from && entry.from !== entry.name && (
          <ItemDescription className="text-2xs line-clamp-1">{entry.from}</ItemDescription>
        )}
      </ItemContent>
      {open && <ItemActions className="text-muted-fg">Open</ItemActions>}
    </Item>
  );
}

/** One you can't edit: built in, or from an extension. */
function WorkspaceDetails({
  entry,
  open,
  onDuplicate,
}: {
  entry: WorkspaceEntry;
  open: boolean;
  onDuplicate: () => void;
}) {
  const { contributed } = useWorkspaces();
  const reason = leaveReason(useCurrentWorkspace());
  const offered = contributed.find((w) => entry.value === `contributed:${w.extension}:${w.id}`);
  const project = entry.value.startsWith("ext:");
  const description = project
    ? (DESCRIPTIONS[entry.value] ??
      `Each project that ${entry.from} opens picks its panels, blocks, and commands. Open goes to the last one.`)
    : (DESCRIPTIONS[entry.value] ?? offered?.description);
  return (
    <div className="grid content-start gap-3">
      <div>
        <h3 className="font-heading text-sm font-medium">{entry.name}</h3>
        {description && <p className="text-muted-fg">{description}</p>}
        {!open && reason && <p className="text-muted-fg">{reason}</p>}
        {offered?.locked && <p className="text-muted-fg">Its panels can't be moved or closed.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          disabledWhy={open ? "It's already open." : reason}
          onClick={() => {
            entry.open();
            openWorkspaces(null);
          }}
        >
          <RiPlayLine /> Open
        </Button>
        {!open && reason && (
          <Button variant="outline" onClick={() => runCommand("workspace.exit")}>
            <RiArrowGoBackLine /> Exit {ownerName()}
          </Button>
        )}
        {!project && (
          <>
            <Button variant="outline" onClick={onDuplicate}>
              <RiFileCopyLine /> Duplicate
            </Button>
            <Button
              variant="outline"
              disabledWhy={open ? undefined : `Open ${entry.name} to reset its layout.`}
              confirm={{ title: `Reset ${entry.name}'s layout?`, action: "Reset" }}
              onClick={resetLayout}
            >
              <RiLayoutMasonryLine /> Reset Layout
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
