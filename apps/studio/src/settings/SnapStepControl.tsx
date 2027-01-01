import { NumberEdit } from "../ui/NumberEdit.tsx";
import type { ControlProps } from "../editor/panels/settings/settingsTypes.ts";
import { settingDefault } from "../settings.ts";

export function SnapStepControl({ id, value, set }: ControlProps) {
  const step = Number(value);
  const usual = settingDefault("scene.snapStep");
  return (
    <div className="mt-2 w-28">
      <NumberEdit
        id={id}
        aria-label="Grid Size"
        value={step}
        defaultValue={usual}
        min={1}
        max={1000}
        step={1}
        onChange={(v) => set(String(Math.max(1, v ?? usual)))}
      />
    </div>
  );
}
