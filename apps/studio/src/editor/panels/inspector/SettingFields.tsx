import { type PropSpec, type PropValue } from "../../../project/model.ts";
import { Field } from "./Field.tsx";
import { PropInput } from "./PropInput.tsx";
import { scrubbable } from "./propInput.ts";

export function SettingField({
  prop,
  value,
  set,
}: {
  prop: PropSpec;
  value: PropValue | undefined;
  set: (value: PropValue) => void;
}) {
  return (
    <Field
      label={prop.name}
      doc={prop.doc}
      scrub={scrubbable(prop)}
      value={value ?? prop.default}
      onReset={() => set(prop.default)}
    >
      {(id, name) => (
        <PropInput id={id} label={name} prop={prop} value={value ?? prop.default} set={set} />
      )}
    </Field>
  );
}
