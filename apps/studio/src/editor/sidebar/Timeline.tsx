import { RiArrowGoBackLine, RiArrowLeftRightLine, RiHistoryLine } from "@remixicon/react";
import { useMemo, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import {
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@sprocket/ui/chrome/sidebar";
import {
  createTooltipController,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@sprocket/ui/chrome/tooltip";
import { undo } from "../../blocks/undoBridge.ts";
import { projectDiff } from "../../project/changes.ts";
import { store, useStudio, type TimelineEntry } from "../../project/store.ts";
import { openTimelineDiff } from "../shell/dock/dock.ts";
import { sideTitle } from "../panels/timelineDiffPanel.ts";
import { ago, clockTime, fullTime, useNow } from "../../time.ts";
import { Hint } from "../../ui/Hint.tsx";

const DAY = 24 * 60 * 60 * 1000;

function dayTitle(time: number, now: number) {
  const start = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((start(now) - start(time)) / DAY);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return new Date(time).toLocaleDateString([], { weekday: "long" });
  const sameYear = new Date(time).getFullYear() === new Date(now).getFullYear();
  return new Date(time).toLocaleDateString([], {
    month: "long",
    day: "numeric",
    ...(!sameYear && { year: "numeric" }),
  });
}

function compareWithCurrent(entry: TimelineEntry) {
  openTimelineDiff({ from: entry.id, to: "current" }, `${sideTitle(entry)} ↔ Current`);
}

// An edit can come between the row showing this and the click.
function undoRestore() {
  if (store.undoableRestore()) undo();
}

function compareWithPrevious(entry: TimelineEntry, previous: TimelineEntry) {
  openTimelineDiff(
    { from: previous.id, to: entry.id },
    `${sideTitle(previous)} ↔ ${sideTitle(entry)}`,
  );
}

type PreviewPayload = { entry: TimelineEntry; previous?: TimelineEntry; newest: boolean };

// One tooltip for every row, so moving between rows slides it instead of reopening it
const previewTooltip = createTooltipController<PreviewPayload>();

const rowId = (id: number) => `timeline-entry-${id}`;

export function Timeline() {
  const timeline = useStudio((s) => s.timeline);
  const now = useNow();
  const [selected, setSelected] = useState<number | null>(null);

  if (!timeline.length) {
    return <p className="px-3 py-2 text-[11px] text-muted-fg">Changes you make show up here.</p>;
  }

  const newestFirst = [...timeline].reverse();
  const groups: { title: string; entries: TimelineEntry[] }[] = [];
  for (const entry of newestFirst) {
    const title = dayTitle(entry.time, now);
    const group = groups[groups.length - 1];
    if (group?.title === title) group.entries.push(entry);
    else groups.push({ title, entries: [entry] });
  }
  const undoable = store.undoableRestore();

  const show = (id: number) => {
    setSelected(id);
    const row = document.getElementById(rowId(id));
    row?.scrollIntoView({ block: "nearest" });
    row?.querySelector<HTMLElement>("[data-sidebar=menu-button]")?.focus();
  };

  return (
    <div className="pb-2">
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h4 className="px-3 pt-1.5 pb-0.5 text-[11px] font-medium text-muted-fg">
            {group.title}
          </h4>
          <SidebarMenu className="px-1">
            {group.entries.map((entry) => {
              const index = newestFirst.indexOf(entry);
              return (
                <EntryItem
                  key={entry.id}
                  entry={entry}
                  previous={newestFirst[index + 1]}
                  newest={index === 0}
                  undoable={undoable === entry}
                  source={
                    entry.restoredFrom && timeline.some((e) => e.id === entry.restoredFrom!.id)
                      ? entry.restoredFrom.id
                      : undefined
                  }
                  selected={selected === entry.id}
                  now={now}
                  onSelect={() => setSelected(entry.id)}
                  onShow={show}
                />
              );
            })}
          </SidebarMenu>
        </section>
      ))}
      <Tooltip controller={previewTooltip} delay={500} closeDelay={100}>
        <TooltipContent<PreviewPayload> side="right" size="lg" className="w-80">
          {({ payload }) => payload && <EntryPreview {...payload} />}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

function EntryItem({
  entry,
  previous,
  newest,
  undoable,
  source,
  selected,
  now,
  onSelect,
  onShow,
}: {
  entry: TimelineEntry;
  previous?: TimelineEntry;
  newest: boolean;
  undoable: boolean;
  source?: number;
  selected: boolean;
  now: number;
  onSelect: () => void;
  onShow: (id: number) => void;
}) {
  const restore = () => store.restore(entry.id);
  const open = () => {
    onSelect();
    if (!newest) compareWithCurrent(entry);
    else if (previous) compareWithPrevious(entry, previous);
  };
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<SidebarMenuItem id={rowId(entry.id)} />}>
        <TooltipTrigger
          controller={previewTooltip}
          payload={{ entry, previous, newest }}
          render={
            <SidebarMenuButton
              size="sm"
              isActive={selected}
              className={cn("gap-2 text-xs", !newest && "group-hover/menu-item:pr-14")}
              aria-label={`${entry.label}, ${fullTime(entry.time)}`}
              onClick={open}
            />
          }
        >
          {entry.restoredFrom ? (
            <RiHistoryLine aria-hidden className="size-3.5! text-info" />
          ) : (
            <span
              aria-hidden
              className={cn(
                "mx-[3px] size-2 shrink-0 rounded-full",
                newest ? "bg-primary" : "border border-muted-fg/60",
              )}
            />
          )}
          <span className="truncate">{entry.label}</span>
          <span
            className={cn(
              "ml-auto shrink-0 pl-2 text-[11px] text-muted-fg",
              !newest && "group-focus-within/menu-item:invisible group-hover/menu-item:invisible",
            )}
          >
            {ago(entry.time, now)}
          </span>
        </TooltipTrigger>
        {undoable ? (
          <Hint label="Undo restore">
            <SidebarMenuAction aria-label="Undo restore" onClick={undoRestore}>
              <RiArrowGoBackLine />
            </SidebarMenuAction>
          </Hint>
        ) : (
          !newest && (
            <>
              <Hint label="Compare with Current">
                <SidebarMenuAction
                  showOnHover
                  aria-label={`Compare “${entry.label}” with current`}
                  className="right-6"
                  onClick={() => {
                    onSelect();
                    compareWithCurrent(entry);
                  }}
                >
                  <RiArrowLeftRightLine />
                </SidebarMenuAction>
              </Hint>
              <Hint label="Restore">
                <SidebarMenuAction
                  showOnHover
                  aria-label={`Restore “${entry.label}”`}
                  onClick={restore}
                >
                  <RiHistoryLine />
                </SidebarMenuAction>
              </Hint>
            </>
          )
        )}
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem
          disabledWhy={newest ? "This is the current version." : undefined}
          onClick={restore}
        >
          Restore
        </ContextMenuItem>
        {undoable && <ContextMenuItem onClick={undoRestore}>Undo Restore</ContextMenuItem>}
        <ContextMenuSeparator />
        <ContextMenuItem
          disabledWhy={newest ? "This is the current version." : undefined}
          onClick={() => {
            onSelect();
            compareWithCurrent(entry);
          }}
        >
          Compare with Current
        </ContextMenuItem>
        <ContextMenuItem
          disabledWhy={!previous ? "This is the first version" : undefined}
          onClick={() => {
            onSelect();
            if (previous) compareWithPrevious(entry, previous);
          }}
        >
          Compare with Previous
        </ContextMenuItem>
        {source !== undefined && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem onClick={() => onShow(source)}>Show Restored Version</ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}

const PREVIEW_LINES = 8;

function EntryPreview({ entry, previous, newest }: PreviewPayload) {
  const current = useStudio((s) => s.project);
  const files = useMemo(
    () =>
      newest ? projectDiff(previous?.project, entry.project) : projectDiff(entry.project, current),
    [newest, previous, entry, current],
  );
  const lines = files
    .flatMap((f) => f.lines.filter((l) => l.kind !== "same"))
    .slice(0, PREVIEW_LINES);
  return (
    <div className="grid gap-2">
      <div>
        <p className="font-medium">{entry.label}</p>
        <p className="text-muted-fg">{fullTime(entry.time)}</p>
        {entry.restoredFrom && (
          <p className="text-muted-fg">
            Brought back “{entry.restoredFrom.label}” from {clockTime(entry.restoredFrom.time)}.
          </p>
        )}
      </div>
      <div>
        <p className="pb-1 text-muted-fg">
          {newest
            ? previous
              ? "Changes in this version (current)"
              : "Current version"
            : files.length
              ? "Differences from the current version"
              : "Same as the current version"}
        </p>
        {files.length > 0 && (
          <ul className="grid gap-0.5">
            {files.slice(0, 6).map((f) => (
              <li key={`${f.id}:${f.kind}`} className="flex gap-2">
                <span className="truncate">{f.path}</span>
                <span className="ml-auto shrink-0 font-mono text-[11px]">
                  {f.added > 0 && <span className="text-success">+{f.added} </span>}
                  {f.removed > 0 && <span className="text-destructive">−{f.removed}</span>}
                </span>
              </li>
            ))}
            {files.length > 6 && <li className="text-muted-fg">{files.length - 6} more</li>}
          </ul>
        )}
      </div>
      {lines.length > 0 && (
        <pre className="overflow-hidden rounded-md bg-muted/50 py-1 font-mono text-[11px] leading-4">
          {lines.map((line, i) => (
            <div
              key={i}
              className={cn(
                "truncate px-2",
                line.kind === "added" ? "bg-success/15" : "bg-destructive/15",
              )}
            >
              {line.kind === "added" ? "+ " : "- "}
              {line.text}
            </div>
          ))}
        </pre>
      )}
      <p className="text-[11px] text-muted-fg">
        {newest ? "Click to compare with the previous version" : "Click to compare with current"}
      </p>
    </div>
  );
}
