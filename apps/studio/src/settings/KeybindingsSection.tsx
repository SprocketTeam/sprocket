import {
  RiAddLine,
  RiCloseLine,
  RiErrorWarningFill,
  RiPencilLine,
  RiResetLeftLine,
} from "@remixicon/react";
import { normalKeys } from "@sprocket/lang";
import { useId, useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Kbd } from "@sprocket/ui/chrome/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@sprocket/ui/chrome/tooltip";
import { cn } from "@sprocket/ui/lib/utils";
import { Hint } from "../ui/Hint.tsx";
import { COMMANDS, defaultHotkeys, shortcut, type Command } from "../editor/shell/commands.ts";
import { useKeyRecorder } from "../shortcuts.ts";
import { getKeybindings, setKeybindings, useKeybindings } from "./keybindings.ts";
import { bound, listed } from "./keybindingsSection.ts";

function sameKeys(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((k, i) => k === b[i]);
}

function update(id: string, keys: string[]) {
  const next = { ...getKeybindings() };
  const command = COMMANDS.find((c) => c.id === id);
  const defaults = command ? defaultHotkeys(command) : [];
  if (sameKeys(keys, defaults)) delete next[id];
  else next[id] = keys;
  setKeybindings(next);
}

function reset(id: string) {
  const { [id]: _, ...rest } = getKeybindings();
  setKeybindings(rest);
}

interface Target {
  id: string;
  index: number | null;
}

export function KeybindingsSection({ commands }: { commands: Command[] }) {
  const bindings = useKeybindings();
  const [target, setTarget] = useState<Target | null>(null);
  const [problem, setProblem] = useState("");
  const keysOfTarget = () => {
    const command = target && COMMANDS.find((c) => c.id === target.id);
    return command ? bound(command, bindings) : [];
  };
  const stop = () => {
    setTarget(null);
    setProblem("");
  };
  const recorder = useKeyRecorder({
    problem: (keys) =>
      keysOfTarget().some((k, i) => normalKeys(k) === keys && i !== target?.index)
        ? `${shortcut(keys)} is already set for this command`
        : undefined,
    onProblem: setProblem,
    onRecord: (recorded) => {
      if (!target) return;
      const keys = [...keysOfTarget()];
      if (target.index === null) keys.push(recorded);
      else keys[target.index] = recorded;
      update(target.id, keys.slice(0, 4));
      stop();
    },
    onCancel: stop,
  });

  const record = (next: Target) => {
    setTarget(next);
    setProblem("");
    recorder.record();
  };

  const ids = useId();
  const owners = new Map<string, Command[]>();
  for (const c of listed())
    for (const key of bound(c, bindings).map((k) => normalKeys(k)))
      owners.set(key, [...(owners.get(key) ?? []), c]);

  return (
    <div role="table" aria-label="Keyboard Shortcuts" className="@container/keys mt-2 text-sm">
      <div
        role="row"
        className="sr-only @lg/keys:not-sr-only @lg/keys:grid @lg/keys:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5rem_3.5rem] @lg/keys:gap-3 @lg/keys:border-b @lg/keys:px-3 @lg/keys:py-1.5 @lg/keys:text-xs @lg/keys:text-muted-fg"
      >
        <span role="columnheader">Command</span>
        <span role="columnheader">Keybinding</span>
        <span role="columnheader">Source</span>
        <span role="columnheader" className="sr-only">
          Actions
        </span>
      </div>
      {commands.length === 0 && <p className="px-3 pt-3 text-muted-fg">No matches</p>}
      {commands.map((command) => {
        const keys = bound(command, bindings);
        const changed = command.id in bindings;
        const recordingHere = recorder.recording && target?.id === command.id;
        return (
          <div
            key={command.id}
            role="row"
            className={cn(
              "group relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-sm border-b px-3 py-2 last:border-b-0 hover:bg-accent/40 @lg/keys:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5rem_3.5rem] @lg/keys:border-b-0 @lg/keys:py-1.5",
              changed &&
                "before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-primary",
            )}
          >
            <div role="cell" className="min-w-0">
              <div className={cn("truncate", changed && "italic")}>{command.title}</div>
              <div className="truncate text-xs text-muted-fg">{command.group}</div>
            </div>
            <div role="cell" className="flex min-w-0 flex-wrap items-center gap-1">
              {keys.map((key, index) => {
                const label = shortcut(key);
                const others = [
                  ...new Set(
                    (owners.get(normalKeys(key)) ?? [])
                      .filter((c) => c.id !== command.id)
                      .map((c) => c.title),
                  ),
                ];
                const conflictId = `${ids}-${command.id}-${index}`;
                return recordingHere && target.index === index ? (
                  <Recording key={key} onCancel={recorder.cancel} />
                ) : (
                  <span key={key} className="inline-flex items-center gap-0.5">
                    <Hint label="Remove?">
                      <button
                        type="button"
                        className="group/key rounded-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={`Remove ${label}`}
                        aria-describedby={others.length ? conflictId : undefined}
                        onClick={() =>
                          update(
                            command.id,
                            keys.filter((_, i) => i !== index),
                          )
                        }
                      >
                        <Kbd className="transition-opacity group-hover/key:line-through group-hover/key:opacity-50 group-focus-visible/key:line-through group-focus-visible/key:opacity-50">
                          {label}
                        </Kbd>
                      </button>
                    </Hint>
                    {others.length > 0 && <Conflict id={conflictId} titles={others} />}
                  </span>
                );
              })}
              {recordingHere && target.index === null && <Recording onCancel={recorder.cancel} />}
              {keys.length === 0 && !recordingHere && (
                <span className="text-xs text-muted-fg">None</span>
              )}
              {recordingHere && problem && (
                <span role="alert" className="w-full text-xs text-destructive">
                  {problem}
                </span>
              )}
            </div>
            <div
              role="cell"
              className="justify-self-end text-xs text-muted-fg @lg/keys:justify-self-auto"
            >
              {changed ? "User" : "Default"}
            </div>
            <div
              role="cell"
              className="col-start-2 row-start-1 flex justify-end group-hover:opacity-100 focus-within:opacity-100 @lg/keys:col-start-4 @lg/keys:pointer-fine:opacity-0"
            >
              {changed && (
                <IconAction label="Reset Keybinding" onClick={() => reset(command.id)}>
                  <RiResetLeftLine />
                </IconAction>
              )}
              {keys.length < 4 && (
                <IconAction
                  label={keys.length ? "Add Keybinding" : "Set Keybinding"}
                  onClick={() => record({ id: command.id, index: null })}
                >
                  {keys.length ? <RiAddLine /> : <RiPencilLine />}
                </IconAction>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Conflict({ id, titles }: { id: string; titles: string[] }) {
  const label = `Also triggers ${titles.join(", ")}`;
  return (
    <Hint label={label}>
      <span
        id={id}
        role="img"
        tabIndex={0}
        aria-label={label}
        className="inline-flex rounded-full text-muted-fg outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <RiErrorWarningFill aria-hidden className="size-3.5" />
      </span>
    </Hint>
  );
}

function Recording({ onCancel }: { onCancel: () => void }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Kbd className="animate-pulse bg-primary/15 text-fg">Press keys…</Kbd>
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label="Cancel"
        className="size-4"
        onClick={onCancel}
      >
        <RiCloseLine />
      </Button>
    </span>
  );
}

function IconAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button size="icon-xs" variant="ghost" aria-label={label} onClick={onClick} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
