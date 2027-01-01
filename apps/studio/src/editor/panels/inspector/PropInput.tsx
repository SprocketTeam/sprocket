import { useContext } from "react";
import { ImagePropEdit } from "../../../ui/ImagePropEdit.tsx";
import { FontPropEdit } from "../../../ui/FontPropEdit.tsx";
import { IconPropEdit } from "../../../ui/IconPropEdit.tsx";
import { SoundPropEdit } from "../../../ui/SoundPropEdit.tsx";
import { Checkbox } from "@sprocket/ui/chrome/checkbox";
import { Input } from "@sprocket/ui/chrome/input";
import { Textarea } from "@sprocket/ui/chrome/textarea";
import { ValueInput } from "@sprocket/ui/value-input";
import { NumberEdit, ScrubLabel } from "../../../ui/NumberEdit.tsx";
import { ColorEdit } from "../../../ui/ColorEdit.tsx";
import { isLength } from "../../../project/style.ts";
import type { PropSpec, PropValue } from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { layerChoices, projectLayers } from "../../../project/layers.ts";
import { MIXED, type Shift } from "./propInput.ts";
import { CollisionLayerEdit } from "./CollisionLayerEdit.tsx";
import { ArrayRow } from "./ArrayPage.tsx";
import { asItems, itemCount, OpenArrayPage } from "./arrayPage.ts";

const numberOrNull = (v: PropValue) => (typeof v === "number" ? v : null);

// A length scrubs its number and keeps its unit; a keyword like auto scrubs from 0px.
function lengthParts(value: PropValue) {
  const m = /^(-?\d+(?:\.\d+)?)([a-z%]*)$/.exec(String(value).trim());
  return m ? { n: Number(m[1]), unit: m[2]! } : { n: 0, unit: "" };
}

// The label cell scrubs the number, the input cell holds the combobox.
function withScrub(
  label: React.ReactNode,
  input: React.ReactNode,
  /** Without one the label only names the row. */
  scrub?: {
    value: number;
    step?: number;
    min?: number;
    max?: number;
    onChange: (n: number) => void;
    /** Runs as the drag starts; what it gives back is what Escape does. */
    save: () => () => void;
  },
) {
  if (!label) return input;
  return (
    <>
      {scrub ? (
        <ScrubLabel
          value={scrub.value}
          step={scrub.step}
          min={scrub.min}
          max={scrub.max}
          checkpoint={store.timelineCheckpoint.bind(store)}
          save={scrub.save}
          onChange={scrub.onChange}
        >
          {label}
        </ScrubLabel>
      ) : (
        <div data-scrub-label="" className="flex min-w-0 items-stretch">
          {label}
        </div>
      )}
      <div className="flex min-w-0 items-center gap-1">{input}</div>
    </>
  );
}

