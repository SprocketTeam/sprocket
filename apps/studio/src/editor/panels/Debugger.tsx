import {
  RiAddLine,
  RiCloseLine,
  RiMessage2Line,
  RiPencilLine,
  RiPauseLine,
  RiPlayLine,
  RiArrowDownLine,
  RiArrowGoForwardLine,
  RiArrowUpLine,
  RiStopFill,
} from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useMemo, useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { eventLabel } from "../../blocks/eventLabel.ts";
import {
  clearBreakpoints,
  editCondition,
  editLog,
  parseCondition,
  setCondition,
  setLog,
  setWatched,
  stopEditingCondition,
  toggleBreakpoint,
  useBreakpoints,
  useConditions,
  useEditingCondition,
  useLogs,
  useWatched,
} from "../../project/breakpoints.ts";
import { runsLive } from "../../project/appProject.ts";
import { findScript } from "../../project/model.ts";
import { Toolbar, ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { useStudio } from "../../project/store.ts";
import { shownText } from "../../project/codeLayout.ts";
import { lineOf } from "./debugger.ts";
import {
  evaluateHere,
  pauseAll,
  setVariable,
  resume,
  stepInto,
  stepOut,
  stepOver,
  revealPaused,
  usePaused,
  type Paused,
} from "../scene/debugger.ts";
import { stop } from "../scene/runner.ts";
import { shortcut } from "../shell/commands.ts";
import { openScript } from "../shell/dock/dock.ts";
import { Hint } from "../../ui/Hint.tsx";
import { Heading, ValueRow, Values } from "./debuggerValues.tsx";
import { useRunningScripts, useRunningValues } from "./runningValues.ts";
import { SavedData } from "./SavedData.tsx";

function reveal(scriptId: string, blockId: string) {
  openScript(scriptId);
  requestAnimationFrame(() => revealPaused(scriptId, blockId));
}

const NOT_PAUSED = "Only while it's paused at a breakpoint";
const NOT_RUNNING = "Nothing is running";

export function Debugger() {
  const running = useStudio((s) => s.running);
  const paused = usePaused();
  const project = useStudio((s) => s.project);
  const fileOf = (scriptId: string) => `${findScript(project, scriptId)?.script.name ?? "?"}.ts`;
  return (
    <div className="@container flex size-full flex-col">
      <Toolbar aria-label="Debugger tools" className="h-8 shrink-0 border-b px-2">
        <ToolButton
          label={`Continue (${shortcut("F8")})`}
          disabledWhy={paused ? undefined : NOT_PAUSED}
          onClick={resume}
          icon={<RiPlayLine />}
        />
        <ToolButton
          label={`Step Over (${shortcut("F10")})`}
          disabledWhy={paused ? undefined : NOT_PAUSED}
          onClick={stepOver}
          icon={<RiArrowGoForwardLine />}
        />
        <ToolButton
          label={`Step Into (${shortcut("F11")})`}
          disabledWhy={paused ? undefined : NOT_PAUSED}
          onClick={stepInto}
          icon={<RiArrowDownLine />}
        />
        <ToolButton
          label={`Step Out (${shortcut("Shift+F11")})`}
          disabledWhy={paused ? undefined : NOT_PAUSED}
          onClick={stepOut}
          icon={<RiArrowUpLine />}
        />
        <ToolButton
          label="Pause"
          disabledWhy={!running ? NOT_RUNNING : paused ? "Already paused" : undefined}
          onClick={pauseAll}
          icon={<RiPauseLine />}
        />
        <ToolButton
          label="Stop"
          disabledWhy={running ? undefined : NOT_RUNNING}
          onClick={() => stop()}
          icon={<RiStopFill />}
        />
        <span className="ml-2 truncate text-sm text-muted-fg">
          {paused ? (
            <>
              Paused in <span className="font-mono">{fileOf(paused.scriptId)}</span> on{" "}
              {paused.node}
            </>
          ) : running ? (
            "Running. Your app will pause at a breakpoint, or when you press Pause."
          ) : (
            "Not running. Add a breakpoint (right-click a block), then Run."
          )}
        </span>
      </Toolbar>
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-auto text-xs @lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0 @lg:border-r">
          {paused ? (
            <Stack paused={paused} />
          ) : (
            <>
              {/* A game's are in the Inspector; an app's Inspector keeps to what's saved (ADR 0027). */}
              {running && runsLive(project) && <RunningVariables fileOf={fileOf} />}
              <Watch paused={null} frame={0} />
              <Breakpoints fileOf={fileOf} />
            </>
          )}
        </div>
        <div className="min-w-0 max-@lg:border-t">
          {paused && <Breakpoints fileOf={fileOf} />}
          <SavedData />
        </div>
      </div>
    </div>
  );
}

function ToolButton(props: {
  label: string;
  disabledWhy: string | undefined;
  onClick: () => void;
  icon: React.ReactNode;
}) {
  return (
    <Hint label={!props.disabledWhy && props.label}>
      <ToolbarButton
        size="icon-xs"
        variant="ghost"
        aria-label={props.label}
        disabledWhy={props.disabledWhy}
        onClick={props.onClick}
      >
        {props.icon}
      </ToolbarButton>
    </Hint>
  );
}

function Stack({ paused }: { paused: Paused }) {
  const project = useStudio((s) => s.project);
  const program = findScript(project, paused.scriptId)?.script.program;
  const task = paused.snapshot.tasks.find((t) => t.paused) ?? paused.snapshot.tasks[0];
  // Innermost call first, as in every debugger.
  const frames = task ? [...task.frames].reverse() : [];
  const [chosen, setChosen] = useState(0);
  const frame = frames[Math.min(chosen, frames.length - 1)];
  const handler = program?.scripts.find((s) => s.id === task?.scriptId);
  const frameName = (name: string) =>
    name === "script" && handler ? eventLabel(handler.event, project.type === "app") : name;
  const others = paused.snapshot.tasks.length - 1;
  return (
    <div className="min-w-0">
      <Heading>Call Stack</Heading>
      <ul aria-label="Call stack">
        {frames.map((f, i) => (
          <li key={i}>
            <button
              type="button"
              onClick={() => setChosen(i)}
              className={cn(
                "flex h-6 w-full items-center px-3 text-left font-mono hover:bg-accent/60",
                f === frame && "bg-accent text-accent-fg",
              )}
            >
              {frameName(f.name)}
            </button>
          </li>
        ))}
      </ul>
      {others > 0 && (
        <p className="px-3 pt-1 text-muted-fg">
          {others === 1 ? "1 other handler is" : `${others} other handlers are`} waiting.
        </p>
      )}
      <Heading>Variables</Heading>
      <Values
        values={frame?.locals ?? {}}
        empty="No variables here"
        onEdit={(name, value) => setVariable(name, value, Math.min(chosen, frames.length - 1))}
      />
      <Heading>Script Variables</Heading>
      <Values
        values={paused.snapshot.globals}
        empty="No script variables"
        onEdit={(name, value) => setVariable(name, value)}
      />
      <Watch paused={paused} frame={Math.max(0, Math.min(chosen, frames.length - 1))} />
    </div>
  );
}

function RunningVariables({ fileOf }: { fileOf: (scriptId: string) => string }) {
  const { scripts, write } = useRunningScripts(true);
  return (
    <div className="min-w-0">
      <Heading>Script Variables</Heading>
      {!scripts.length && <p className="px-3 text-muted-fg">No script variables</p>}
      {scripts.map(({ key, scriptId, node, globals }) => (
        <section key={key} aria-label={`${fileOf(scriptId)} on ${node}`} className="pb-1">
          <p className="truncate px-3 text-muted-fg">
            <span className="font-mono">{fileOf(scriptId)}</span> on {node}
          </p>
          <Values
            values={globals}
            empty="No script variables"
            onEdit={(name, value) => write(key, name, value)}
          />
        </section>
      ))}
    </div>
  );
}

function Watch({ paused, frame }: { paused: Paused | null; frame: number }) {
  const watched = useWatched();
  const [adding, setAdding] = useState(false);
  // Calling a function can change the game, so this runs once per pause, not per render.
  const here = useMemo(
    () => (paused ? watched.map(({ text }) => evaluateHere(text, frame)) : []),
    [paused, watched, frame],
  );
  const live = useRunningValues(watched, !paused);
  const results = paused ? here : live;
  const running = useStudio((s) => s.running);
  const waiting = running ? "When paused" : "Not running";
  const add = (text: string) => {
    if (text.trim()) setWatched([...watched, { text: text.trim() }]);
  };
  return (
    <div className="min-w-0">
      <Heading
        action={
          <Hint label="Add expression">
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Add expression"
              onClick={() => setAdding(true)}
            >
              <RiAddLine />
            </Button>
          </Hint>
        }
      >
        Watch
      </Heading>
      {!watched.length && !adding && <p className="px-3 text-muted-fg">No expressions</p>}
      <ul role="tree" aria-label="Watch" className="font-mono">
        {watched.map((one, i) => {
          const { text, scriptId } = one;
          const result = results[i];
          const key = `${scriptId ?? ""}:${text}`;
          const remove = () => setWatched(watched.filter((other) => other !== one));
          return result?.ok ? (
            <ValueRow key={key} name={text} value={result.value} depth={0} onDelete={remove} />
          ) : (
            <li
              key={key}
              role="treeitem"
              className="group flex min-h-5 items-center gap-1 pr-1 pl-7 hover:bg-accent/60"
            >
              <span className="min-w-0 truncate text-(--syntax-variable)">{text}</span>
              <span
                className={cn(
                  "flex-1",
                  result ? "min-w-12 truncate text-destructive" : "shrink-0 text-muted-fg",
                )}
              >
                {result?.message ?? waiting}
              </span>
              <Hint label={`Delete ${text}`}>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={`Delete ${text}`}
                  className="size-5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  onClick={remove}
                >
                  <RiCloseLine />
                </Button>
              </Hint>
            </li>
          );
        })}
      </ul>
      {adding && (
        <div className="px-3 py-1">
          <Input
            autoFocus
            placeholder="Expression, like score * 2"
            aria-label="Expression to watch"
            className="font-mono"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                add(e.currentTarget.value);
                e.currentTarget.value = "";
              }
              if (e.key === "Escape") setAdding(false);
              e.stopPropagation();
            }}
            onBlur={(e) => {
              add(e.currentTarget.value);
              setAdding(false);
            }}
          />
        </div>
      )}
    </div>
  );
}

