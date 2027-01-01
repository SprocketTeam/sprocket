import {
  RiBold,
  RiClockwiseLine,
  RiContrastDrop2Line,
  RiFontSize,
  RiItalic,
  RiLineHeight,
  RiLoopLeftLine,
  RiRoundedCorner,
  RiShapeLine,
} from "@remixicon/react";
import { Switch } from "@sprocket/ui/chrome/switch";
import { ToolbarButton, ToolbarItem } from "@sprocket/ui/chrome/toolbar";
import { ValueInput } from "@sprocket/ui/value-input";
import { FONTS, STROKE_ALIGNS, type Shape, type StrokeAlign } from "../../../project/vector.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { IconLabel } from "../../../ui/IconLabel.tsx";
import { NumberEdit } from "../../../ui/NumberEdit.tsx";
import { PaintInput, type FillValue } from "./PaintInput.tsx";
import type { VectorStyle } from "./toolStyles.ts";

const ALIGN_LABELS: Record<StrokeAlign, string> = {
  inside: "Inside",
  center: "Center",
  outside: "Outside",
};

/** The settings of a drawing tool, or of the picked shapes. */
export function VectorOptions({
  shown,
  showsFill,
  showsStroke,
  showsAlign,
  showsRadius,
  showsText,
  one,
  setStyle,
  update,
}: {
  shown: VectorStyle;
  showsFill: boolean;
  showsStroke: boolean;
  showsAlign: boolean;
  showsRadius: boolean;
  showsText: boolean;
  /** The one shape picked with Select, for what only a shape has. */
  one: Shape | undefined;
  setStyle: (patch: Partial<VectorStyle>, commit?: boolean) => void;
  update: (patch: (shape: Shape) => Shape) => void;
}) {
  const text = one?.kind === "text" ? one : undefined;
  return (
    <>
      {showsFill && (
        <div className="flex w-44 shrink-0 items-center gap-1.5 text-muted-fg">
          <IconLabel label="Fill" icon={<RiContrastDrop2Line />} />
          <PaintInput
            id="vector-fill"
            name="fill"
            gradients
            value={{ fill: shown.fill, gradient: shown.gradient }}
            onChange={(next: FillValue, final) =>
              setStyle({ fill: next.fill, gradient: next.gradient }, final)
            }
          />
        </div>
      )}
      {showsStroke && (
        <>
          <div className="flex w-40 shrink-0 items-center gap-1.5 text-muted-fg">
            <IconLabel label="Outline" icon={<RiShapeLine />} />
            <PaintInput
              id="vector-stroke"
              name="outline"
              value={{ fill: shown.stroke }}
              onChange={({ fill }) => setStyle({ stroke: fill })}
            />
          </div>
          <div className="flex w-32 shrink-0 items-center gap-1.5">
            <NumberEdit
              label={<IconLabel label="Outline Width" icon={<RiLineHeight />} />}
              aria-label="Outline Width"
              value={shown.strokeWidth}
              defaultValue={2}
              min={0}
              max={512}
              step={0.5}
              onChange={(v) => setStyle({ strokeWidth: v ?? 0 })}
            />
          </div>
          {showsAlign && (
            <div className="w-28 shrink-0">
              <ValueInput
                aria-label="Outline Position"
                value={ALIGN_LABELS[shown.strokeAlign]}
                options={STROKE_ALIGNS.map((a) => ALIGN_LABELS[a])}
                onCommit={(label) => {
                  const found = STROKE_ALIGNS.find((a) => ALIGN_LABELS[a] === label);
                  if (found) setStyle({ strokeAlign: found });
                }}
                inputClassName="font-sans"
              />
            </div>
          )}
        </>
      )}
      {showsRadius && (
        <div className="flex w-32 shrink-0 items-center gap-1.5">
          <NumberEdit
            label={<IconLabel label="Corner Radius" icon={<RiRoundedCorner />} />}
            aria-label="Corner Radius"
            value={shown.radius}
            defaultValue={0}
            min={0}
            onChange={(v) => setStyle({ radius: v ?? 0 })}
          />
        </div>
      )}
      {one?.kind === "path" && (
        <label className="flex shrink-0 items-center gap-1.5 text-muted-fg">
          <IconLabel label="Closed" icon={<RiLoopLeftLine />} />
          <ToolbarItem
            render={
              <Switch
                checked={one.closed}
                onCheckedChange={(on) =>
                  update((s) => (s.kind === "path" ? { ...s, closed: on } : s))
                }
              />
            }
          />
        </label>
      )}
      {one && (
        <div className="flex w-32 shrink-0 items-center gap-1.5">
          <NumberEdit
            label={<IconLabel label="Angle" icon={<RiClockwiseLine />} />}
            aria-label="Angle"
            value={one.rotation}
            defaultValue={0}
            min={-360}
            max={360}
            onChange={(v) => update((s) => ({ ...s, rotation: v ?? 0 }))}
          />
        </div>
      )}
      {showsText && (
        <>
          <div className="w-32 shrink-0">
            <ValueInput
              aria-label="Font"
              value={shown.font}
              options={FONTS}
              onCommit={(f) => {
                const next = FONTS.find((x) => x === f);
                if (next) setStyle({ font: next });
              }}
              inputClassName="font-sans"
            />
          </div>
          <div className="flex w-32 shrink-0 items-center gap-1.5">
            <NumberEdit
              label={<IconLabel label="Font Size" icon={<RiFontSize />} />}
              aria-label="Font Size"
              value={shown.fontSize}
              defaultValue={16}
              min={1}
              max={1024}
              onChange={(v) => setStyle({ fontSize: v ?? 16 })}
            />
          </div>
          {text && (
            <div className="flex shrink-0 items-center">
              <Hint label="Bold">
                <ToolbarButton
                  size="icon-sm"
                  variant={text.bold ? "secondary" : "ghost"}
                  aria-label="Bold"
                  aria-pressed={text.bold}
                  onClick={() => update((s) => (s.kind === "text" ? { ...s, bold: !s.bold } : s))}
                >
                  <RiBold />
                </ToolbarButton>
              </Hint>
              <Hint label="Italic">
                <ToolbarButton
                  size="icon-sm"
                  variant={text.italic ? "secondary" : "ghost"}
                  aria-label="Italic"
                  aria-pressed={text.italic}
                  onClick={() =>
                    update((s) => (s.kind === "text" ? { ...s, italic: !s.italic } : s))
                  }
                >
                  <RiItalic />
                </ToolbarButton>
              </Hint>
            </div>
          )}
        </>
      )}
    </>
  );
}
