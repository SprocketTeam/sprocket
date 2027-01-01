import { useMemo, useRef, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import { Button } from "@sprocket/ui/chrome/button";
import { Checkbox } from "@sprocket/ui/chrome/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import {
  RiFileCodeLine,
  RiPaintBrushLine,
  RiFileLine,
  RiFileSettingsLine,
  RiSettingsLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import { diffLines, type FileStatus } from "../../project/changes.ts";
import { DiffLines } from "../panels/DiffPanel.tsx";
import { SceneIcon } from "./NodeIcon.tsx";
import type { Project } from "../../project/model.ts";
import { store } from "../../project/store.ts";
import { setSetting } from "../../settings.ts";
import { showSettingsCategory } from "../../settings/category.ts";
import { openSettings } from "../shell/dock/dock.ts";
import { Hint } from "../../ui/Hint.tsx";
import { notify } from "../shell/notifications.ts";
import {
  playChangeList,
  playChangesOffer,
  type PlayChange,
  type PlayChangeKind,
} from "./playChanges.ts";
import { useKept } from "../../ui/useKept.ts";

const STATUS: Record<FileStatus, { letter: string; label: string; className: string }> = {
  added: { letter: "A", label: "Added", className: "text-success" },
  modified: { letter: "M", label: "Changed", className: "text-warning" },
  deleted: { letter: "D", label: "Removed", className: "text-destructive" },
  renamed: { letter: "R", label: "Renamed", className: "text-info" },
};

const ICONS: Record<Exclude<PlayChangeKind, "scene">, RemixiconComponentType> = {
  node: RiFileSettingsLine,
  script: RiFileCodeLine,
  style: RiPaintBrushLine,
  settings: RiSettingsLine,
  asset: RiFileLine,
};

export function PlayChangesDialog() {
  const offer = playChangesOffer.useValue();
  const before = offer?.before;
  const shown = useKept(offer);
  const shownBefore = shown?.before;
  const [remember, setRemember] = useState(false);
  const [listing, setListing] = useState(false);
  const changes = useMemo(
    () => (shownBefore ? playChangeList(shownBefore, store.state.project) : []),
    [shownBefore],
  );
  // The buttons also close the dialog, which would answer a second time.
  const answered = useRef<Project | null>(null);
  const close = (choice: "keep" | "discard") => {
    if (!before || answered.current === before) return;
    answered.current = before;
    if (choice === "discard") store.discardPlayChanges(before);
    if (remember && offer?.remember) {
      setSetting("run.onStop", choice);
      notify({
        title: `Sprocket will ${choice === "keep" ? "keep" : "discard"} changes made while playing`,
        detail: "You can change this in Settings > When the Game Stops.",
        actions: [
          {
            label: "Open Settings",
            run: () => {
              openSettings();
              showSettingsCategory("Editor");
            },
          },
        ],
      });
    }
    setRemember(false);
    setListing(false);
    playChangesOffer.set(null);
    offer?.after?.();
  };
  return (
    <AlertDialog open={!!before} onOpenChange={(open) => !open && close("keep")}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Keep changes made while running?</AlertDialogTitle>
          <AlertDialogDescription>
            You made{" "}
            <Button
              variant="link"
              className="h-auto p-0 text-xs/relaxed underline"
              onClick={() => setListing(true)}
            >
              {changes.length === 1 ? "1 edit" : `${changes.length} edits`}
            </Button>{" "}
            while the project was running.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {shown?.remember && (
          <label className="flex items-center gap-2 text-xs text-muted-fg">
            <Checkbox checked={remember} onCheckedChange={setRemember} />
            Don't ask again
          </label>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel variant="outline" onClick={() => close("discard")}>
            Discard
          </AlertDialogCancel>
          <AlertDialogAction onClick={() => close("keep")}>Keep Changes</AlertDialogAction>
        </AlertDialogFooter>
        <Dialog open={listing} onOpenChange={setListing}>
          <ChangesList changes={changes} />
        </Dialog>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ChangesList({ changes }: { changes: PlayChange[] }) {
  const diffs = useMemo(
    () =>
      changes.map((change) => {
        const lines = diffLines(change.before, change.after);
        return {
          change,
          lines,
          added: lines.filter((l) => l.kind === "added").length,
          removed: lines.filter((l) => l.kind === "removed").length,
        };
      }),
    [changes],
  );
  const [picked, setPicked] = useState(changes[0]?.key);
  const shown = diffs.find((d) => d.change.key === picked) ?? diffs[0];
  return (
    <DialogContent
      size="large"
      showCloseButton={false}
      className="grid-rows-[auto_minmax(0,1fr)_auto]"
    >
      <DialogHeader>
        <DialogTitle>Changes made while playing</DialogTitle>
      </DialogHeader>
      <div className="flex min-h-0">
        <ul className="w-72 shrink-0 overflow-y-auto border-r p-1">
          {diffs.map(({ change, added, removed }) => {
            const status = STATUS[change.status];
            const Icon = change.kind === "scene" ? null : ICONS[change.kind];
            return (
              <li key={change.key}>
                <button
                  type="button"
                  className={cn(
                    "flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-left hover:bg-accent/50",
                    change.key === shown?.change.key && "bg-accent hover:bg-accent",
                  )}
                  onClick={() => setPicked(change.key)}
                >
                  {Icon ? (
                    <Icon
                      className={cn(
                        "size-3.5 shrink-0",
                        change.kind === "script" ? "text-info" : "text-muted-fg",
                      )}
                    />
                  ) : (
                    <SceneIcon type={change.sceneKind ?? "2d"} />
                  )}
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate",
                      change.status === "deleted" && "line-through",
                    )}
                  >
                    {change.what}
                  </span>
                  <span className="shrink-0 font-mono text-[11px]">
                    {added > 0 && <span className="text-success">+{added} </span>}
                    {removed > 0 && <span className="text-destructive">−{removed} </span>}
                    <Hint label={status.label}>
                      <span className={status.className}>{status.letter}</span>
                    </Hint>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="min-w-0 flex-1 overflow-auto py-1 font-mono text-[12px] leading-5">
          {shown?.lines.some((l) => l.kind !== "same") ? (
            <DiffLines lines={shown.lines} />
          ) : (
            <p className="px-4 py-2 font-sans text-xs text-muted-fg">
              {shown?.change.kind === "script" ? "Only block positions changed" : "No details"}
            </p>
          )}
        </div>
      </div>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Back</DialogClose>
      </DialogFooter>
    </DialogContent>
  );
}
