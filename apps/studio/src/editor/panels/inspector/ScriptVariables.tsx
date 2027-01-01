import { useContext } from "react";
import type { LetStmt, Type, Value } from "@sprocket/lang";
import { cn } from "@sprocket/ui/lib/utils";
import { Input } from "@sprocket/ui/chrome/input";
import {
  sceneInfo,
  type FieldValue,
  type PropSpec,
  type PropValue,
  type PublicField,
  type SceneNode,
} from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { runsLive } from "../../../project/appProject.ts";
import { writtenValue } from "../../../project/startValues.ts";
import { copyOf } from "../../../project/spawned.ts";
import { ArrayRow } from "./ArrayPage.tsx";
import { OpenArrayPage, variablePageKey } from "./arrayPage.ts";
import { formatValue, literalText } from "../../../blocks/formatValue.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { Field } from "./Field.tsx";
import { useChangedWhileRunning } from "./liveValues.ts";
import { JsonItem } from "./jsonItems.tsx";
import { PropInput } from "./PropInput.tsx";

const EDITABLE_LIVE = { number: "number", string: "text", boolean: "boolean" } as const;

export function VariableField({
  scriptId,
  file,
  global,
  live,
  write,
}: {
  scriptId: string;
  file: string;
  global: LetStmt;
  type: Type | undefined;
  live: Record<string, Value> | undefined;
  write: (name: string, value: Value) => void;
}) {
  const initial = literalText(global.value);
  const current = live?.[global.name];
  const openPage = useContext(OpenArrayPage);
  const app = useStudio((s) => runsLive(s.project));
  const { marker, note } = useChangedWhileRunning(current, !!live);
  const doc = `A variable in ${file}.`;
  const kind = live ? EDITABLE_LIVE[typeof current as keyof typeof EDITABLE_LIVE] : undefined;
  if (kind) {
    const start =
      global.value.kind === "number" ||
      global.value.kind === "text" ||
      global.value.kind === "boolean"
        ? global.value.value
        : undefined;
    const prop = {
      name: global.name,
      doc,
      kind,
      default: typeof start === typeof current ? start : current,
    } as PropSpec;
    const set = (v: PropValue) => {
      write(global.name, v);
      note(v);
    };
    return (
      <Field
        label={global.name}
        doc={doc}
        scrub={kind === "number"}
        value={current as PropValue}
        marker={marker}
      >
        {(id, name) => (
          <PropInput id={id} label={name} prop={prop} value={current as PropValue} set={set} />
        )}
      </Field>
    );
  }
  const start = global.value;
  const literal =
    start.kind === "number" || start.kind === "text" || start.kind === "boolean"
      ? start
      : undefined;
  if (!live && literal) {
    const startDoc = `Starting value in ${file}, for every node with this script.`;
    const prop = {
      name: global.name,
      doc: startDoc,
      kind: EDITABLE_LIVE[typeof literal.value as keyof typeof EDITABLE_LIVE],
      default: literal.value,
    } as PropSpec;
    const set = (v: PropValue) => {
      if (typeof v === typeof literal.value)
        store.setVariableStart(scriptId, global.name, v as number | string | boolean);
    };
    return (
      <Field
        label={global.name}
        doc={startDoc}
        scrub={literal.kind === "number"}
        value={literal.value}
      >
        {(id, name) => (
          <PropInput id={id} label={name} prop={prop} value={literal.value} set={set} />
        )}
      </Field>
    );
  }
  const items = live ? current : start.kind === "list" ? writtenValue(start) : undefined;
  if (openPage && Array.isArray(items)) {
    const key = variablePageKey(scriptId, global.name);
    return (
      <Field label={global.name} doc={doc}>
        {(id) => <ArrayRow id={id} prop={key} count={items.length} open={openPage} />}
      </Field>
    );
  }
  const value = live ? formatValue(current) : undefined;
  return (
    <Field label={global.name} doc={doc}>
      {(id) => (
        <Hint
          label={
            value === undefined
              ? `Starts at an expression; change it in ${file}${app ? "" : ", or run the game to see its value"}`
              : undefined
          }
        >
          <Input
            id={id}
            readOnly
            value={value ?? initial ?? "Set in code"}
            className={cn("w-full font-mono", value === undefined && "text-muted-fg")}
          />
        </Hint>
      )}
    </Field>
  );
}

