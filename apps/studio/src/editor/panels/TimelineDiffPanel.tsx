import { RiFileCodeLine, RiFileSettingsLine, RiHistoryLine } from "@remixicon/react";
import type { IDockviewPanelProps } from "dockview-react";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "@sprocket/ui/chrome/button";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { Tabs, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { previewOfScript } from "../../blocks/preview.ts";
import { projectDiff, type FileDiff, type FileStatus } from "../../project/changes.ts";
import { findScript, type Project } from "../../project/model.ts";
import { store, useStudio, type TimelineEntry } from "../../project/store.ts";
import { clockTime } from "../../time.ts";
import { sideTitle } from "./timelineDiffPanel.ts";
import { discardRecovery, recoveryOffer, restoreRecovery } from "../projects/recovery.ts";
import { BlockPreview } from "../canvas/BlockPreview.tsx";
import { DiffLines } from "./DiffPanel.tsx";
import { Hint } from "../../ui/Hint.tsx";

export interface TimelineDiffParams {
  /** The older side: a Timeline entry id, or unsaved work kept by an emergency snapshot. */
  from: number | "recovery";
  /** The newer side: a Timeline entry id, or the project as it is now. */
  to: number | "current";
}

const STATUS: Record<FileStatus, { letter: string; label: string; className: string }> = {
  added: { letter: "A", label: "Added", className: "text-success" },
  modified: { letter: "M", label: "Modified", className: "text-warning" },
  deleted: { letter: "D", label: "Deleted", className: "text-destructive" },
  renamed: { letter: "R", label: "Renamed", className: "text-info" },
};

interface Side {
  title: string;
  project: Project;
  entry?: TimelineEntry;
}

export function TimelineDiffPanel({ params, api }: IDockviewPanelProps<TimelineDiffParams>) {
  const timeline = useStudio((s) => s.timeline);
  const current = useStudio((s) => s.project);
  const recovery = recoveryOffer.useValue();
  const [mode, setMode] = useState<"text" | "blocks">("text");
  const sideOf = (ref: TimelineDiffParams["from"] | "current"): Side | undefined => {
    if (ref === "current") return { title: "Current", project: current };
    if (ref === "recovery")
      return recovery?.workspace === store.state.workspace
        ? { title: "Unsaved work", project: recovery.project }
        : undefined;
    const entry = timeline.find((e) => e.id === ref);
    return entry && { title: sideTitle(entry), project: entry.project, entry };
  };
  const before = sideOf(params.from);
  const after = sideOf(params.to);
  const files = before && after ? projectDiff(before.project, after.project) : [];
  // Tabs reopened from a saved layout keep whatever title they were saved with.
  const title = before && after ? `${before.title} ↔ ${after.title}` : "Compare";
  useEffect(() => {
    if (api.title !== title) api.setTitle(title);
  }, [api, title]);

  if (!before || !after) {
    return (
      <Empty className="size-full">
        <EmptyDescription>
          {params.from === "recovery"
            ? "The unsaved work was restored or discarded."
            : "This version is no longer in the Timeline."}
        </EmptyDescription>
      </Empty>
    );
  }

  // Comparing with the current version restores the older side; otherwise the newer one.
  const target = params.to === "current" ? before.entry : after.entry;
  const canRestore = !!target && target.project !== current;

  return (
    <div className="flex size-full flex-col bg-background">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b px-2 text-xs">
        <span className="truncate">
          <Hint label={before.entry?.label}>
            <span>{before.title}</span>
          </Hint>
          <span className="px-1.5 text-muted-fg">↔</span>
          <Hint label={after.entry?.label}>
            <span>{after.title}</span>
          </Hint>
        </span>
        <span className="shrink-0 text-muted-fg">
          {files.length ? `${files.length} ${files.length === 1 ? "file" : "files"}` : ""}
        </span>
        <Tabs
          className="ml-auto"
          value={mode}
          onValueChange={(value) => setMode(value as typeof mode)}
        >
          <TabsList variant="segmented" aria-label="View">
            <TabsTrigger value="text">TypeScript</TabsTrigger>
            <TabsTrigger value="blocks">Blocks</TabsTrigger>
          </TabsList>
        </Tabs>
        {params.from === "recovery" && (
          <>
            <Button
              size="sm"
              variant="outline"
              confirm={{
                title: "Discard unsaved work?",
                description: "It can't be restored.",
                action: "Discard",
              }}
              onClick={discardRecovery}
            >
              Discard
            </Button>
            <Button size="sm" onClick={restoreRecovery}>
              <RiHistoryLine /> Restore unsaved work
            </Button>
          </>
        )}
        {canRestore && (
          <Hint label={`Restore the version from ${clockTime(target.time)}`}>
            <Button size="sm" variant="outline" onClick={() => store.restore(target.id)}>
              <RiHistoryLine /> Restore
            </Button>
          </Hint>
        )}
      </div>
      {files.length ? (
        <div className="scroll-fade min-h-0 flex-1 overflow-auto pb-4">
          {files.map((file) => (
            <FileSection
              key={`${file.id}:${file.kind}`}
              file={file}
              mode={mode}
              before={before}
              after={after}
            />
          ))}
        </div>
      ) : (
        <Empty className="flex-1">
          <EmptyDescription>
            {params.to === "current" ? "Same as the current version" : "No changes"}
          </EmptyDescription>
        </Empty>
      )}
    </div>
  );
}

function FileSection({
  file,
  mode,
  before,
  after,
}: {
  file: FileDiff;
  mode: "text" | "blocks";
  before: Side;
  after: Side;
}) {
  const status = STATUS[file.status];
  const Icon = file.kind === "script" ? RiFileCodeLine : RiFileSettingsLine;
  const blocks = mode === "blocks" && file.kind === "script";
  return (
    <section>
      <h3 className="sticky top-0 z-10 flex h-7 items-center gap-1.5 border-b bg-muted/60 px-3 text-xs font-normal backdrop-blur">
        <Icon className={cn("size-3.5", file.kind === "script" ? "text-info" : "text-muted-fg")} />
        <span className={cn(file.status === "deleted" && "line-through")}>
          {file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
        </span>
        <span className="ml-auto font-mono text-[11px]">
          {file.added > 0 && <span className="text-success">+{file.added} </span>}
          {file.removed > 0 && <span className="text-destructive">−{file.removed} </span>}
        </span>
        <Hint label={status.label}>
          <span className={cn("font-mono text-[11px]", status.className)}>{status.letter}</span>
        </Hint>
      </h3>
      {blocks ? (
        <div className="grid grid-cols-2 divide-x">
          <ScriptBlocks side={before} id={file.id} />
          <ScriptBlocks side={after} id={file.id} />
        </div>
      ) : (
        <div className="py-1 font-mono text-[12px] leading-5">
          {file.lines.some((l) => l.kind !== "same") ? (
            <DiffLines lines={file.lines} />
          ) : (
            <p className="px-4 font-sans text-xs text-muted-fg">
              {file.kind === "script" ? "Only block positions changed" : "No changes"}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function ScriptBlocks({ side, id }: { side: Side; id: string }) {
  const theme = useStudio((s) => s.blockTheme);
  const script = findScript(side.project, id)?.script;
  const svg = useMemo(() => script && previewOfScript(script, theme), [script, theme]);
  return (
    <div className="min-w-0 p-3">
      <p className="pb-2 text-[11px] text-muted-fg">{side.title}</p>
      {!script ? (
        <p className="text-xs text-muted-fg">Not in this version</p>
      ) : svg ? (
        <BlockPreview svg={svg} />
      ) : (
        <p className="text-xs text-muted-fg">Can't show these blocks</p>
      )}
    </div>
  );
}
