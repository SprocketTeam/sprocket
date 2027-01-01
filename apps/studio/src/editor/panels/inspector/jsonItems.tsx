import { useState } from "react";
import { Checkbox } from "@sprocket/ui/chrome/checkbox";
import { Input } from "@sprocket/ui/chrome/input";
import { NumberEdit } from "../../../ui/NumberEdit.tsx";
import { Field } from "./Field.tsx";
import type { ItemEditorProps } from "./itemEditors.tsx";
import { isRecord, parse, type Json } from "./jsonValues.ts";

/** One list item as JSON text: a record shows a labeled input per field, anything else one input. */
export function JsonItem({ id, value, onChange }: ItemEditorProps) {
  const item = parse(value);
  const write = (next: Json) => onChange(JSON.stringify(next));
  if (!isRecord(item)) return <Leaf id={id} value={item} onChange={write} label="Item" />;
  const names = Object.keys(item);
  return (
    <div className="grid w-full min-w-0 gap-2">
      {names.map((name, i) => (
        <Field
          key={name}
          label={name}
          doc={`The ${name} of this item.`}
          scrub={typeof item[name] === "number"}
        >
          {(fieldId) => (
            <Leaf
              id={i === 0 ? id : fieldId}
              value={item[name]}
              label={name}
              onChange={(v) => write({ ...item, [name]: v })}
            />
          )}
        </Field>
      ))}
    </div>
  );
}

function Leaf({
  id,
  value,
  label,
  onChange,
}: {
  id: string;
  value: Json;
  label: string;
  onChange: (value: Json) => void;
}) {
  if (typeof value === "number")
    return (
      <NumberEdit
        id={id}
        aria-label={label}
        value={value}
        defaultValue={0}
        onChange={(v) => onChange(v ?? 0)}
      />
    );
  if (typeof value === "boolean")
    return (
      <Checkbox
        id={id}
        aria-label={label}
        checked={value}
        onCheckedChange={(c) => onChange(c === true)}
      />
    );
  if (typeof value === "string")
    return (
      <Input
        id={id}
        className="w-full"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  return <JsonText id={id} value={value} label={label} onChange={onChange} />;
}

// Lists, nested records and anything else: JSON text that applies once it parses.
function JsonText({
  id,
  value,
  label,
  onChange,
}: {
  id: string;
  value: Json;
  label: string;
  onChange: (value: Json) => void;
}) {
  const shown = JSON.stringify(value) ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const bad = draft !== null && parse(draft) === undefined && draft.trim() !== "";
  return (
    <Input
      id={id}
      className="w-full font-mono"
      aria-label={label}
      aria-invalid={bad}
      value={draft ?? shown}
      onChange={(e) => {
        setDraft(e.target.value);
        const next = parse(e.target.value);
        if (next !== undefined) onChange(next);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