// Each node with the script starts the variable at a separate value, like Godot's @export.
// While running it shows and edits the running value too, the way props do.
export function PublicVariableField({
  node,
  scriptId,
  file,
  field,
  live,
  write,
}: {
  node: SceneNode;
  scriptId: string;
  file: string;
  field: PublicField;
  live: Record<string, Value> | undefined;
  write: (name: string, value: Value) => void;
}) {
  const own = node.fields?.[scriptId]?.[field.name];
  const design =
    own !== undefined && typeof own === typeof field.value ? (own as PropValue) : field.value;
  const current = live?.[field.name];
  const value = live && typeof current === typeof field.value ? (current as PropValue) : design;
  const { marker, note } = useChangedWhileRunning(value, !!live, true);
  const set = (v: PropValue | undefined) => {
    if (!copyOf(node.id)) store.setPublicValue(node.id, scriptId, field.name, v);
    if (!live) return;
    const next = v ?? field.value;
    write(field.name, next);
    note(next);
  };
  const picked = field.kind === "sound" || field.kind === "scene";
  const project = useStudio((s) => (picked ? s.project : null));
  const scene = project && sceneInfo(project, undefined);
  const prop = {
    name: field.name,
    doc: `A public variable in ${file}. Each node with this script can start it at a different value.`,
    kind: field.kind === "image" || field.kind === "font" ? "text" : field.kind,
    ...(field.kind === "image" && { image: true }),
    ...(field.kind === "font" && { font: true }),
    ...(scene && {
      kind: "choice",
      options: (field.kind === "sound" ? scene.sounds : scene.scenes) ?? [],
    }),
    default: field.value,
  } as PropSpec;
  return (
    <Field
      label={field.name}
      doc={prop.doc}
      scrub={field.kind === "number"}
      value={value}
      onReset={() => set(undefined)}
      marker={marker}
    >
      {(id, name) => <PropInput id={id} label={name} prop={prop} value={value} set={set} />}
    </Field>
  );
}

// A public list opens its page; a record shows a field for each of its values.
export function PublicDataField({
  node,
  scriptId,
  file,
  name,
  start,
  live,
  write,
}: {
  node: SceneNode;
  scriptId: string;
  file: string;
  name: string;
  /** What it starts at without a value of the node's. */
  start: FieldValue;
  live: Record<string, Value> | undefined;
  write: (name: string, value: Value) => void;
}) {
  const openPage = useContext(OpenArrayPage);
  const value = (live?.[name] as FieldValue | undefined) ?? start;
  const { marker, note } = useChangedWhileRunning(JSON.stringify(value), !!live, true);
  const set = (next: FieldValue | undefined) => {
    if (!copyOf(node.id)) store.setPublicValue(node.id, scriptId, name, next);
    if (!live || next === undefined) return;
    write(name, structuredClone(next));
    note(JSON.stringify(next));
  };
  const list = Array.isArray(value);
  return (
    <Field
      label={name}
      doc={`A public variable in ${file}. Each node with this script can start it at a different value.`}
      value={value as PropValue}
      onReset={() => set(undefined)}
      marker={marker}
    >
      {(id) =>
        list && openPage ? (
          <ArrayRow
            id={id}
            prop={variablePageKey(scriptId, name)}
            count={value.length}
            open={openPage}
          />
        ) : (
          <JsonItem
            id={id}
            value={JSON.stringify(value)}
            index={0}
            items={[]}
            onChange={(text) => set(JSON.parse(text) as FieldValue)}
          />
        )
      }
    </Field>
  );
}
