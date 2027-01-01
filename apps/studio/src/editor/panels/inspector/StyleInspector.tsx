import { deleteFiles } from "../../shell/deleteFiles.ts";
import { useState } from "react";
import { RiAddLine, RiCloseLine, RiDeleteBinLine, RiPaintBrushLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@sprocket/ui/chrome/combobox";
import { Input } from "@sprocket/ui/chrome/input";
import {
  NODE_CLASSES,
  VECTOR_PROPS,
  findStyle,
  isStyleProp,
  nodeSpec,
  type NodeClassName,
  type PropValue,
  type SceneNode,
  type StyleFile,
} from "../../../project/model.ts";
import { canStyle, styleNameProblem } from "../../../project/styles.ts";
import { store, useStudio } from "../../../project/store.ts";
import { DocsLink } from "../../../ui/DocsLink.tsx";
import { Hint } from "../../../ui/Hint.tsx";
import { NodeIcon } from "../../scene/NodeIcon.tsx";
import { Field } from "./Field.tsx";
import { PropTargetContext, RowActionContext, type PropTarget } from "./propBinding.ts";
import { StyleNodes } from "./StyleNodes.tsx";
import { AddProperty, StyleProps } from "./StyleSection.tsx";

const ROW_BUTTON =
  "flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-fg hover:bg-accent hover:text-fg [&_svg]:size-3.5";

const STYLABLE = (Object.keys(NODE_CLASSES) as NodeClassName[]).filter(canStyle);

const PAIRS = new Map(
  Object.values(VECTOR_PROPS).flatMap((v) => [
    [v.x, v.y],
    [v.y, v.x],
  ]),
);

export function StyleInspector() {
  const style = useStudio((s) =>
    s.inspectedStyle ? findStyle(s.project, s.inspectedStyle) : undefined,
  );
  if (!style) return <p className="p-3 text-xs text-muted-fg">No style selected.</p>;
  return <StyleFileInspector key={style.id} style={style} />;
}

function StyleFileInspector({ style }: { style: StyleFile }) {
  // Props show as they would on the first type it styles; a style for no type can set anything a control takes.
  const type: NodeClassName = style.types?.[0] ?? "Control";
  const stand: SceneNode = {
    id: `style:${style.id}`,
    type: type as SceneNode["type"],
    name: style.name,
    props: style.props,
    children: [],
  };
  const target: PropTarget = {
    read: (name) => style.props[name],
    set: (values) =>
      store.together(() => {
        for (const [k, v] of Object.entries(values)) store.setStyleProp(style.id, k, v);
      }),
    reset: (names) =>
      store.together(() => {
        for (const n of names) store.setStyleProp(style.id, n, undefined);
      }),
  };
  const specs = nodeSpec(type).props.filter((p) => isStyleProp(type, p.name));
  const props = specs.filter(
    (p) => p.name in style.props || (PAIRS.get(p.name) ?? "") in style.props,
  );
  const action = (names: string[]) => (
    <Hint label={`Remove ${names[0]}`} side="top">
      <button
        type="button"
        tabIndex={-1}
        aria-label={`Remove ${names[0]}`}
        className={ROW_BUTTON}
        onClick={() => target.reset(names)}
      >
        <RiCloseLine />
      </button>
    </Hint>
  );
  return (
    <div className="flex size-full flex-col text-sm">
      <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <RiPaintBrushLine className="size-3.5 shrink-0 text-muted-fg" />
        <div className="min-w-0 flex-1 truncate font-medium">
          {style.name}
          <span className="ml-2 text-xs text-muted-fg">Style</span>
        </div>
        <Button
          variant="ghost"
          size="icon-xs"
          className="text-muted-fg"
          tooltip={`Delete ${style.name}`}
          tooltipSide="top"
          onClick={() => {
            deleteFiles([style.id]);
            store.inspectProject();
          }}
        >
          <RiDeleteBinLine />
        </Button>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-auto px-3 py-2">
        <p className="text-xs text-muted-fg/80">
          A look set once and used on many controls, like a class in CSS. It styles the nodes it's
          added to and every node of its types; a node's own properties win.{" "}
          <DocsLink page="apps/styles">Style docs</DocsLink>
        </p>
        <Field label="name" doc="What it's called in Files and on the nodes it styles.">
          {(id) => <StyleNameInput id={id} style={style} />}
        </Field>
        <Field
          label="types"
          doc="It styles every node of these types, and of types built on them, besides the nodes it's added to."
        >
          {() => <TypePicker style={style} />}
        </Field>
        <Field label="nodes" doc="The nodes it's added to, besides every node of its types.">
          {() => <StyleNodes style={style} />}
        </Field>
        <PropTargetContext value={target}>
          <RowActionContext value={action}>
            <StyleProps node={stand} props={props} />
          </RowActionContext>
        </PropTargetContext>
        <AddProperty
          type={type}
          shown={props}
          onAdd={(names) => {
            const values: Record<string, PropValue> = {};
            for (const n of names) values[n] = specs.find((p) => p.name === n)?.default ?? "";
            target.set(values);
          }}
        />
      </div>
    </div>
  );
}

function StyleNameInput({ id, style }: { id: string; style: StyleFile }) {
  const [problem, setProblem] = useState<string>();
  return (
    <div className="grid w-full gap-1">
      <Input
        id={id}
        defaultValue={style.name}
        aria-invalid={!!problem}
        onChange={(e) =>
          setProblem(styleNameProblem(store.state.project, style.id, e.currentTarget.value))
        }
        onBlur={(e) => {
          if (problem) {
            e.currentTarget.value = style.name;
            setProblem(undefined);
          } else store.renameStyle(style.id, e.currentTarget.value);
        }}
        onKeyDown={(e) => e.key === "Enter" && !problem && e.currentTarget.blur()}
        className="w-full"
      />
      {problem && <p className="text-xs text-destructive">{problem}</p>}
    </div>
  );
}

function TypePicker({ style }: { style: StyleFile }) {
  const types = style.types ?? [];
  const free = STYLABLE.filter((t) => !types.includes(t));
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
      {types.map((t) => (
        <span
          key={t}
          className="inline-flex h-6 items-center gap-1 rounded-md bg-muted pl-1.5 text-xs"
        >
          <NodeIcon type={t} className="size-3" />
          {t}
          <button
            type="button"
            aria-label={`Remove ${t}`}
            onClick={() =>
              store.setStyleTypes(
                style.id,
                types.filter((x) => x !== t),
              )
            }
            className="flex h-full items-center rounded-r-md px-1 text-muted-fg hover:bg-accent hover:text-fg"
          >
            <RiCloseLine className="size-3" />
          </button>
        </span>
      ))}
      <Combobox<string>
        items={free}
        value={null}
        onValueChange={(t) => t && store.setStyleTypes(style.id, [...types, t as NodeClassName])}
        autoHighlight
      >
        <ComboboxTrigger
          chevron={false}
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-fg"
              aria-label="Add Type"
            />
          }
        >
          <RiAddLine /> {types.length ? "" : "Type"}
        </ComboboxTrigger>
        <ComboboxContent className="w-56">
          <ComboboxInput showTrigger={false} placeholder="Search…" className="text-xs" />
          <ComboboxEmpty>No matches</ComboboxEmpty>
          <ComboboxList>
            {(t: string) => (
              <ComboboxItem key={t} value={t} className="items-center gap-2 text-xs">
                <NodeIcon type={t as NodeClassName} className="size-3.5" />
                {t}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}
