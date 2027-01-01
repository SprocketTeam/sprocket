import { RiProhibitedLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  ColorPicker,
  ColorPickerAlphaSlider,
  ColorPickerArea,
  ColorPickerContent,
  ColorPickerEyeDropper,
  ColorPickerFormatSelect,
  ColorPickerHueSlider,
  ColorPickerInput,
  ColorPickerSwatch,
  ColorPickerSwatches,
  ColorPickerTrigger,
} from "@sprocket/ui/chrome/color-picker";
import { Input } from "@sprocket/ui/chrome/input";
import { parseCssColor } from "@sprocket/ui/lib/css-color";
import * as React from "react";
import { projectColors } from "../project/projectColors.ts";
import { store } from "../project/store.ts";
import { Hint } from "./Hint.tsx";

// A diagonal line through an empty swatch, like design tools show "reset / no color"
const NONE =
  "linear-gradient(to top right, transparent calc(50% - 0.75px), var(--destructive) calc(50% - 0.75px) calc(50% + 0.75px), transparent calc(50% + 0.75px))";

// The list stays as it was when the picker opened, so it doesn't move while a color is dragged.
function ProjectColors() {
  const [colors] = React.useState(() => projectColors(store.state.project));
  return <ColorPickerSwatches label="Colors in this project" colors={colors} />;
}

export function ColorEdit({
  id,
  name,
  value,
  defaultValue,
  fallback,
  below,
  onChange,
}: {
  id: string;
  name: string;
  value: string;
  defaultValue: string;
  /** The color an empty value means, when the prop has no default of its own. */
  fallback?: string;
  /** Opens the picker under the swatch, for toolbars; otherwise it opens to the left. */
  below?: boolean;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const empty = value.trim() === "";
  const shown = draft ?? value;
  const invalid = shown.trim() !== "" && !parseCssColor(shown);
  const valid = !empty && !!parseCssColor(value);
  const canBeEmpty = defaultValue === "";
  // What an empty value stands for, shown muted like a placeholder; None only when there's nothing.
  const implied = defaultValue || fallback || "";
  const impliedColor = parseCssColor(implied);
  return (
    <div className="flex w-full items-center gap-1.5">
      <ColorPicker
        value={valid ? value : impliedColor ? implied : undefined}
        defaultValue={implied || "#ffffff"}
        valueFormat="hex"
        onValueChange={onChange}
      >
        <Hint label="Pick a color">
          <ColorPickerTrigger
            aria-label={`Pick ${name}`}
            render={<Button variant="outline" size="icon" className="p-1" />}
          >
            {empty && impliedColor ? (
              <span
                className="block size-full rounded-sm opacity-50 shadow-[inset_0_0_0_1px_var(--border)]"
                style={{ background: implied }}
              />
            ) : empty ? (
              <span
                className="block size-full rounded-sm shadow-[inset_0_0_0_1px_var(--border)]"
                style={{ background: NONE }}
              />
            ) : (
              <ColorPickerSwatch className="size-full" />
            )}
          </ColorPickerTrigger>
        </Hint>
        <ColorPickerContent
          side={below ? "bottom" : "left"}
          align="start"
          sideOffset={below ? 4 : 10}
        >
          <ColorPickerArea />
          <div className="flex items-center gap-2">
            <div className="flex flex-col gap-1.5">
              <ColorPickerEyeDropper size="icon-sm" />
              {canBeEmpty && (
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Reset"
                  tooltip="Reset"
                  disabledWhy={empty ? "It has no color" : undefined}
                  onClick={() => onChange("")}
                >
                  <RiProhibitedLine />
                </Button>
              )}
            </div>
            <div className="flex flex-1 flex-col gap-2.5">
              <ColorPickerHueSlider />
              <ColorPickerAlphaSlider />
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <ColorPickerFormatSelect />
            <ColorPickerInput />
          </div>
          <ProjectColors />
        </ColorPickerContent>
      </ColorPicker>
      <Input
        id={id}
        value={shown}
        aria-invalid={invalid || undefined}
        placeholder={implied || "None"}
        onChange={(e) => {
          const text = e.target.value;
          setDraft(text);
          if (text.trim() === "" || parseCssColor(text)) onChange(text);
        }}
        onBlur={() => setDraft(null)}
        className="w-full font-mono"
        spellCheck={false}
      />
    </div>
  );
}
