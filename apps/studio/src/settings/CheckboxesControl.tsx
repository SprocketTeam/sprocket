import { Checkbox } from "@sprocket/ui/chrome/checkbox";
import { setSetting, useSetting } from "../settings.ts";
import type { SETTINGS } from "./schema.ts";

type FlagsKey = "canvas.minimap" | "browser.preventZoom";

export function checkboxesControl<K extends FlagsKey>(
  key: K,
  options: { key: keyof (typeof SETTINGS)[K]["default"] & string; label: string }[],
) {
  return function CheckboxesControl({ id }: { id: string }) {
    const value = useSetting(key) as Record<string, boolean>;
    return (
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-fg">
        {options.map((option) => (
          <label
            key={option.key}
            htmlFor={`${id}-${option.key}`}
            className="flex items-center gap-2"
          >
            <Checkbox
              id={`${id}-${option.key}`}
              checked={value[option.key]}
              onCheckedChange={(checked) =>
                setSetting(key, { ...value, [option.key]: checked } as never)
              }
            />
            {option.label}
          </label>
        ))}
      </div>
    );
  };
}
