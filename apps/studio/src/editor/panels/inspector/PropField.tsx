import { RiFocus3Line, RiLinkM, RiLinkUnlinkM, RiResetLeftLine } from "@remixicon/react";
import { useAltHeld } from "../../../ui/altHeld.ts";
import { naturalBox, naturalRadius, placementUses } from "../../../project/style.ts";
import {
  TRANSITION_OPTIONS,
  VECTOR_PROPS,
  isA,
  propLabel,
  type PropSpec,
  type SceneNode,
} from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import { NumberEdit, ScrubLabel, VectorScrubLabel } from "../../../ui/NumberEdit.tsx";
import { Hint } from "../../../ui/Hint.tsx";
import { ValueInput } from "@sprocket/ui/value-input";
import { Field } from "./Field.tsx";
import { usePropBinding, usePropsBinding, useRowAction, type PropTarget } from "./propBinding.ts";
import { PropInput } from "./PropInput.tsx";
import { MIXED, scrubbable, type Shift } from "./propInput.ts";
import { TransitionField } from "./TransitionField.tsx";

// Each vector shows on its x prop's row; its y prop (and the scale's link) have no row of their own.
const VECTOR_ROWS = new Map(Object.entries(VECTOR_PROPS).map(([name, v]) => [v.x, name]));
const NO_ROW = new Set([...Object.values(VECTOR_PROPS).map((v) => v.y), "uniformScale"]);

const NONE = "None";

const ROW_BUTTON =
  "flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-fg hover:bg-accent hover:text-fg [&_svg]:size-3.5";

type Many = NonNullable<PropTarget["many"]>;

const shiftOf = (many: Many, name: string, from: number): Shift => ({
  from,
  moved: many.moved(name),
  to: (n) => many.shift({ [name]: n }),
  save: () => many.save([name]),
});

// Over several nodes, a vector's letter moves that number of each of them.
function AxisLabel({ label, step, shift }: { label: string; step?: number; shift: Shift }) {
  return (
    <ScrubLabel
      value={shift.from}
      step={step}
      checkpoint={store.timelineCheckpoint.bind(store)}
      save={shift.save}
      onChange={shift.to}
    >
      <span className="flex items-center pr-1 font-mono text-xs text-muted-fg">{label}</span>
    </ScrubLabel>
  );
}

export function PropField({ node, prop }: { node: SceneNode; prop: PropSpec }) {
  const { value, set, reset, many } = usePropBinding(node, prop);
  const mixed = !!many?.mixed(prop.name);
  const { read, set: setMany } = usePropsBinding(node);
  const action = useRowAction([prop.name]);
  if (prop.name === "transition")
    return <TransitionField read={read} set={setMany} doc={prop.doc} />;
  if (TRANSITION_OPTIONS.has(prop.name)) return null;
  const vector = VECTOR_ROWS.get(prop.name);
  if (vector === "padding" || vector === "margin") return <BoxField node={node} name={vector} />;
  if (vector) return <VectorField node={node} name={vector} />;
  if (NO_ROW.has(prop.name)) return null;
  if (
    isA(node.type, "Control") &&
    !placementUses(prop.name, { position: read("position"), anchor: read("anchor") })
  )
    return null;
  // Empty is the node's usual rounding, so the box shows that number instead of nothing.
  const natural = prop.name === "borderRadius" ? Number(naturalRadius(node.type)) : NaN;
  if (prop.kind === "number" && !Number.isNaN(natural)) {
    const shown = value === "" ? natural : value;
    const shift = many && shiftOf(many, prop.name, Number(shown));
    return (
      <Field
        label={propLabel(prop.name)}
        doc={prop.doc}
        scrub
        value={shown}
        onReset={reset}
        action={action}
      >
        {(id, name) => (
          <PropInput
            id={id}
            label={name}
            prop={{ ...prop, default: natural, optional: false }}
            value={shown}
            set={(v) => set(v === natural ? "" : v)}
            mixed={mixed}
            shift={shift}
          />
        )}
      </Field>
    );
  }
  if (node.type === "Sprite" && prop.name === "animation") {
    const names = node.children.filter((c) => c.type === "Animation").map((c) => c.name);
    return (
      <Field
        label={propLabel(prop.name)}
        doc={prop.doc}
        value={value}
        onReset={() => set(prop.default)}
      >
        {(id) => (
          <ValueInput
            id={id}
            value={String(value)}
            disabled={!names.length}
            options={[NONE, ...names]}
            placeholder={NONE}
            onCommit={(t) => set(t === NONE ? "" : t)}
            inputClassName="font-sans"
          />
        )}
      </Field>
    );
  }
  const usual = naturalBox(node.type, prop.name, node.props);
  const shownProp =
    usual === undefined ? prop : ({ ...prop, placeholder: String(usual) } as PropSpec);
  const shift =
    many && prop.kind === "number"
      ? shiftOf(many, prop.name, typeof value === "number" ? value : Number(usual ?? 0))
      : undefined;
  return (
    <Field
      label={propLabel(prop.name)}
      doc={prop.doc}
      scrub={scrubbable(shownProp)}
      value={mixed ? undefined : value}
      onReset={reset}
      action={action}
    >
      {(id, name) => (
        <PropInput
          id={id}
          label={name}
          prop={shownProp}
          value={value}
          set={set}
          mixed={mixed}
          shift={shift}
        />
      )}
    </Field>
  );
}

