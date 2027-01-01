import { Checkbox } from "@sprocket/ui/chrome/checkbox";
import { LOW_PASS_MAX, LOW_PASS_MIN, type BusEffects } from "../../../project/busEffects.ts";
import { store } from "../../../project/store.ts";
import { NumberEdit } from "../../../ui/NumberEdit.tsx";
import { Field } from "./Field.tsx";

export function BusEffectFields({
  effects,
  onChange,
}: {
  effects: BusEffects;
  onChange: (change: BusEffects) => void;
}) {
  const checkpoint = store.timelineCheckpoint.bind(store);
  return (
    <>
      <Field
        label="lowPass"
        doc="Cuts sounds higher than this, in Hz. Empty is off."
        scrub
        value={effects.lowPass ?? ""}
        onReset={() => onChange({ lowPass: undefined })}
      >
        {(id, label) => (
          <NumberEdit
            id={id}
            label={label}
            value={effects.lowPass ?? null}
            defaultValue={null}
            placeholder="Off"
            min={LOW_PASS_MIN}
            max={LOW_PASS_MAX}
            step={50}
            checkpoint={checkpoint}
            onChange={(v) => onChange({ lowPass: v ?? undefined })}
          />
        )}
      </Field>
      <Field
        label="reverb"
        doc="Percent: how much it echoes, like in a big room. 0 is off."
        scrub
        value={effects.reverb ?? 0}
        onReset={() => onChange({ reverb: undefined })}
      >
        {(id, label) => (
          <NumberEdit
            id={id}
            label={label}
            value={effects.reverb ?? 0}
            defaultValue={0}
            min={0}
            max={100}
            checkpoint={checkpoint}
            onChange={(v) => onChange({ reverb: v || undefined })}
          />
        )}
      </Field>
      <Field
        label="compressor"
        doc="Makes loud sounds quieter, so many at once don't distort."
        value={!!effects.compressor}
        onReset={() => onChange({ compressor: undefined })}
      >
        {(id) => (
          <Checkbox
            id={id}
            checked={!!effects.compressor}
            onCheckedChange={(c) => onChange({ compressor: c === true || undefined })}
          />
        )}
      </Field>
    </>
  );
}
