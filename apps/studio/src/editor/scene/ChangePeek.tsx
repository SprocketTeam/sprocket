import {
  RiArrowDownLine,
  RiArrowGoBackLine,
  RiArrowUpLine,
  RiCloseLine,
  RiGitCommitLine,
} from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { Hint } from "../../ui/Hint.tsx";
import { shortcut } from "../shell/commands.ts";
import type { ChangePeek as Peek } from "./codeView.ts";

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
        <pre className="max-h-48 overflow-auto py-1 font-mono text-[12px] leading-5">
          {change.removed.map((line, i) => (
            <div key={i} className="bg-destructive/10 px-3 text-fg">
              <span className="mr-2 select-none text-destructive">-</span>
              {line || " "}
            </div>
          ))}
        </pre>
      ) : (
        <p className="px-3 py-1.5 text-muted-fg">These lines are new.</p>
      )}
    </div>
  );
}
