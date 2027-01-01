import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { RiArrowDownSLine } from "@remixicon/react";
import * as Autocomplete from "@ui-sdk/react/autocomplete";
import { cn } from "@sprocket/ui/lib/utils";
import { contentClass, emptyClass, listClass } from "@sprocket/ui/chrome/combobox";
import { ToolbarInput } from "@sprocket/ui/chrome/toolbar";
import { usePopupContainer } from "@sprocket/ui/lib/portal";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@sprocket/ui/chrome/input-group";

export interface ValueInputProps {
  value: string;
  /** Suggestions, in the order the open list shows them. */
  options: readonly string[];
  /** Gets a value the field accepts: an option, or anything `accepts` allows. */
  onCommit: (value: string) => void;
  /** Free text it takes besides the options. Without it, only options are taken. */
  accepts?: (text: string) => boolean;
  /** Arrow Up/Down while the list is closed, for numbers. */
  onStep?: (direction: 1 | -1, fast: boolean) => void;
  /** Commit on every valid keystroke, not just on Enter and blur. */
  live?: boolean;
  disabled?: boolean;
  id?: string;
  placeholder?: string;
  "aria-label"?: string;
  invalidMessage?: string;
  /** Shown above the options, like Zoom In and Zoom Out. Pressing it keeps the list open. */
  header?: ReactNode;
  /** An option for typed text that matches nothing, like Add Layer. */
  create?: { label: (text: string) => ReactNode; onCreate: (text: string) => void };
  /** sm is a shorter box with smaller text, for floating bars like the Sprite Editor's. */
  size?: "default" | "sm";
  /** In a Toolbar, so the arrow keys reach it. */
  inToolbar?: boolean;
  className?: string;
  inputClassName?: string;
}

// Stands in for the create option in the list; no real option can be this.
const CREATE = "\u0000create";

// Fewest letters left to type first, so "bot" means bottom before bottom-left.
const shortest = (options: readonly string[]) => options.toSorted((a, b) => a.length - b.length);

/** The shortest option that starts with what was typed, for inline completion. A whole option stays as typed. */
export function completionFor(typed: string, options: readonly string[]) {
  if (!typed) return undefined;
  const lower = typed.toLowerCase();
  const next = shortest(options.filter((o) => o.toLowerCase().startsWith(lower)))[0];
  return next && next.length > typed.length ? next : undefined;
}

/** Options that match a query: ones starting with it, then ones containing it, the shortest first in each. */
export function matching(query: string, options: readonly string[]) {
  const q = query.trim().toLowerCase();
  if (!q) return [...options];
  const starts = (o: string) => o.toLowerCase().startsWith(q);
  const found = shortest(options.filter((o) => o.toLowerCase().includes(q)));
  return [...found.filter(starts), ...found.filter((o) => !starts(o))];
}

/**
 * One text box for values with suggestions: typing completes the first matching option inline,
 * and the button lists them all. Inspector values, the Preview's zoom and the like use it.
 */
