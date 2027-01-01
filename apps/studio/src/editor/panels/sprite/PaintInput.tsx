import { RiClockwiseLine, RiDeleteBinLine, RiProhibitedLine } from "@remixicon/react";
import { useRef, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "@sprocket/ui/chrome/button";
import {
  ColorPicker,
  ColorPickerAlphaSlider,
  ColorPickerArea,
  ColorPickerEyeDropper,
  ColorPickerFormatSelect,
  ColorPickerHueSlider,
  ColorPickerInput,
} from "@sprocket/ui/chrome/color-picker";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@sprocket/ui/chrome/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "@sprocket/ui/chrome/popover";
import { Tabs, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { parseCssColor } from "@sprocket/ui/lib/css-color";
import { hexOf, rgbaOf } from "../../../project/paint.ts";
import { colorAt, gradientCss, type Gradient } from "../../../project/vector.ts";
// import { Hint } from "../../../ui/Hint.tsx";
import { IconLabel } from "../../../ui/IconLabel.tsx";
import { NumberEdit } from "../../../ui/NumberEdit.tsx";
import { useCheckerStyle } from "./checkerStyle.ts";

export interface FillValue {
  /** A color, or "" for none. */
  fill: string;
  gradient?: Gradient;
}

type FillKind = "solid" | "linear" | "radial";

const hex = (color: string, fallback: string) => {
  const parsed = parseCssColor(color);
  return parsed ? hexOf(rgbaOf(parsed)) : fallback;
};

// A diagonal line through an empty swatch: no color.
const NONE =
  "linear-gradient(to top right, transparent calc(50% - 0.75px), var(--destructive) calc(50% - 0.75px) calc(50% + 0.75px), transparent calc(50% + 0.75px))";

/**
 * One color input with its swatch inside: the swatch opens the picker, with Solid, Linear, and
 * Radial tabs when `gradients` is on. A gradient shows its kind in the field.
 */
export function PaintInput({
  id,
  name,
  value,
  gradients,
  canBeEmpty = true,
  onChange,
}: {
  id: string;
  name: string;
  value: FillValue;
  gradients?: boolean;
  canBeEmpty?: boolean;
  /** `final` is false while a stop is dragged, so only its drop saves. */
  onChange: (next: FillValue, final: boolean) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const g = value.gradient;
  const kind: FillKind = g?.kind ?? "solid";
  const setKind = (next: FillKind) => {
    if (next === kind) return;
    if (next === "solid") return onChange({ fill: g?.stops[0]?.color ?? value.fill }, true);
    const stops = g?.stops ?? [
      { offset: 0, color: hex(value.fill, "#000000") },
      { offset: 1, color: "#ffffff" },
    ];
    onChange(
      {
        fill: value.fill || stops[0]!.color,
        gradient: { kind: next, angle: g?.angle ?? 90, stops },
      },
      true,
    );
  };
  const shown = draft ?? value.fill;
  const invalid = shown.trim() !== "" && !parseCssColor(shown);
  const swatch = g
    ? gradientCss(g)
    : value.fill.trim() && parseCssColor(value.fill)
      ? value.fill
      : NONE;
  const solid = (
    <ColorPicker
      inline
      value={parseCssColor(value.fill) ? value.fill : undefined}
      defaultValue="#ffffff"
      valueFormat="hex"
      onValueChange={(fill) => onChange({ fill }, true)}
    >
      <div className="flex flex-col gap-2.5">
        <ColorPickerArea />
        <div className="flex items-center gap-2">
          <div className="flex flex-col gap-1.5">
            <ColorPickerEyeDropper size="icon-sm" />
            {canBeEmpty && (
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="No Color"
                tooltip="No Color"
                disabledWhy={!value.fill.trim() ? "It has no color" : undefined}
                onClick={() => onChange({ fill: "" }, true)}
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
      </div>
    </ColorPicker>
  );
  return (
    <InputGroup className="h-7 min-w-0 flex-1">
      <InputGroupAddon align="inline-start" className="py-0 pl-0.5">
        <Popover>
          {/*<Hint label={g ? "Edit Gradient" : "Pick a Color"}>*/}
          <PopoverTrigger
            render={<InputGroupButton size="icon-xs" aria-label={`Pick ${name}`} className="p-1" />}
          >
            <span
              className="block size-full rounded-sm shadow-[inset_0_0_0_1px_var(--border)]"
              style={{ background: swatch }}
            />
          </PopoverTrigger>
          {/*</Hint>*/}
          <PopoverContent align="start" className="flex w-64 flex-col gap-3 p-3 text-xs">
            {gradients && (
              <Tabs value={kind} onValueChange={(v) => setKind(v as FillKind)}>
                <TabsList variant="segmented" className="w-full">
                  <TabsTrigger value="solid">Solid</TabsTrigger>
                  <TabsTrigger value="linear">Linear</TabsTrigger>
                  <TabsTrigger value="radial">Radial</TabsTrigger>
                </TabsList>
              </Tabs>
            )}
            {g ? (
              <GradientEdit
                gradient={g}
                onChange={(next, final) => onChange({ fill: value.fill, gradient: next }, final)}
              />
            ) : (
              solid
            )}
          </PopoverContent>
        </Popover>
      </InputGroupAddon>
      {g ? (
        <InputGroupInput
          id={id}
          readOnly
          value={g.kind === "linear" ? "Linear Gradient" : "Radial Gradient"}
          className="cursor-default font-sans"
        />
      ) : (
        <InputGroupInput
          id={id}
          value={shown}
          aria-label={name}
          aria-invalid={invalid || undefined}
          placeholder="None"
          spellCheck={false}
          className="font-mono"
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            if ((canBeEmpty && text.trim() === "") || parseCssColor(text))
              onChange({ fill: text }, true);
          }}
          onBlur={() => setDraft(null)}
        />
      )}
    </InputGroup>
  );
}

function GradientEdit({
  gradient,
  onChange,
}: {
  gradient: Gradient;
  onChange: (next: Gradient, final: boolean) => void;
}) {
  const [picked, setPicked] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  const dragging = useRef<number | null>(null);
  const checker = useCheckerStyle();
  const stops = gradient.stops;
  const index = Math.min(picked, stops.length - 1);
  const stop = stops[index]!;

  const offsetAt = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  };
  // Stops stay sorted; the one being changed is followed to its new place.
  const withStops = (
    next: { offset: number; color: string }[],
    focus: { offset: number; color: string },
    final: boolean,
  ) => {
    const sorted = [...next].sort((a, b) => a.offset - b.offset);
    setPicked(sorted.indexOf(focus));
    onChange({ ...gradient, stops: sorted }, final);
  };
  const changeStop = (patch: Partial<{ offset: number; color: string }>, final = true) => {
    const updated = { ...stop, ...patch };
    withStops(
      stops.map((s, i) => (i === index ? updated : s)),
      updated,
      final,
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        ref={bar}
        className="relative h-6 cursor-copy rounded-md shadow-[inset_0_0_0_1px_var(--border)]"
        style={checker}
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest("[data-stop]")) return;
          const offset = Math.round(offsetAt(e.clientX) * 1000) / 1000;
          const added = { offset, color: colorAt(gradient, offset) };
          withStops([...stops, added], added, true);
        }}
      >
        <div
          className="absolute inset-0 rounded-md"
          style={{ background: gradientCss({ ...gradient, kind: "linear" }, 0) }}
        />
        {stops.map((s, i) => (
          <button
            key={i}
            type="button"
            data-stop
            aria-label={`Stop at ${Math.round(s.offset * 100)}%`}
            aria-pressed={i === index}
            className={cn(
              "absolute top-1/2 size-4 -translate-1/2 cursor-ew-resize rounded-sm border-2 border-background shadow-sm ring-1 ring-fg/30 outline-none focus-visible:ring-ring",
              i === index && "ring-2 ring-fg",
            )}
            style={{ left: `${s.offset * 100}%`, background: s.color }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setPicked(i);
              dragging.current = s.offset;
            }}
            onPointerMove={(e) => {
              if (dragging.current === null || i !== index) return;
              changeStop({ offset: Math.round(offsetAt(e.clientX) * 1000) / 1000 }, false);
            }}
            onPointerUp={() => {
              if (dragging.current === null) return;
              const moved = dragging.current !== stop.offset;
              dragging.current = null;
              if (moved) changeStop({}, true);
            }}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 0.1 : 0.01;
              if (e.key === "ArrowLeft") changeStop({ offset: Math.max(0, stop.offset - step) });
              else if (e.key === "ArrowRight")
                changeStop({ offset: Math.min(1, stop.offset + step) });
              else if ((e.key === "Delete" || e.key === "Backspace") && stops.length > 2)
                onChange({ ...gradient, stops: stops.filter((_, j) => j !== index) }, true);
              else return;
              e.preventDefault();
              e.stopPropagation();
            }}
          />
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        <div className="min-w-0 flex-1">
          <PaintInput
            id="gradient-stop"
            name="stop color"
            value={{ fill: stop.color }}
            canBeEmpty={false}
            onChange={({ fill }) => {
              const parsed = parseCssColor(fill);
              if (parsed) changeStop({ color: hexOf(rgbaOf(parsed)) });
            }}
          />
        </div>
        <div className="w-20 shrink-0">
          <NumberEdit
            lead="%"
            aria-label="Stop Position"
            value={Math.round(stop.offset * 1000) / 10}
            defaultValue={null}
            resettable={false}
            min={0}
            max={100}
            onChange={(v) => changeStop({ offset: Math.min(1, Math.max(0, (v ?? 0) / 100)) })}
          />
        </div>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Delete Stop"
          tooltip="Delete Stop"
          disabledWhy={stops.length <= 2 ? "A gradient needs two stops." : undefined}
          onClick={() => {
            onChange({ ...gradient, stops: stops.filter((_, j) => j !== index) }, true);
            setPicked(Math.max(0, index - 1));
          }}
        >
          <RiDeleteBinLine />
        </Button>
      </div>
      {gradient.kind === "linear" && (
        <div className="w-32">
          <NumberEdit
            label={<IconLabel label="Angle" icon={<RiClockwiseLine />} />}
            aria-label="Angle"
            value={gradient.angle}
            defaultValue={90}
            min={-360}
            max={360}
            onChange={(v) => onChange({ ...gradient, angle: v ?? 90 }, true)}
          />
        </div>
      )}
    </div>
  );
}