// Padding and margin: x and y side by side; each can be empty, which is the node's usual spacing.
// Dragging the label moves both by the same amount.
function BoxField({ node, name }: { node: SceneNode; name: "padding" | "margin" }) {
  const v = VECTOR_PROPS[name]!;
  const { read, set, reset, many } = usePropsBinding(node);
  const action = useRowAction([v.x, v.y]);
  const min = name === "padding" ? 0 : undefined;
  const number = (prop: string) => {
    const value = read(prop);
    return typeof value === "number" ? value : null;
  };
  const x = number(v.x);
  const y = number(v.y);
  const shownX = x ?? naturalBox(node.type, v.x, node.props) ?? 0;
  const shownY = y ?? naturalBox(node.type, v.y, node.props) ?? 0;
  // Padding scrubs from the larger side, so the smaller one can rest at 0 while the other shrinks.
  const base = min === undefined ? shownX : Math.max(shownX, shownY);
  const clamp = (n: number) => (min === undefined ? n : Math.max(min, n));
  const axis = (label: string, prop: string, value: number | null) => {
    const mixed = !!many?.mixed(prop);
    const usual = naturalBox(node.type, prop, node.props);
    return (
      <div className="flex min-w-0 flex-1 items-center">
        {many && (
          <AxisLabel label={label} shift={shiftOf(many, prop, value ?? Number(usual ?? 0))} />
        )}
        <NumberEdit
          value={mixed ? null : value}
          defaultValue={null}
          min={min}
          placeholder={mixed ? (many?.moved(prop) ?? MIXED) : String(usual ?? "")}
          resettable={false}
          lead={many ? undefined : label}
          checkpoint={store.timelineCheckpoint.bind(store)}
          onChange={(n) => {
            if (!mixed || n !== null) set({ [prop]: n ?? "" });
          }}
        />
      </div>
    );
  };
  return (
    <Field
      label={propLabel(name)}
      doc={v.doc}
      scrub
      value={`${x ?? ""}, ${y ?? ""}`}
      onReset={() => reset([v.x, v.y])}
      action={action}
    >
      {(_, label) => (
        <>
          <ScrubLabel
            value={base}
            min={min}
            checkpoint={store.timelineCheckpoint.bind(store)}
            save={() =>
              many ? many.save([v.x, v.y]) : () => set({ [v.x]: x ?? "", [v.y]: y ?? "" })
            }
            onChange={(n) => {
              const d = n - base;
              (many?.shift ?? set)({ [v.x]: clamp(shownX + d), [v.y]: clamp(shownY + d) });
            }}
          >
            {label}
          </ScrubLabel>
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-1 @[240px]:grid-cols-2">
            {axis("x", v.x, x)}
            {axis("y", v.y, y)}
          </div>
        </>
      )}
    </Field>
  );
}

// Position, scale and spawn: one row with x and y side by side. Scale is one number while it's uniform.
// Dragging the label moves x and y with the pointer, or grows both scales together; x and y scrub alone.
const OPTION =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌥" : "Alt";

