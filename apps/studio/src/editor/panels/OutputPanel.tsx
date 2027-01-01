import {
  RiArrowDownLine,
  RiCloseCircleLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiFileCodeLine,
  RiFileCopy2Line,
  RiFileCopyLine,
  RiFilter3Line,
} from "@remixicon/react";
import { useVirtual } from "@sprocket/ui/hooks/use-virtual";
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { InputGroup, InputGroupAddon } from "@sprocket/ui/chrome/input-group";
import { Toolbar, ToolbarButton, ToolbarInput } from "@sprocket/ui/chrome/toolbar";
import type { Project } from "../../project/model.ts";
import { store, useStudio, type OutputLine } from "../../project/store.ts";
import { copyText } from "../../ui/copy.ts";
import { CommandMenuItem } from "../../ui/CommandMenuItem.tsx";
import { Hint, PointerHint } from "../../ui/Hint.tsx";
import { QuestionDialog } from "../scene/QuestionDialog.tsx";
import { reveal, scriptFile } from "./scriptRefs.ts";

type Level = "all" | "errors" | "logs";

export function OutputPanel() {
  const output = useStudio((s) => s.output);
  const project = useStudio((s) => s.project);
  // A file has no screen, so its questions show with what it prints.
  const asksHere = useStudio((s) => s.running && !s.playingScene);
  const [level, setLevel] = useState<Level>("all");
  const [filter, setFilter] = useState("");

  const needle = filter.trim().toLowerCase();
  const shown = output.filter(
    (line) =>
      (level === "all" || (level === "errors" ? line.kind === "error" : line.kind !== "error")) &&
      (!needle || `${line.source} ${line.text}`.toLowerCase().includes(needle)),
  );

  return (
    <div className="flex size-full flex-col [contain:layout]">
      {asksHere && <QuestionDialog />}
      <Toolbar aria-label="Console tools" className="h-9 shrink-0 gap-2 border-b px-2">
        <InputGroup className="ml-auto h-7 w-52">
          <InputGroupAddon>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <ToolbarButton
                    size="icon-xs"
                    variant="ghost"
                    tooltip="Filter by level"
                    aria-label="Filter by level"
                  />
                }
              >
                <RiFilter3Line />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuRadioGroup value={level} onValueChange={(v) => setLevel(v as Level)}>
                  <DropdownMenuRadioItem value="all">All</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="logs">Logs</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="errors">Errors</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            {level !== "all" && (
              <Badge variant="secondary" className="h-5 gap-0.5 pr-0.5 pl-1.5">
                {level === "errors" ? "Errors" : "Logs"}
                <ToolbarButton
                  size="icon-2xs"
                  variant="ghost"
                  aria-label="Clear level filter"
                  onClick={() => setLevel("all")}
                >
                  <RiCloseLine className="size-3" />
                </ToolbarButton>
              </Badge>
            )}
          </InputGroupAddon>
          <ToolbarInput
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter"
            aria-label="Filter console"
            className="text-xs"
          />
        </InputGroup>
        <ToolbarButton
          size="icon"
          variant="ghost"
          tooltip="Clear console"
          onClick={() => store.clearOutput()}
        >
          <RiDeleteBinLine />
        </ToolbarButton>
      </Toolbar>
      {output.length === 0 ? (
        <p className="min-h-0 flex-1 overflow-auto px-3 py-2 text-xs text-muted-fg">
          Click Run (or press F5) to start every “when Run clicked” script. Anything you print, and
          any error, shows up here.
        </p>
      ) : shown.length === 0 ? (
        <p className="px-3 py-2 text-xs text-muted-fg">No matches</p>
      ) : (
        <ConsoleLines lines={shown} project={project} />
      )}
    </div>
  );
}

const LINE_HEIGHT = 21;
const lineHeight = () => LINE_HEIGHT;
const lineKey = (line: OutputLine) => String(line.id);

