import {
  RiBlurOffLine,
  RiBold,
  RiContrastDrop2Line,
  RiFontSize,
  RiItalic,
  RiLineHeight,
} from "@remixicon/react";
import { Slider } from "@sprocket/ui/chrome/slider";
import { Switch } from "@sprocket/ui/chrome/switch";
import { ToolbarButton, ToolbarItem } from "@sprocket/ui/chrome/toolbar";
import { ValueInput } from "@sprocket/ui/value-input";
import { FONTS } from "../../../project/vector.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { IconLabel } from "../../../ui/IconLabel.tsx";
import { NumberEdit } from "../../../ui/NumberEdit.tsx";
import { PaintInput } from "./PaintInput.tsx";
import { SliderValue } from "./SliderValue.tsx";
import type { BitmapStyle, BitmapTool } from "./toolStyles.ts";

const SIZED: BitmapTool[] = ["brush", "eraser", "line", "rectangle", "ellipse"];

/** The settings of a painting tool. */
export function BitmapOptions({
  tool,
  style,
  setStyle,
}: {
  tool: BitmapTool;
  style: BitmapStyle;
  setStyle: (patch: Partial<BitmapStyle>) => void;
}) {
  const sized = SIZED.includes(tool);
  const shape = tool === "rectangle" || tool === "ellipse";
  return (
    <>
      {tool !== "eraser" && (
        <div className="w-40 shrink-0">
          <PaintInput
            id="paint-color"
            name="color"
            value={{ fill: style.color }}
            canBeEmpty={false}
            onChange={({ fill }) => setStyle({ color: fill })}
          />
        </div>
      )}
      {sized && (
        <div className="flex shrink-0 items-center gap-1.5 text-muted-fg">
          <IconLabel label="Brush Size" icon={<RiLineHeight />} />
          <Slider
            aria-label="Brush Size"
            className="w-24!"
            min={1}
            max={64}
            value={[style.size]}
            onValueChange={(v) => setStyle({ size: Array.isArray(v) ? (v[0] ?? 1) : v })}
          />
          <SliderValue
            label="Brush Size"
            value={style.size}
            unit="px"
            min={1}
            max={64}
            onChange={(size) => setStyle({ size })}
          />
        </div>
      )}
      {shape && (
        <label className="flex shrink-0 items-center gap-1.5 text-muted-fg">
          <IconLabel label="Filled" icon={<RiContrastDrop2Line />} />
          <ToolbarItem
            render={
              <Switch checked={style.filled} onCheckedChange={(filled) => setStyle({ filled })} />
            }
          />
        </label>
      )}
      {tool === "fill" && (
        <>
          <div className="flex shrink-0 items-center gap-1.5 text-muted-fg">
            Tolerance
            <Slider
              aria-label="Tolerance"
              className="w-20!"
              min={0}
              max={100}
              value={[style.tolerance]}
              onValueChange={(v) => setStyle({ tolerance: Array.isArray(v) ? (v[0] ?? 0) : v })}
            />
            <SliderValue
              label="Tolerance"
              value={style.tolerance}
              unit="%"
              min={0}
              max={100}
              onChange={(tolerance) => setStyle({ tolerance })}
            />
          </div>
          <label className="flex shrink-0 items-center gap-1.5 text-muted-fg">
            Contiguous
            <ToolbarItem
              render={
                <Switch
                  checked={style.contiguous}
                  onCheckedChange={(contiguous) => setStyle({ contiguous })}
                />
              }
            />
          </label>
          <label className="flex shrink-0 items-center gap-1.5 text-muted-fg">
            Antialias
            <ToolbarItem
              render={
                <Switch
                  checked={style.antialias}
                  onCheckedChange={(antialias) => setStyle({ antialias })}
                />
              }
            />
          </label>
          <label className="flex shrink-0 items-center gap-1.5 text-muted-fg">
            All Layers
            <ToolbarItem
              render={
                <Switch
                  checked={style.sampleAll}
                  onCheckedChange={(sampleAll) => setStyle({ sampleAll })}
                />
              }
            />
          </label>
        </>
      )}
      {tool === "text" && (
        <>
          <div className="w-32 shrink-0">
            <ValueInput
              aria-label="Font"
              value={style.font}
              options={FONTS}
              onCommit={(f) => {
                const font = FONTS.find((x) => x === f);
                if (font) setStyle({ font });
              }}
              inputClassName="font-sans"
            />
          </div>
          <div className="flex w-32 shrink-0 items-center gap-1.5">
            <NumberEdit
              label={<IconLabel label="Font Size" icon={<RiFontSize />} />}
              aria-label="Font Size"
              value={style.fontSize}
              defaultValue={12}
              min={4}
              max={256}
              onChange={(v) => setStyle({ fontSize: v ?? 12 })}
            />
          </div>
          <div className="flex shrink-0 items-center">
            <Hint label="Bold">
              <ToolbarButton
                size="icon-sm"
                variant={style.bold ? "secondary" : "ghost"}
                aria-label="Bold"
                aria-pressed={style.bold}
                onClick={() => setStyle({ bold: !style.bold })}
              >
                <RiBold />
              </ToolbarButton>
            </Hint>
            <Hint label="Italic">
              <ToolbarButton
                size="icon-sm"
                variant={style.italic ? "secondary" : "ghost"}
                aria-label="Italic"
                aria-pressed={style.italic}
                onClick={() => setStyle({ italic: !style.italic })}
              >
                <RiItalic />
              </ToolbarButton>
            </Hint>
          </div>
          <label className="flex shrink-0 items-center gap-1.5 text-muted-fg">
            <IconLabel label="Sharp Pixels" icon={<RiBlurOffLine />} />
            <ToolbarItem
              render={
                <Switch checked={style.sharp} onCheckedChange={(sharp) => setStyle({ sharp })} />
              }
            />
          </label>
        </>
      )}
    </>
  );
}