function VectorField({ node, name }: { node: SceneNode; name: string }) {
  const v = VECTOR_PROPS[name]!;
  const { read, set, many } = usePropsBinding(node);
  const alt = useAltHeld();
  const fallback = name === "scale" ? 1 : 0;
  const x = Number(read(v.x) ?? fallback);
  const y = Number(read(v.y) ?? fallback);
  const isScale = name === "scale";
  const uniform = isScale && read("uniformScale") !== false;
  const reset = () => set({ [v.x]: fallback, [v.y]: fallback });
  const step = isScale ? 0.1 : undefined;
  const mixedX = !!many?.mixed(v.x);
  const mixedY = !!many?.mixed(v.y);
  const axis = (
    label: string,
    prop: string,
    value: number,
    mixed: boolean,
    onChange: (n: number) => void,
    id?: string,
  ) => (
    <div className="flex min-w-0 flex-1 items-center">
      {many && <AxisLabel label={label} step={step} shift={shiftOf(many, prop, value)} />}
      <NumberEdit
        id={id}
        aria-label={`${propLabel(name)} ${label}`}
        value={mixed ? null : value}
        defaultValue={mixed ? null : fallback}
        step={step}
        placeholder={mixed ? (many?.moved(prop) ?? MIXED) : undefined}
        resettable={false}
        lead={many ? undefined : label}
        checkpoint={store.timelineCheckpoint.bind(store)}
        onChange={(n) => {
          if (!mixed || n !== null) onChange(n ?? fallback);
        }}
      />
    </div>
  );
  const resetScale = alt && !uniform;
  const link = isScale && (
    <Hint
      label={
        uniform ? (
          "Uniform Scale"
        ) : alt ? (
          "Reset to (1, 1)"
        ) : (
          <span className="flex flex-col items-center">
            Non-Uniform Scale
            <span className="text-2xs opacity-70">{OPTION} Reset</span>
          </span>
        )
      }
      side="top"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label={
          resetScale
            ? "Reset to (1, 1)"
            : uniform
              ? "Scale X and Y Separately"
              : "Keep X and Y Scale the Same"
        }
        aria-pressed={resetScale ? undefined : uniform}
        className={ROW_BUTTON}
        onClick={(e) => {
          if (uniform) return set({ uniformScale: false });
          if (e.altKey) return reset();
          set({ uniformScale: true, [v.y]: x });
        }}
      >
        {resetScale ? <RiResetLeftLine /> : uniform ? <RiLinkM /> : <RiLinkUnlinkM />}
      </button>
    </Hint>
  );
  // Centering several would stack them.
  const center = name === "position" && !many && (
    <Hint
      label={
        alt ? (
          "Reset to (0, 0)"
        ) : (
          <span className="flex flex-col items-center">
            Center
            <span className="text-2xs opacity-70">{OPTION} Reset</span>
          </span>
        )
      }
      side="top"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label={alt ? "Reset to (0, 0)" : "Center"}
        className={ROW_BUTTON}
        onClick={(e) => {
          if (e.altKey) return set({ [v.x]: 0, [v.y]: 0 });
          const c = store.centerOf(node.id);
          set({ [v.x]: c.x, [v.y]: c.y });
        }}
      >
        {alt ? <RiResetLeftLine /> : <RiFocus3Line />}
      </button>
    </Hint>
  );
  return (
    <Field
      label={propLabel(name)}
      doc={v.doc}
      scrub
      value={mixedX || mixedY ? undefined : `${x}, ${y}`}
      onReset={reset}
      action={link || center}
    >
      {(id, label) =>
        uniform && many ? (
          <PropInput
            id={id}
            label={label}
            prop={{ name: v.x, kind: "number", default: 1, step: 0.1, doc: v.doc }}
            value={x}
            set={(n) => set({ [v.x]: n, [v.y]: n })}
            mixed={mixedX || mixedY}
            shift={{
              from: x,
              moved: many.moved(v.x),
              to: (n) => many.shift({ [v.x]: n, [v.y]: y + n - x }),
              save: () => many.save([v.x, v.y]),
            }}
          />
        ) : uniform ? (
          <NumberEdit
            id={id}
            label={label}
            value={x}
            defaultValue={1}
            step={0.1}
            checkpoint={store.timelineCheckpoint.bind(store)}
            onChange={(n) => set({ [v.x]: n ?? 1, [v.y]: n ?? 1 })}
          />
        ) : (
          <>
            <VectorScrubLabel
              x={x}
              y={y}
              mode={isScale ? "scale" : "move"}
              step={isScale ? 0.1 : 1}
              checkpoint={store.timelineCheckpoint.bind(store)}
              onChange={(nx, ny) => (many?.shift ?? set)({ [v.x]: nx, [v.y]: ny })}
            >
              {label}
            </VectorScrubLabel>
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-1 @[240px]:grid-cols-2">
              {axis("x", v.x, x, mixedX, (n) => set({ [v.x]: n }), id)}
              {axis("y", v.y, y, mixedY, (n) => set({ [v.y]: n }))}
            </div>
          </>
        )
      }
    </Field>
  );
}
