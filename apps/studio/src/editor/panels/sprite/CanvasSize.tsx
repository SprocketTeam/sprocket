import { RiArtboardLine } from "@remixicon/react";
import { IconLabel } from "../../../ui/IconLabel.tsx";
import { NumberEdit } from "../../../ui/NumberEdit.tsx";

/** The picture's width and height; growing it adds empty space on the right and bottom. */
export function CanvasSize({
  width,
  height,
  max,
  onChange,
}: {
  width: number;
  height: number;
  max: number;
  onChange: (width: number, height: number) => void;
}) {
  const clamp = (n: number | null, fallback: number) =>
    Math.max(1, Math.min(max, Math.round(n ?? fallback)));
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <IconLabel label="Canvas Size" icon={<RiArtboardLine />} />
      <div className="w-24">
        <NumberEdit
          lead="width"
          aria-label="Canvas Width"
          value={width}
          defaultValue={width}
          resettable={false}
          min={1}
          max={max}
          onChange={(v) => onChange(clamp(v, width), height)}
        />
      </div>
      <div className="w-24">
        <NumberEdit
          lead="height"
          aria-label="Canvas Height"
          value={height}
          defaultValue={height}
          resettable={false}
          min={1}
          max={max}
          onChange={(v) => onChange(width, clamp(v, height))}
        />
      </div>
    </div>
  );
}
