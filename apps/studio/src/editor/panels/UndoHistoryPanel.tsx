import { useEffect, useRef, useSyncExternalStore } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { stepTo } from "../../blocks/undoBridge.ts";
import type { HistoryEntry } from "../../project/history.ts";
import { findScript, type Project } from "../../project/model.ts";
import { store, useStudio } from "../../project/store.ts";

const BLOCK_EDITS = {
  added: "Added a block in",
  deleted: "Deleted a block in",
  moved: "Moved a block in",
  edited: "Edited",
};

function labelOf(project: Project, entry: HistoryEntry) {
  if (entry.kind === "project") return entry.label;
  const name = findScript(project, entry.scriptId)?.script.name;
  return `${BLOCK_EDITS[entry.did ?? "edited"]} ${name ? `${name}.ts` : "a deleted script"}`;
}

/** Every step Undo and Redo go through, oldest first; clicking one goes to it. */
export function UndoHistoryPanel() {
  const { history } = store;
  const { done, undone } = useSyncExternalStore(history.subscribe, history.steps);
  const project = useStudio((s) => s.project);
  const at = done.length;
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // It returns a promise in newer browsers, which an effect can't.
    current.current?.scrollIntoView({ block: "nearest" });
  }, [at, undone.length]);
  if (!done.length && !undone.length)
    return (
      <Empty className="size-full">
        <EmptyDescription>Nothing to undo</EmptyDescription>
      </Empty>
    );
  const rows = [
    { label: "Start of History", entry: undefined },
    ...[...done, ...undone].map(([entry]) => ({ label: labelOf(project, entry!), entry })),
  ];
  return (
    <ol className="size-full overflow-auto py-1 text-xs" aria-label="Undo History">
      {rows.map(({ label, entry }, i) => (
        <li key={i}>
          <button
            ref={i === at ? current : undefined}
            type="button"
            aria-current={i === at ? "step" : undefined}
            className={cn(
              "block w-full truncate px-3 py-1 text-left outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-inset",
              i === at && "bg-accent font-medium",
              i > at && "text-muted-fg/60",
            )}
            onClick={() => stepTo(entry)}
          >
            {label}
          </button>
        </li>
      ))}
    </ol>
  );
}