export function ValueInput({
  value,
  options,
  onCommit,
  accepts,
  onStep,
  live,
  disabled,
  id,
  placeholder,
  "aria-label": ariaLabel,
  invalidMessage,
  header,
  create,
  size = "default",
  inToolbar,
  className,
  inputClassName,
}: ValueInputProps) {
  const Field = inToolbar ? ToolbarInput : InputGroupInput;
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const selection = useRef<[number, number] | null>(null);
  const deleting = useRef(false);
  const [group, setGroup] = useState<HTMLDivElement | null>(null);
  const container = usePopupContainer();
  const highlighted = useRef<string | null>(null);
  const leaving = useRef(false);
  const shown = text ?? value;
  const takes = (t: string) =>
    options.some((o) => o.toLowerCase() === t.trim().toLowerCase()) || !!accepts?.(t.trim());
  const canonical = (t: string) =>
    options.find((o) => o.toLowerCase() === t.trim().toLowerCase()) ?? t.trim();
  const invalid = text !== null && text.trim() !== "" && !takes(text);
  const filtered = matching(query, options);
  const creatable = create && query.trim() !== "" && filtered.length === 0;

  useLayoutEffect(() => {
    if (!selection.current) return;
    input.current?.setSelectionRange(...selection.current);
    selection.current = null;
  });

  const commit = (next: string) => {
    setText(null);
    setQuery("");
    if (next === CREATE) return create?.onCreate(query.trim());
    if (takes(next) && canonical(next) !== value) onCommit(canonical(next));
  };

  const type = (typed: string) => {
    setQuery(typed);
    const completion = deleting.current ? undefined : completionFor(typed, options);
    const next = completion ? typed + completion.slice(typed.length) : typed;
    if (completion) selection.current = [typed.length, next.length];
    setText(next);
    if (typed === "") setOpen(true);
    if (live && takes(next)) onCommit(canonical(next));
  };

  const leave = (el: HTMLInputElement, next: string | null) => {
    leaving.current = true;
    if (next !== null) commit(next);
    else {
      setText(null);
      setQuery("");
    }
    setOpen(false);
    el.blur();
    leaving.current = false;
  };

  return (
    <div className={cn("flex w-full min-w-0 flex-col gap-1", className)}>
      <Autocomplete.Autocomplete
        container={container}
        items={creatable ? [CREATE] : filtered}
        filter={false}
        value={shown}
        open={open}
        onOpenChange={(next, details) => {
          if (!next && details.reason === "input-change" && shown === "") return;
          setOpen(next);
        }}
        onHighlight={(item) => {
          highlighted.current = item;
        }}
        onValueChange={(next, details) => {
          if (details.reason === "input-change") type(next);
          else if (details.reason === "item-press") commit(next);
        }}
        autoHighlight
      >
        <InputGroup ref={setGroup} className={cn(size === "sm" && "h-6")}>
          <Autocomplete.AutocompleteInput
            ref={input}
            id={id}
            placeholder={placeholder}
            aria-label={ariaLabel}
            aria-invalid={invalid || undefined}
            disabled={disabled}
            spellCheck={false}
            autoComplete="off"
            render={
              <Field
                className={cn(size === "sm" ? "px-1.5 text-2xs" : "text-xs", inputClassName)}
              />
            }
            onFocus={(e) => e.currentTarget.select()}
            // One click on the box shows the options, like the button does.
            onPointerDown={(e) => {
              if (e.button !== 0 || open) return;
              if (options.length === 0 && !create) return;
              setQuery("");
              setOpen(true);
            }}
            onBlur={() => !leaving.current && text !== null && commit(text)}
            onKeyDown={(e) => {
              deleting.current = e.key === "Backspace" || e.key === "Delete";
              if (e.key === "Enter") {
                e.preventDefault();
                const picked = open ? highlighted.current : undefined;
                leave(e.currentTarget, picked ?? shown);
              } else if (e.key === "Tab" && text !== null) {
                commit(text);
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                leave(e.currentTarget, null);
              } else if (onStep && !open && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                e.preventDefault();
                e.stopPropagation();
                setText(null);
                onStep(e.key === "ArrowUp" ? 1 : -1, e.shiftKey);
              }
            }}
          />
          {options.length > 0 && (
            <InputGroupAddon align="inline-end">
              <Autocomplete.AutocompleteTrigger
                render={
                  <InputGroupButton
                    size="icon-xs"
                    tabIndex={-1}
                    disabled={disabled}
                    aria-label="Show options"
                    className={cn(size === "sm" && "size-5")}
                  />
                }
                onClick={() => setQuery("")}
              >
                <RiArrowDownSLine />
              </Autocomplete.AutocompleteTrigger>
            </InputGroupAddon>
          )}
        </InputGroup>
        <Autocomplete.AutocompleteContent
          anchor={group}
          align="start"
          sideOffset={2}
          data-chips
          className={cn(contentClass, header ? "min-w-44" : "w-(--anchor-width)")}
        >
          {header && (
            <div
              className="flex gap-1 border-b border-border/50 p-1"
              onMouseDown={(e) => e.preventDefault()}
            >
              {header}
            </div>
          )}
          <Autocomplete.AutocompleteEmpty className={emptyClass}>
            No matches
          </Autocomplete.AutocompleteEmpty>
          <Autocomplete.AutocompleteList className={listClass}>
            {(state) =>
              (state.items as string[]).map((option) => (
                <Autocomplete.AutocompleteItem
                  key={option}
                  value={option}
                  className={cn(
                    "relative flex w-full cursor-default items-center rounded-md px-2 py-1 outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-fg",
                    size === "sm" ? "min-h-6 text-2xs" : "min-h-7 text-xs",
                    option === value && "font-semibold",
                    option === CREATE && "font-sans",
                  )}
                >
                  {option === CREATE ? create?.label(query.trim()) : option}
                </Autocomplete.AutocompleteItem>
              ))
            }
          </Autocomplete.AutocompleteList>
        </Autocomplete.AutocompleteContent>
      </Autocomplete.Autocomplete>
      {invalid && invalidMessage && (
        <span className="text-2xs text-destructive">{invalidMessage}</span>
      )}
    </div>
  );
}
