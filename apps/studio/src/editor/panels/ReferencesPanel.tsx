import { shownText } from "../../project/codeLayout.ts";
import { plural } from "@sprocket/lang";
import { useMemo } from "react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { Button } from "@sprocket/ui/chrome/button";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { findScript, locateNode } from "../../project/model.ts";
import { findReferences, symbolName } from "../../project/references.ts";
import { useStudio } from "../../project/store.ts";
import { copyText } from "../../ui/copy.ts";
import { jumpToMatch } from "../sidebar/search.ts";
import {
  listedSymbol,
  referenceLines,
  renameSymbol,
  symbolWords,
  type ReferenceLine,
} from "../shell/references.ts";
import { revealInspector } from "../shell/dock/dock.ts";

/** Every use of a variable, function, or node, by script. */
export function ReferencesPanel() {
  const target = listedSymbol.useValue();
  const project = useStudio((s) => s.project);
  const analyses = useStudio((s) => s.analyses);
  const references = useMemo(
    () => (target ? findReferences(project, target) : []),
    [project, target],
  );
  const name = target ? symbolName(project, target) : undefined;
  if (!target || name === undefined)
    return (
      <Empty className="size-full">
        <EmptyDescription>No references</EmptyDescription>
      </Empty>
    );
  const groups = [...new Set(references.map((r) => r.scriptId))].flatMap((id) => {
    const ref = findScript(project, id);
    const lines = referenceLines(
      references.filter((r) => r.scriptId === id),
      analyses[id],
      name,
      shownText(project, id, analyses[id]),
    );
    return ref && lines.length ? [{ ref, lines }] : [];
  });
  const node = target.kind === "node" ? locateNode(project, target.id) : undefined;
  const count = groups.reduce((n, g) => n + g.lines.length, 0);
  return (
    <div className="flex size-full flex-col text-xs">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b px-3 text-muted-fg">
        <span className="min-w-0 truncate">
          <span className="font-mono text-fg">{name}</span> ({symbolWords[target.kind]}) ·{" "}
          {plural(count, "line")} in {plural(groups.length, "script")}
        </span>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto shrink-0"
          onClick={() => renameSymbol(target)}
        >
          Rename…
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto py-1">
        {node && (
          <button
            type="button"
            className="flex w-full items-center gap-2 px-3 py-0.5 text-left hover:bg-accent/60"
            onClick={() => revealInspector(node.node.id)}
          >
            <span className="truncate">{node.node.name}</span>
            <span className="truncate text-muted-fg">{node.scene.name}</span>
          </button>
        )}
        {count === 0 && !node && <p className="px-3 py-1 text-muted-fg">No references</p>}
        {groups.map(({ ref, lines }) => (
          <section key={ref.script.id} aria-label={`${ref.script.name}.ts`}>
            <h3 className="flex gap-2 px-3 pt-1 pb-0.5 font-medium">
              {ref.script.name}.ts
              {ref.node.name !== ref.script.name && (
                <span className="font-normal text-muted-fg">{ref.node.name}</span>
              )}
            </h3>
            <ul>
              {lines.map((line) => (
                <Row key={line.line} line={line} open={() => jumpToMatch(ref, matchOf(line))} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

const matchOf = ({ id, line, text, spans }: ReferenceLine) => ({
  id,
  line,
  text,
  start: spans[0]?.start ?? 0,
  end: spans[0]?.end ?? 0,
});

function Row({ line, open }: { line: ReferenceLine; open: () => void }) {
  return (
    <li className="hover:bg-accent/60">
      <ContextMenu>
        <ContextMenuTrigger
          render={
            <button
              type="button"
              onClick={open}
              className="flex w-full min-w-0 gap-2 px-3 py-0.5 text-left font-mono"
            />
          }
        >
          <span className="w-8 shrink-0 text-right text-muted-fg tabular-nums">{line.line}</span>
          <LineText line={line} />
          {line.declares && (
            <span className="ml-auto shrink-0 font-sans text-muted-fg">Definition</span>
          )}
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onClick={open}>Show in Script</ContextMenuItem>
          <ContextMenuItem onClick={() => copyText(line.text.trim())}>Copy Line</ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    </li>
  );
}

function LineText({ line: { text, spans } }: { line: ReferenceLine }) {
  let at = text.length - text.trimStart().length;
  const parts: React.ReactNode[] = [];
  for (const { start, end } of spans) {
    parts.push(
      text.slice(at, start),
      <mark key={start} className="rounded-xs bg-primary/30 text-fg">
        {text.slice(start, end)}
      </mark>,
    );
    at = end;
  }
  return (
    <span className="min-w-0 truncate">
      {parts}
      {text.slice(at)}
    </span>
  );
}
