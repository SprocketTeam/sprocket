import { ValueInput } from "@sprocket/ui/value-input";
import { collisionLayers, DEFAULT_LAYER, layerChoices } from "../../../project/layers.ts";
import { store, useStudio } from "../../../project/store.ts";
import { MIXED } from "./propInput.ts";

/** Picks one of the project's collision layers, or adds one. */
export function CollisionLayerEdit({
  id,
  value,
  mixed = false,
  onChange,
}: {
  id: string;
  value: string;
  mixed?: boolean;
  onChange: (value: string) => void;
}) {
  const settings = useStudio((s) => s.project.settings);
  const layers = collisionLayers(settings);
  return (
    <ValueInput
      id={id}
      value={value}
      options={layerChoices(layers)}
      accepts={(t) => t === ""}
      placeholder={mixed ? MIXED : DEFAULT_LAYER}
      onCommit={onChange}
      create={{
        label: (name) => `Add Layer "${name}"`,
        onCreate: (name) => {
          store.setProjectSetting("collisionLayers", [...layers, name]);
          onChange(name);
        },
      }}
      inputClassName="font-sans"
    />
  );
}