function ConsoleLines({ lines, project }: { lines: OutputLine[]; project: Project }) {
  // The virtualizer changes itself, so the compiler must not memoize around it.
  "use no memo";
  const scroller = useRef<HTMLDivElement>(null);
  const { virtual, items, size } = useVirtual({
    rows: lines,
    estimate: lineHeight,
    key: lineKey,
    overscan: 12,
  });
  const last = lines.at(-1);
  // Scrolling up to read keeps the place; scrolling back to the end follows new lines again.
  const following = useRef(true);
  const top = useRef<{ id: OutputLine["id"]; by: number; at: number } | null>(null);
  const [behind, setBehind] = useState(false);
  const [menuFor, setMenuFor] = useState<OutputLine | null>(null);
  const toEnd = () => {
    following.current = true;
    setBehind(false);
    virtual.scrollToIndex(lines.length - 1, { align: "end" });
  };
  useLayoutEffect(() => virtual.connect(scroller.current!), [virtual]);
  // Lines grow when they're measured, so the end is asked for again while it's followed.
  useLayoutEffect(() => {
    if (following.current) virtual.scrollToIndex(lines.length - 1, { align: "end" });
  }, [virtual, lines.length, size]);
  useLayoutEffect(() => {
    if (!last || following.current) return;
    setBehind(true);
    // The oldest lines are dropped as new ones come, which would move what's being read.
    const at = lines.findIndex((line) => line.id === top.current?.id);
    if (at < 0) return;
    virtual.scrollToIndex(at, { align: "start" });
    scroller.current!.scrollTop += top.current!.by;
    // Only for new lines: the virtualizer keeps its own place while it measures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [virtual, last, lines.length]);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {behind && (
        <Button
          size="sm"
          variant="secondary"
          className="absolute bottom-2 left-1/2 z-10 -translate-x-1/2 shadow-md"
          onClick={toEnd}
        >
          <RiArrowDownLine /> New output
        </Button>
      )}
      <ContextMenu
        onTarget={(target) => {
          const index = target.closest<HTMLElement>("[data-index]")?.dataset.index;
          setMenuFor(index === undefined ? null : (lines[Number(index)] ?? null));
        }}
      >
        <ContextMenuTrigger
          render={
            <div
              ref={scroller}
              role="log"
              aria-live="off"
              aria-label="Console"
              tabIndex={0}
              className="min-h-0 flex-1 overflow-auto py-1 font-mono text-xs outline-none select-text focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
              onScroll={(e) => {
                const el = e.currentTarget;
                const up = el.scrollTop < (top.current?.at ?? 0);
                const first = virtual.items().find((item) => item.start + item.size > el.scrollTop);
                top.current = first
                  ? { id: lines[first.index]!.id, by: el.scrollTop - first.start, at: el.scrollTop }
                  : null;
                if (el.scrollHeight - el.scrollTop - el.clientHeight < LINE_HEIGHT) {
                  following.current = true;
                  setBehind(false);
                } else if (up) following.current = false;
              }}
            >
              <div className="relative w-full" style={{ height: size }}>
                {items.map(({ index, key, start }) => {
                  const line = lines[index]!;
                  return (
                    <div
                      key={key}
                      ref={(el) => virtual.measure(index, el!)}
                      data-index={index}
                      className="absolute inset-x-0 top-0"
                      style={{ transform: `translateY(${start}px)` }}
                    >
                      <ConsoleLine
                        line={line}
                        file={line.at && scriptFile(project, line.at.scriptId)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          }
        />
        <LineMenu
          line={menuFor}
          file={menuFor?.at && scriptFile(project, menuFor.at.scriptId)}
          all={() => lines.map((l) => l.text).join("\n")}
        />
      </ContextMenu>
    </div>
  );
}

export function CodeSpans({ text }: { text: string }) {
  return text.split(/(`[^`]+`)/).map((part, i) =>
    part.length > 2 && part.startsWith("`") && part.endsWith("`") ? (
      <code key={i} className="rounded bg-muted px-1 font-mono text-fg">
        {part.slice(1, -1)}
      </code>
    ) : (
      part
    ),
  );
}

function ConsoleLine({ line, file }: { line: OutputLine; file?: string }) {
  const error = line.kind === "error";
  return (
    <div
      className={cn(
        "flex items-start gap-2 border-b border-transparent px-3 leading-5",
        error && "border-destructive/15 bg-destructive/5 text-destructive",
        line.kind === "info" && "text-muted-fg italic",
      )}
    >
      {error ? (
        <RiCloseCircleLine className="mt-0.75 size-3.5 shrink-0" />
      ) : (
        <span className="size-3.5 shrink-0" />
      )}
      <span className="flex w-20 shrink-0 text-muted-fg">
        <PointerHint whenCut label={line.source}>
          <span className="truncate">{line.source}</span>
        </PointerHint>
      </span>
      <span className="min-w-0 flex-1 whitespace-pre-wrap">
        {line.kind === "log" ? line.text : <CodeSpans text={line.text} />}
      </span>
      {line.count > 1 && (
        <Badge variant="secondary" className="mt-0.5 h-4 px-1 tabular-nums">
          {line.count}
        </Badge>
      )}
      {line.at && file && (
        <Hint label={line.at.blockId ? `Show the block in ${file}` : `Open ${file}`}>
          <button
            type="button"
            onClick={() => reveal(line.at!.scriptId, line.at!.blockId)}
            className="shrink-0 text-muted-fg underline-offset-2 not-italic hover:text-fg hover:underline"
          >
            {file}
          </button>
        </Hint>
      )}
    </div>
  );
}

function LineMenu({
  line,
  file,
  all,
}: {
  line: OutputLine | null;
  file?: string;
  all: () => string;
}) {
  return (
    <ContextMenuContent>
      {line && (
        <ContextMenuItem onClick={() => copyText(line.text)}>
          <RiFileCopyLine /> Copy
        </ContextMenuItem>
      )}
      <ContextMenuItem onClick={() => copyText(all())}>
        <RiFileCopy2Line /> Copy All
      </ContextMenuItem>
      {line?.at && file && (
        <ContextMenuItem onClick={() => reveal(line.at!.scriptId, line.at!.blockId)}>
          <RiFileCodeLine /> {line.at.blockId ? "Show in Script" : `Open ${file}`}
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      <CommandMenuItem id="console.clear" />
    </ContextMenuContent>
  );
}