function Breakpoints({ fileOf }: { fileOf: (scriptId: string) => string }) {
  const breakpoints = useBreakpoints();
  const conditions = useConditions();
  const logs = useLogs();
  const editing = useEditingCondition();
  const analyses = useStudio((s) => s.analyses);
  const project = useStudio((s) => s.project);
  const rows = Object.entries(breakpoints)
    .filter(([scriptId]) => findScript(project, scriptId))
    .flatMap(([scriptId, blocks]) =>
      blocks.map((blockId) => ({
        scriptId,
        blockId,
        at: lineOf(analyses[scriptId], blockId, shownText(project, scriptId, analyses[scriptId])),
        condition: conditions[scriptId]?.[blockId] ?? "",
        log: logs[scriptId]?.[blockId] ?? "",
      })),
    );
  const isEditing = (scriptId: string, blockId: string) =>
    editing?.scriptId === scriptId && editing.blockId === blockId;
  return (
    <div className="min-w-0 pb-2">
      <Heading
        action={
          rows.length > 0 && (
            <Button size="xs" variant="ghost" onClick={clearBreakpoints}>
              Remove All
            </Button>
          )
        }
      >
        Breakpoints
      </Heading>
      {rows.length === 0 && !editing && (
        <p className="px-3 text-muted-fg">
          None. Right-click a block and choose Debug: Add Breakpoint, and Run stops there.
        </p>
      )}
      <ul aria-label="Breakpoints">
        {rows.map(({ scriptId, blockId, at, condition, log }) => (
          <li key={`${scriptId}:${blockId}`}>
            <div className="group flex h-6 items-center pr-1 hover:bg-accent/60">
              <button
                type="button"
                onClick={() => reveal(scriptId, blockId)}
                className="flex min-w-0 flex-1 items-center gap-2 px-3 text-left"
              >
                <span
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    log ? "bg-ring" : condition ? "border-2 border-destructive" : "bg-destructive",
                  )}
                  aria-hidden
                />
                <span className="shrink-0 font-mono text-muted-fg">
                  {fileOf(scriptId)}
                  {at && `:${at.line}`}
                </span>
                <span className="truncate font-mono">
                  {at?.text ?? "A block not in the program"}
                </span>
                {condition && (
                  <span className="shrink-0 font-mono text-muted-fg">when {condition}</span>
                )}
                {log && <span className="shrink-0 font-mono text-muted-fg">print {log}</span>}
              </button>
              <Hint label={condition ? "Edit condition" : "Add condition"}>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={condition ? "Edit condition" : "Add condition"}
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  onClick={() => editCondition(scriptId, blockId)}
                >
                  <RiPencilLine />
                </Button>
              </Hint>
              <Hint label={log ? "Edit logpoint" : "Print instead of pausing"}>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={log ? "Edit logpoint" : "Print instead of pausing"}
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  onClick={() => editLog(scriptId, blockId)}
                >
                  <RiMessage2Line />
                </Button>
              </Hint>
              <Hint label="Remove breakpoint">
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Remove breakpoint"
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  onClick={() => toggleBreakpoint(scriptId, blockId)}
                >
                  <RiCloseLine />
                </Button>
              </Hint>
            </div>
            {isEditing(scriptId, blockId) && (
              <ExpressionInput
                key={editing!.what}
                scriptId={scriptId}
                blockId={blockId}
                what={editing!.what}
                initial={editing!.what === "log" ? log : condition}
              />
            )}
          </li>
        ))}
        {editing && !rows.some((r) => isEditing(r.scriptId, r.blockId)) && (
          <li>
            <ExpressionInput
              key={editing.what}
              scriptId={editing.scriptId}
              blockId={editing.blockId}
              what={editing.what}
              initial=""
            />
          </li>
        )}
      </ul>
    </div>
  );
}

// Typed like VS Code's: Enter keeps it (an empty one is a plain breakpoint), Escape leaves it.
function ExpressionInput({
  scriptId,
  blockId,
  what,
  initial,
}: {
  scriptId: string;
  blockId: string;
  what: "condition" | "log";
  initial: string;
}) {
  const [text, setText] = useState(initial);
  const problem = text.trim() ? parseCondition(scriptId, text).problem : undefined;
  const keep = () => {
    if (problem) return;
    (what === "log" ? setLog : setCondition)(scriptId, blockId, text);
    stopEditingCondition();
  };
  return (
    <div className="px-3 py-1">
      <Input
        autoFocus
        value={text}
        placeholder={
          what === "log"
            ? "Print this without pausing, like score"
            : "Pause when this is true, like score > 10"
        }
        aria-label={what === "log" ? "Logpoint value" : "Breakpoint condition"}
        aria-invalid={!!problem}
        className="font-mono"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") keep();
          if (e.key === "Escape") stopEditingCondition();
          e.stopPropagation();
        }}
        onBlur={() => (problem ? stopEditingCondition() : keep())}
      />
      {problem && <p className="pt-1 text-destructive">{problem}</p>}
    </div>
  );
}
