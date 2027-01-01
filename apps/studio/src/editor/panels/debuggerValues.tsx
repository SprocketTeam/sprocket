import { RiArrowRightSLine, RiCloseLine } from "@remixicon/react";
import { ObjectValue, StoreHandle, type Value } from "@sprocket/lang";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { formatValue } from "../../blocks/formatValue.ts";
import { Hint } from "../../ui/Hint.tsx";

export function Heading({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex h-7 items-center gap-2 pr-1 pl-2">
      <h3 className="min-w-0 truncate text-2xs font-semibold text-muted-fg uppercase">
        {children}
      </h3>
      {action && <div className="ml-auto flex items-center">{action}</div>}
    </div>
  );
}

export type Edit = (name: string, value: Value) => boolean;

export function Values({
  values,
  empty,
  onEdit,
  onDelete,
}: {
  values: Record<string, Value>;
  empty: string;
  onEdit?: Edit;
  onDelete?: (name: string) => void;
}) {
  const entries = Object.entries(values);
  if (!entries.length) return <p className="px-3 text-muted-fg">{empty}</p>;
  return (
    <ul role="tree" className="font-mono">
      {entries.map(([name, value]) => (
        <ValueRow
          key={name}
          name={name}
          value={value}
          depth={0}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </ul>
  );
}

// What's inside a list, record or object, to open in place.
function childrenOf(value: Value): [string, Value][] | null {
  if (Array.isArray(value)) return value.map((v, i) => [String(i), v]);
  if (value instanceof ObjectValue) return Object.entries(value.fields);
  if (value && typeof value === "object" && !(value instanceof StoreHandle))
    return Object.entries(value);
  return null;
}

// Open, a row shows only what it is; its parts are the rows below.
function summary(value: Value, open: boolean) {
  if (!open) return formatValue(value, true);
  if (Array.isArray(value)) return `list of ${value.length}`;
  return value instanceof ObjectValue ? value.className : "";
}

// A typed-in value keeps the variable's type, so a number stays a number.
function parseLike(old: Value, text: string): Value | undefined {
  if (typeof old === "number")
    return text.trim() !== "" && !Number.isNaN(Number(text)) ? Number(text) : undefined;
  if (typeof old === "boolean")
    return text === "true" ? true : text === "false" ? false : undefined;
  return text;
}

export function ValueRow({
  name,
  value,
  depth,
  onEdit,
  onDelete,
}: {
  name: string;
  value: Value;
  depth: number;
  onEdit?: Edit;
  onDelete?: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [bad, setBad] = useState(false);
  const children = childrenOf(value);
  const editable = !!onEdit && ["number", "string", "boolean"].includes(typeof value);
  if (editing)
    return (
      <li
        role="treeitem"
        className="flex h-5 items-center gap-1 pr-2"
        style={{ paddingLeft: `${1.4 + depth * 0.75}rem` }}
      >
        <span className="shrink-0 text-(--syntax-variable)">{name}</span>
        <Input
          autoFocus
          defaultValue={String(value as string | number | boolean)}
          aria-label={`New value for ${name}`}
          aria-invalid={bad}
          onChange={(e) => setBad(parseLike(value, e.currentTarget.value) === undefined)}
          onBlur={() => setEditing(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setEditing(false);
            if (e.key !== "Enter") return;
            const next = parseLike(value, e.currentTarget.value);
            if (next === undefined) return setBad(true);
            onEdit!(name, next);
            setEditing(false);
          }}
          className="h-5 min-w-0 flex-1 px-1 font-mono text-xs"
        />
      </li>
    );
  return (
    <li role="treeitem" aria-expanded={children ? open : undefined}>
      <div className="group flex items-center hover:bg-accent/60">
        <button
          type="button"
          disabled={!children?.length && !editable}
          onClick={() => children?.length && setOpen(!open)}
          onDoubleClick={() => editable && setEditing(true)}
          style={{ paddingLeft: `${0.5 + depth * 0.75}rem` }}
          className="flex h-5 min-w-0 flex-1 items-center gap-1 pr-2 text-left"
        >
          <RiArrowRightSLine
            className={cn(
              "size-3.5 shrink-0 transition-transform",
              !children?.length && "invisible",
              open && "rotate-90",
            )}
          />
          <span className="shrink-0 text-(--syntax-variable)">{name}</span>
          <span className="truncate text-muted-fg">{summary(value, open)}</span>
        </button>
        {onDelete && (
          <Hint label={`Delete ${name}`}>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={`Delete ${name}`}
              className="mr-1 size-5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
              onClick={() => onDelete(name)}
            >
              <RiCloseLine />
            </Button>
          </Hint>
        )}
      </div>
      {open && children && (
        <ul role="group">
          {children.map(([key, child]) => (
            <ValueRow key={key} name={key} value={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}