export function PropInput({
  id,
  prop,
  value,
  set,
  trailing,
  label,
  mixed = false,
  shift,
}: {
  id: string;
  prop: PropSpec;
  value: PropValue;
  set: (value: PropValue) => void;
  label?: React.ReactNode;
  trailing?: React.ReactNode;
  /** The nodes it edits differ here; `value` is then the first one's. */
  mixed?: boolean;
  shift?: Shift;
}) {
  const text = mixed ? "" : String(value);
  const openArray = useContext(OpenArrayPage);
  switch (prop.kind) {
    case "text":
      if (prop.image)
        return <ImagePropEdit id={id} value={text} assetsOnly={prop.assetsOnly} onChange={set} />;
      if (prop.sound) return <SoundPropEdit id={id} value={text} onChange={set} />;
      if (prop.font) return <FontPropEdit id={id} value={text} onChange={set} />;
      if (prop.icon) return <IconPropEdit id={id} value={text} onChange={set} />;
      if (prop.layer) return <LayerEdit id={id} value={text} mixed={mixed} onChange={set} />;
      if (prop.collisionLayer)
        return <CollisionLayerEdit id={id} value={text} mixed={mixed} onChange={set} />;
      return prop.multiline ? (
        <Textarea
          id={id}
          rows={2}
          className="min-h-0 w-full"
          placeholder={mixed ? MIXED : undefined}
          value={text}
          onChange={(e) => set(e.target.value)}
        />
      ) : (
        <Input
          id={id}
          className="w-full"
          placeholder={mixed ? MIXED : undefined}
          value={text}
          onChange={(e) => set(e.target.value)}
        />
      );
    case "length": {
      const { n, unit } = lengthParts(value);
      return withScrub(
        label,
        <ValueInput
          id={id}
          value={text}
          options={prop.keywords}
          placeholder={mixed ? MIXED : prop.default}
          accepts={(t) => t !== "" && isLength(t)}
          invalidMessage={`Use a number of pixels, a %, or ${prop.keywords.join(", ")}`}
          live
          onCommit={set}
        />,
        mixed
          ? undefined
          : {
              value: n,
              onChange: (next) => set(`${next}${unit}`),
              save: () => () => set(value),
            },
      );
    }
    case "number":
      if (prop.keywords?.length)
        return withScrub(
          label,
          <ValueInput
            id={id}
            value={text}
            options={prop.keywords}
            placeholder={mixed ? MIXED : String(prop.default)}
            accepts={(t) => t !== "" && Number.isFinite(Number(t))}
            live
            onCommit={(t) => set(prop.keywords!.includes(t) ? t : clampTo(prop, Number(t)))}
            onStep={(dir, fast) => {
              const from = typeof value === "number" ? value : 0;
              const next = from + dir * (fast ? 10 : 1) * (prop.step ?? 1);
              set(clampTo(prop, Math.round(next * 1e6) / 1e6));
            }}
          />,
          mixed
            ? undefined
            : {
                value: typeof value === "number" ? value : 0,
                step: prop.step,
                min: prop.min,
                max: prop.max,
                onChange: set,
                save: () => () => set(value),
              },
        );
      const number = (
        <NumberEdit
          id={id}
          min={prop.min}
          max={prop.max}
          step={prop.step}
          trailing={trailing}
          label={shift ? undefined : label}
          checkpoint={store.timelineCheckpoint.bind(store)}
          value={mixed ? null : prop.optional ? numberOrNull(value) : Number(value)}
          defaultValue={
            mixed || (prop.optional && typeof prop.default !== "number")
              ? null
              : Number(prop.default)
          }
          placeholder={mixed ? (shift?.moved ?? MIXED) : prop.placeholder}
          resettable={!mixed}
          onChange={(v) => {
            if (!mixed || v !== null) set(v ?? "");
          }}
        />
      );
      return shift
        ? withScrub(label, number, {
            value: shift.from,
            step: prop.step,
            min: prop.min,
            max: prop.max,
            onChange: shift.to,
            save: shift.save,
          })
        : number;
    case "color":
      return (
        <ColorEdit
          id={id}
          name={prop.name}
          value={text}
          defaultValue={mixed ? "" : prop.default}
          fallback={mixed ? MIXED : prop.placeholder}
          onChange={set}
        />
      );
    case "boolean":
      return (
        <Checkbox
          id={id}
          checked={mixed ? "indeterminate" : Boolean(value)}
          onCheckedChange={set}
        />
      );
    case "sounds":
      if (openArray)
        return <ArrayRow id={id} prop={prop.name} count={asItems(value).length} open={openArray} />;
      return <span className="text-xs text-muted-fg">{itemCount(asItems(value).length)}</span>;
    case "list":
    case "scenes":
      if (openArray)
        return <ArrayRow id={id} prop={prop.name} count={asItems(value).length} open={openArray} />;
      return (
        <Textarea
          id={id}
          rows={3}
          aria-description="One item per line"
          className="min-h-0 w-full"
          value={(Array.isArray(value) ? value : []).join("\n")}
          onChange={(e) => set(e.target.value === "" ? [] : e.target.value.split("\n"))}
        />
      );
    case "choice":
      return (
        <ValueInput
          id={id}
          value={text}
          options={prop.options}
          placeholder={mixed ? MIXED : undefined}
          onCommit={set}
          inputClassName="font-sans"
        />
      );
  }
}

function LayerEdit({
  id,
  value,
  mixed,
  onChange,
}: {
  id: string;
  value: string;
  mixed: boolean;
  onChange: (value: string) => void;
}) {
  const settings = useStudio((s) => s.project.settings);
  return (
    <ValueInput
      id={id}
      value={value}
      options={layerChoices(projectLayers(settings))}
      accepts={(t) => t === ""}
      placeholder={mixed ? MIXED : "Same as parent"}
      onCommit={onChange}
      create={{
        label: (name) => `Add Layer "${name}"`,
        onCreate: (name) => {
          store.setProjectSetting("layers", [...projectLayers(settings), name]);
          onChange(name);
        },
      }}
      inputClassName="font-sans"
    />
  );
}

const clampTo = (prop: { min?: number; max?: number }, n: number) =>
  Math.min(prop.max ?? Infinity, Math.max(prop.min ?? -Infinity, n));
