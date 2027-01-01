import {
  RiArrowDownLine,
  RiArrowGoBackLine,
  RiArrowUpLine,
  RiCloseLine,
  RiGitCommitLine,
} from "@remixicon/react";
import { useLayoutEffect, useRef } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Hint } from "../../ui/Hint.tsx";
import { shortcut } from "../shell/commands.ts";
import { createRemovedView, showDiff, type ChangePeek as Peek } from "./codeView.ts";

const KIND = { added: "Added", modified: "Changed", deleted: "Deleted" } as const;

/** VS Code's change peek: what the lines were at the last commit, under them in the code. */
export function ChangePeek({ peek, openChanges }: { peek: Peek; openChanges?: () => void }) {
  const { change, index, total, editable } = peek;
  const count = change.kind === "deleted" ? change.removed.length : change.to - change.from + 1;
  return (
    <div className="mx-2 overflow-hidden rounded-md border border-border bg-card font-sans text-xs shadow-sm">
      <div className="flex h-8 items-center gap-1 border-b border-border px-2">
        <span className="font-medium">
          {KIND[change.kind]} {count === 1 ? "line" : `${count} lines`}
        </span>
        <span className="text-muted-fg">
          {index + 1} of {total} since the last commit
        </span>
        <span className="ml-auto" />
        <Hint label={`Previous Change (${shortcut("Alt+Shift+F5")})`}>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Previous Change"
            onClick={() => peek.step(-1)}
          >
            <RiArrowUpLine />
          </Button>
        </Hint>
        <Hint label={`Next Change (${shortcut("Alt+F5")})`}>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Next Change"
            onClick={() => peek.step(1)}
          >
            <RiArrowDownLine />
          </Button>
        </Hint>
        {editable && (
          <Button size="sm" variant="ghost" onClick={peek.revert}>
            <RiArrowGoBackLine /> Revert
          </Button>
        )}
        {openChanges && (
          <Button size="sm" variant="ghost" onClick={openChanges}>
            <RiGitCommitLine /> Open Changes
          </Button>
        )}
        <Hint label="Close (Escape)">
          <Button size="icon-sm" variant="ghost" aria-label="Close" onClick={peek.close}>
            <RiCloseLine />
          </Button>
        </Hint>
      </div>
      {change.removed.length > 0 ? (
        <RemovedLines lines={change.removed} onClose={peek.close} />
      ) : (
        <p className="px-3 py-1.5 text-muted-fg">These lines are new.</p>
      )}
    </div>
  );
}

function RemovedLines({ lines, onClose }: { lines: string[]; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const view = createRemovedView(host.current!, "Removed lines (read-only)");
    showDiff(
      view,
      lines.map((text) => ({ kind: "removed", text })),
    );
    return () => view.destroy();
  }, [lines]);
  return (
    <div
      ref={host}
      className="[&_.cm-editor]:max-h-48"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented) return;
        e.stopPropagation();
        onClose();
      }}
    />
  );
}
