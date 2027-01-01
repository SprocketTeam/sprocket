import type { Param, Program, Type } from "@sprocket/lang";
import { startingDefault, tidyName } from "@sprocket/lang";
import {
  RiArrowDownLine,
  RiArrowLeftLine,
  RiArrowRightLine,
  RiArrowUpLine,
  RiDeleteBinLine,
} from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import { NumberField } from "@sprocket/ui/chrome/number-field";
import { Popover, PopoverContent } from "@sprocket/ui/chrome/popover";
import { Separator } from "@sprocket/ui/chrome/separator";
import { Switch } from "@sprocket/ui/chrome/switch";
import { Toggle } from "@sprocket/ui/chrome/toggle";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ParamRequest } from "../../blocks/definitions.ts";
import { typeLabel } from "../../project/refactor.ts";
import { TypePicker } from "../../ui/TypePicker.tsx";
import { blockColorStyle } from "./blockColors.ts";
import { nameProblem } from "./scriptDialogs.ts";

export function ParamMenu({
  request,
  program,
  onClose,
}: {
  request: ParamRequest;
  program: Program | undefined;
  onClose: (restore: boolean) => void;
}) {
  const [anchor] = useState(() => liveAnchor(request.anchor));
  const [param, setParam] = useState(request.param);
  // Saving and closing can both commit the name before a render catches up.
  const saved = useRef(request.param);
  const [name, setName] = useState(request.param.name);
  const problem = request.about ? undefined : nameProblem(name, request.taken, "input");
  const optional = param.default !== undefined;

  const save = (next: Param) => {
    saved.current = next;
    setParam(next);
    request.set(next);
  };
  const commitName = () => {
    const current = saved.current;
    if (problem) setName(current.name);
    else if (tidyName(name) !== current.name) save({ ...current, name: tidyName(name) });
  };
  // The canvas closes the menu by unmounting it, so a typed name is kept then too.
  const latestCommit = useRef(commitName);
  useLayoutEffect(() => {
    latestCommit.current = commitName;
  });
  useEffect(() => () => latestCommit.current(), []);
  const setType = (type: Type) => {
    const param = saved.current;
    if (param.default === undefined || typeof param.default === typeof startingDefault(type))
      return save({ ...param, type });
    // A new type needs a default of its own; a list or record can't be optional.
    const start = startingDefault(type);
    save(start === undefined ? { name: param.name, type } : { ...param, type, default: start });
  };
  const setOptional = (on: boolean) => {
    const param = saved.current;
    const start = startingDefault(param.type);
    save(
      on && start !== undefined
        ? { ...param, default: start }
        : { name: param.name, type: param.type },
    );
  };
  // Committed first: moving or removing redraws the inputs, and the menu's index goes stale.
  const act = (run: () => void) => {
    commitName();
    run();
    onClose(true);
  };

  const colored = blockColorStyle(request.colors);
  const Back = request.stacked ? RiArrowUpLine : RiArrowLeftLine;
  const Forward = request.stacked ? RiArrowDownLine : RiArrowRightLine;

  return (
    <Popover
      open
      onOpenChange={(open, details) => {
        if (!open) onClose(details.reason !== "outside-press");
      }}
    >
      <PopoverContent anchor={anchor} align="start" className="w-72 gap-2" style={colored}>
        <div className="flex items-center gap-1.5">
          <Input
            aria-label="Name"
            placeholder="name"
            autoFocus={!request.about}
            readOnly={!!request.about}
            value={name}
            aria-invalid={!!problem}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitName();
            }}
          />
          <span aria-hidden>:</span>
          {request.fixed ? (
            <span className="shrink-0 px-1 font-mono text-xs">{typeLabel(param.type)}</span>
          ) : (
            <div className="w-32 shrink-0">
              <label htmlFor="param-type" className="sr-only">
                Type
              </label>
              <TypePicker
                id="param-type"
                value={param.type}
                onChange={setType}
                records={program?.records ?? []}
                classes={program?.classes}
                contentStyle={colored}
              />
            </div>
          )}
        </div>
        {problem && <FieldError>{problem}</FieldError>}
        {request.about && <p className="text-xs text-muted-fg">{request.about}</p>}
        {(request.canToggleDefault || optional) && (
          <div className="flex items-center gap-1.5">
            <Toggle
              variant="outline"
              pressed={optional}
              disabledWhy={
                request.canToggleDefault
                  ? undefined
                  : "Only the first input with a default can drop it."
              }
              onPressedChange={setOptional}
            >
              {optional ? "Default" : "Make Optional"}
            </Toggle>
            {optional && (
              <>
                <span aria-hidden>=</span>
                <DefaultInput
                  value={param.default!}
                  onChange={(value) => save({ ...param, default: value })}
                />
              </>
            )}
          </div>
        )}
        {!request.fixed && <Separator />}
        <div className="flex gap-1" hidden={request.fixed}>
          <Button
            variant="ghost"
            size="icon-sm"
            disabledWhy={!request.canMoveBack ? "It can't move further" : undefined}
            onClick={() => act(() => request.move(-1))}
            tooltip={request.stacked ? "Move Up" : "Move Left"}
          >
            <Back />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabledWhy={!request.canMoveForward ? "It can't move further" : undefined}
            onClick={() => act(() => request.move(1))}
            tooltip={request.stacked ? "Move Down" : "Move Right"}
          >
            <Forward />
          </Button>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => act(request.remove)}>
            <RiDeleteBinLine />
            Remove
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// Changing a signature reloads the script, which swaps the chip's element for a new one. So this
// looks the chip up each time it's measured, or the popover would stay on the detached one.
function liveAnchor(find: () => Element | null) {
  let last = new DOMRect();
  return {
    getBoundingClientRect() {
      const element = find();
      if (element?.isConnected) last = element.getBoundingClientRect();
      return last;
    },
    get contextElement() {
      return find() ?? undefined;
    },
  };
}

function DefaultInput({
  value,
  onChange,
}: {
  value: NonNullable<Param["default"]>;
  onChange: (value: NonNullable<Param["default"]>) => void;
}) {
  const [text, setText] = useState(String(value));
  if (typeof value === "boolean")
    return (
      <>
        <Switch aria-label="Default value" checked={value} onCheckedChange={onChange} />
        <span className="font-mono text-xs">{String(value)}</span>
      </>
    );
  if (typeof value === "number")
    return (
      <NumberField
        aria-label="Default value"
        value={value}
        onValueChange={(n) => n !== null && onChange(n)}
      />
    );
  return (
    <Input
      aria-label="Default value"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onChange(text)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && text !== value) onChange(text);
      }}
    />
  );
}
