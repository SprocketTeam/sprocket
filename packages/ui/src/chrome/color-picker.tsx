// Based on Dice UI's color-picker (https://diceui.com/docs/components/color-picker), reworked:
// HSV is the one source of truth (hue survives black/white/gray), one store update per change,
// a stable store so pointer handlers never re-bind, typed text that commits only when it parses,
// and a keyboard-operable area.
import { createArea } from "@ui-sdk/core";
import { Listbox, ListboxItem } from "@ui-sdk/react/listbox";
import {
  Slider as SliderRoot,
  SliderControl,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/react/slider";
import { RiDropperLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import * as React from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { parseCssColor, type Rgba } from "@sprocket/ui/lib/css-color";
import { Input } from "@sprocket/ui/chrome/input";
import { Popover, PopoverContent, PopoverTrigger } from "@sprocket/ui/chrome/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";

const colorFormats = ["hex", "rgb", "hsl", "hsb"] as const;
type ColorFormat = (typeof colorFormats)[number];

interface Hsva {
  h: number;
  s: number;
  v: number;
  a: number;
}

declare global {
  interface Window {
    EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
  }
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const hex2 = (n: number) =>
  Math.round(clamp(n, 0, 255))
    .toString(16)
    .padStart(2, "0");

function hsvToRgb({ h, s, v, a }: Hsva): Rgba {
  const sat = s / 100;
  const val = v / 100;
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return (val - val * sat * Math.max(0, Math.min(k, 4 - k, 1))) * 255;
  };
  return { r: f(5), g: f(3), b: f(1), a };
}

function rgbToHsv({ r, g, b, a }: Rgba, hue = 0): Hsva {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const d = max - Math.min(rn, gn, bn);
  let h = hue;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + 6) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }
  return { h, s: max === 0 ? 0 : (d / max) * 100, v: max * 100, a };
}

function rgbToHsl({ r, g, b }: Rgba) {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { h: rgbToHsv({ r, g, b, a: 1 }).h, s: s * 100, l: l * 100 };
}

function hslToRgb(h: number, s: number, l: number, a: number): Rgba {
  const sn = s / 100;
  const ln = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const c = sn * Math.min(ln, 1 - ln);
  const f = (n: number) => (ln - c * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) * 255;
  return { r: f(0), g: f(8), b: f(4), a };
}

const round = (n: number, digits = 0) => Number(n.toFixed(digits));

function toHex(c: Rgba) {
  return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}${c.a < 1 ? hex2(c.a * 255) : ""}`;
}

function formatColor(c: Rgba, format: ColorFormat, hsv?: Hsva): string {
  const a = round(c.a, 2);
  switch (format) {
    case "hex":
      return toHex(c);
    case "rgb": {
      const rgb = `${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}`;
      return a < 1 ? `rgba(${rgb}, ${a})` : `rgb(${rgb})`;
    }
    case "hsl": {
      const { h, s, l } = rgbToHsl(c);
      const hsl = `${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%`;
      return a < 1 ? `hsla(${hsl}, ${a})` : `hsl(${hsl})`;
    }
    case "hsb": {
      const { h, s, v } = hsv ?? rgbToHsv(c);
      const hsb = `${Math.round(h)}, ${Math.round(s)}%, ${Math.round(v)}%`;
      return a < 1 ? `hsba(${hsb}, ${a})` : `hsb(${hsb})`;
    }
  }
}

const NUM = String.raw`\s*(-?[\d.]+)\s*`;
const PCT = String.raw`\s*([\d.]+)%?\s*`;
const SEP = String.raw`[,\s]\s*`;
const ALPHA = String.raw`(?:[,/]\s*([\d.]+)(%?)\s*)?`;
const functional = (name: string, a: string, b: string, c: string) =>
  new RegExp(`^${name}a?\\(${a}${SEP}${b}${SEP}${c}${ALPHA}\\)$`, "i");
const HSB_RE = functional("hs[bv]", NUM, PCT, PCT);
const alphaOf = (n?: string, pct?: string) =>
  n === undefined ? 1 : clamp(Number(n) / (pct ? 100 : 1), 0, 1);

function parseColor(value: string): Rgba | null {
  const text = value.trim();
  const hex = /^([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(text)?.[1];
  if (hex) return parseCssColor(`#${hex}`);
  const css = parseCssColor(text);
  if (css) return css;
  const m = HSB_RE.exec(text);
  return m ? hsvToRgb({ h: +m[1]!, s: +m[2]!, v: +m[3]!, a: alphaOf(m[4], m[5]) }) : null;
}

const css = (c: Rgba, alpha = true) =>
  `rgb(${c.r} ${c.g} ${c.b}${alpha && c.a < 1 ? ` / ${c.a}` : ""})`;
const CHECKER = "repeating-conic-gradient(#d4d4d8 0% 25%, #fff 0% 50%) 0 0 / 8px 8px";

interface State {
  hsv: Hsva;
  color: Rgba;
  format: ColorFormat;
}

interface Store {
  subscribe: (listener: () => void) => () => void;
  get: () => State;
  setHsv: (hsv: Hsva, emit?: boolean) => void;
  setColor: (color: Rgba) => void;
  setFormat: (format: ColorFormat) => void;
}

const StoreContext = React.createContext<Store | null>(null);
const DisabledContext = React.createContext(false);

function useStoreApi() {
  const store = React.useContext(StoreContext);
  if (!store) throw new Error("Color picker parts must be inside <ColorPicker>");
  return store;
}

function useColorPicker<T>(selector: (state: State) => T): T {
  const store = useStoreApi();
  return React.useSyncExternalStore(
    store.subscribe,
    () => selector(store.get()),
    () => selector(store.get()),
  );
}

interface ColorPickerProps extends Omit<
  React.ComponentProps<typeof Popover>,
  "children" | "onValueChange"
> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  format?: ColorFormat;
  defaultFormat?: ColorFormat;
  onFormatChange?: (format: ColorFormat) => void;
  // The format onValueChange reports in, whatever the picker shows (by default, what it shows)
  valueFormat?: ColorFormat;
  disabled?: boolean;
  // Renders the parts in place instead of in a popover
  inline?: boolean;
  name?: string;
  children?: React.ReactNode;
}

function ColorPicker({
  value,
  defaultValue = "#000000",
  onValueChange,
  format: formatProp,
  valueFormat,
  defaultFormat = "hex",
  onFormatChange,
  disabled = false,
  inline,
  name,
  children,
  ...popoverProps
}: ColorPickerProps) {
  const callbacks = React.useRef({ onValueChange, onFormatChange, valueFormat });
  React.useLayoutEffect(() => {
    callbacks.current = { onValueChange, onFormatChange, valueFormat };
  });
  const emitted = React.useRef<string | undefined>(undefined);

  const [store] = React.useState<Store>(() => {
    const color = parseColor(value ?? defaultValue) ?? { r: 0, g: 0, b: 0, a: 1 };
    let state: State = { color, hsv: rgbToHsv(color), format: formatProp ?? defaultFormat };
    const listeners = new Set<() => void>();
    const commit = (next: State) => {
      state = next;
      listeners.forEach((listener) => listener());
    };
    const setHsv = (hsv: Hsva, emit = true) => {
      const prev = state.hsv;
      if (prev.h === hsv.h && prev.s === hsv.s && prev.v === hsv.v && prev.a === hsv.a) return;
      commit({ ...state, hsv, color: hsvToRgb(hsv) });
      if (!emit) return;
      emitted.current = formatColor(
        state.color,
        callbacks.current.valueFormat ?? state.format,
        hsv,
      );
      callbacks.current.onValueChange?.(emitted.current);
    };
    return {
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      get: () => state,
      setHsv,
      setColor: (color) => setHsv(rgbToHsv(color, state.hsv.h)),
      setFormat: (format) => {
        if (format === state.format) return;
        commit({ ...state, format });
        callbacks.current.onFormatChange?.(format);
      },
    };
  });

  React.useLayoutEffect(() => {
    // Skip our own echo, so a parent that stores the string doesn't snap the hue back
    if (value === undefined || value === emitted.current) return;
    const color = parseColor(value);
    if (!color) return;
    store.setHsv(rgbToHsv(color, store.get().hsv.h), false);
    emitted.current = value;
  }, [value, store]);

  React.useLayoutEffect(() => {
    if (formatProp) store.setFormat(formatProp);
  }, [formatProp, store]);

  return (
    <StoreContext.Provider value={store}>
      <DisabledContext.Provider value={disabled}>
        {inline ? children : <Popover {...popoverProps}>{children}</Popover>}
        {name && <HiddenValue name={name} />}
      </DisabledContext.Provider>
    </StoreContext.Provider>
  );
}

function HiddenValue({ name }: { name: string }) {
  const value = useColorPicker((s) => formatColor(s.color, s.format, s.hsv));
  return <input type="hidden" name={name} value={value} />;
}

function ColorPickerTrigger({ render, ...props }: React.ComponentProps<typeof PopoverTrigger>) {
  const disabled = React.useContext(DisabledContext);
  return (
    <PopoverTrigger
      data-slot="color-picker-trigger"
      disabled={disabled}
      render={render ?? <Button variant="outline" size="icon" />}
      {...props}
    />
  );
}

function ColorPickerContent({ className, ...props }: React.ComponentProps<typeof PopoverContent>) {
  return (
    <PopoverContent
      data-slot="color-picker-content"
      className={cn("flex w-60 flex-col gap-3 p-3", className)}
      {...props}
    />
  );
}

// The ring is small and hollow at rest (the area under it is the color); held, it grows and fills
const THUMB =
  "pointer-events-none block size-3.5 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.3),0_1px_3px_rgb(0_0_0/0.35)] transition-[scale] duration-150 ease-out motion-reduce:transition-none data-dragging:scale-175";
const THUMB_FILL =
  "absolute inset-0 rounded-full opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none in-data-dragging:opacity-100";

/** ui-sdk's area, on our color: a drag is as fine as the pointer, and keys go in whole percents. */
function createColorArea(store: Store, disabled: () => boolean) {
  let step = 0;
  const cleanups: (() => void)[] = [];
  const axis = (label: string) => () => ({ min: 0, max: 100, step, label });
  const area = createArea<State>(
    {
      store: { get: store.get, set: () => {}, subscribe: store.subscribe },
      onDestroy: (cleanup: () => void) => void cleanups.push(cleanup),
    } as unknown as Parameters<typeof createArea<State>>[0],
    {
      value: ({ hsv }) => ({ x: hsv.s, y: hsv.v }),
      set: ({ x, y }) => {
        store.setHsv({ ...store.get().hsv, s: x, v: y });
        return true;
      },
      x: axis("Saturation"),
      y: axis("brightness"),
      disabled,
    },
  );
  return {
    ...area,
    keydown: (e: KeyboardEvent) => {
      step = 1;
      try {
        return area.keydown(e);
      } finally {
        step = 0;
      }
    },
    release: () => cleanups.forEach((cleanup) => cleanup()),
  };
}

function ColorPickerArea({ className, ...props }: React.ComponentProps<"div">) {
  const store = useStoreApi();
  const disabled = React.useContext(DisabledContext);
  const state = useColorPicker((s) => s);
  const { hsv, color } = state;
  const [dragging, setDragging] = React.useState(false);
  const [pointerInside, setPointerInside] = React.useState(false);
  const off = React.useRef(disabled);
  React.useLayoutEffect(() => {
    off.current = disabled;
  });
  const [area] = React.useState(() => createColorArea(store, () => off.current));
  React.useEffect(() => area.release, [area]);
  const { tabindex, ...thumb } = area.thumbAttrs(state);
  const stop = () => setDragging(false);

  return (
    <div
      data-slot="color-picker-area"
      data-dragging={dragging || undefined}
      data-pointer-inside={pointerInside || undefined}
      aria-disabled={disabled || undefined}
      className={cn(
        "relative h-36 w-full shrink-0 cursor-crosshair data-dragging:data-pointer-inside:cursor-none touch-none rounded-md select-none has-focus-visible:ring-2 has-focus-visible:ring-ring/50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
        className,
      )}
      style={{
        background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(${hsv.h} 100% 50%)`,
      }}
      onPointerDown={(e) => {
        if (disabled || e.button !== 0) return;
        setDragging(true);
        setPointerInside(true);
        area.pointerdown(e.nativeEvent, e.currentTarget);
      }}
      onPointerMove={(e) => {
        if (!dragging) return;
        const box = e.currentTarget.getBoundingClientRect();
        const leeway = 8;
        setPointerInside(
          e.clientX >= box.left - leeway &&
            e.clientX <= box.right + leeway &&
            e.clientY >= box.top - leeway &&
            e.clientY <= box.bottom + leeway,
        );
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      {...props}
    >
      <span
        {...(thumb as object)}
        tabIndex={Number(tabindex)}
        aria-label="Color"
        data-slot="color-picker-thumb"
        data-dragging={dragging || undefined}
        className={cn(THUMB, "absolute -translate-1/2 outline-none")}
        style={{ left: `${hsv.s}%`, top: `${100 - hsv.v}%` }}
        onKeyDown={(e) => area.keydown(e.nativeEvent)}
      >
        <span className={THUMB_FILL} style={{ background: css(color, false) }} />
      </span>
    </div>
  );
}

function ChannelSlider({
  label,
  value,
  max,
  onValueChange,
  track,
  fill,
  className,
}: {
  label: string;
  value: number;
  max: number;
  onValueChange: (value: number) => void;
  track: React.CSSProperties;
  fill: string;
  className?: string;
}) {
  const disabled = React.useContext(DisabledContext);
  return (
    <SliderRoot
      value={value}
      max={max}
      step={1}
      disabled={disabled}
      onValueChange={onValueChange}
      className={cn(
        "w-full cursor-crosshair data-dragging:data-pointer-inside:cursor-none touch-none select-none data-disabled:opacity-50",
        className,
      )}
    >
      {/* Inset by the resting thumb radius: edge alignment measures the scaled thumb mid-drag */}
      <SliderControl className="relative mx-1.75 flex h-3.5 items-center">
        <SliderTrack className="-mx-1.75 h-3 flex-1 rounded-full" style={track} />
        <SliderThumb
          data-slot="color-picker-thumb"
          aria-label={label}
          className={cn(
            THUMB,
            "outline-none has-focus-visible:ring-2 has-focus-visible:ring-ring/50",
          )}
        >
          <span className={THUMB_FILL} style={{ background: fill }} />
        </SliderThumb>
      </SliderControl>
    </SliderRoot>
  );
}

const HUE_TRACK = {
  background:
    "linear-gradient(to right, #f00 0%, #ff0 16.67%, #0f0 33.33%, #0ff 50%, #00f 66.67%, #f0f 83.33%, #f00 100%)",
};

function ColorPickerHueSlider({ className }: { className?: string }) {
  const store = useStoreApi();
  const hue = useColorPicker((s) => s.hsv.h);
  return (
    <ChannelSlider
      label="Hue"
      value={hue}
      max={360}
      className={className}
      track={HUE_TRACK}
      fill={`hsl(${hue} 100% 50%)`}
      onValueChange={(h) => store.setHsv({ ...store.get().hsv, h })}
    />
  );
}

function ColorPickerAlphaSlider({ className }: { className?: string }) {
  const store = useStoreApi();
  const color = useColorPicker((s) => s.color);
  const track = React.useMemo(
    () => ({
      background: `linear-gradient(to right, transparent, ${css(color, false)}), ${CHECKER}`,
    }),
    [color],
  );
  return (
    <ChannelSlider
      label="Opacity"
      value={Math.round(color.a * 100)}
      max={100}
      className={className}
      track={track}
      fill={`linear-gradient(${css(color)}, ${css(color)}), ${CHECKER}`}
      onValueChange={(a) => store.setHsv({ ...store.get().hsv, a: a / 100 })}
    />
  );
}

function ColorPickerSwatch({ className, style, ...props }: React.ComponentProps<"span">) {
  const color = useColorPicker((s) => s.color);
  const label = useColorPicker((s) => formatColor(s.color, s.format, s.hsv));
  return (
    <span
      data-slot="color-picker-swatch"
      role="img"
      aria-label={label}
      className={cn(
        "block size-4 shrink-0 rounded-sm shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)] forced-color-adjust-none dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.15)]",
        className,
      )}
      style={{
        background:
          color.a < 1 ? `linear-gradient(${css(color)}, ${css(color)}), ${CHECKER}` : css(color),
        ...style,
      }}
      {...props}
    />
  );
}

const subscribeNever = () => () => {};

function ColorPickerEyeDropper(props: React.ComponentProps<typeof Button>) {
  const store = useStoreApi();
  const disabled = React.useContext(DisabledContext);
  const supported = React.useSyncExternalStore(
    subscribeNever,
    () => !!window.EyeDropper,
    () => false,
  );
  if (!supported) return null;
  return (
    <Button
      data-slot="color-picker-eye-dropper"
      variant="outline"
      size="icon"
      aria-label="Pick from screen"
      tooltip="Pick from screen"
      disabled={disabled}
      onClick={async () => {
        try {
          const { sRGBHex } = await new window.EyeDropper!().open();
          const picked = parseColor(sRGBHex);
          if (picked) store.setColor({ ...picked, a: store.get().color.a });
        } catch {
          // Escape cancels the eyedropper
        }
      }}
      {...props}
    >
      <RiDropperLine />
    </Button>
  );
}

function ColorPickerFormatSelect({ className }: { className?: string }) {
  const store = useStoreApi();
  const disabled = React.useContext(DisabledContext);
  const format = useColorPicker((s) => s.format);
  // Controlled, so it stays a web menu: a system menu would pull focus out and close the picker
  const [open, setOpen] = React.useState(false);
  return (
    <Select
      value={format}
      open={open}
      onOpenChange={setOpen}
      disabled={disabled}
      onValueChange={(v) => {
        const next = colorFormats.find((f) => f === v);
        if (next) store.setFormat(next);
      }}
      items={colorFormats.map((f) => ({ value: f, label: f.toUpperCase() }))}
    >
      <SelectTrigger size="sm" aria-label="Color format" className={cn("w-16 shrink-0", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {colorFormats.map((f) => (
          <SelectItem key={f} value={f}>
            {f.toUpperCase()}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// Shows what you type until it parses, then commits; leaving the field shows the real value again
function DraftInput<T>({
  value,
  parse,
  onCommit,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: string;
  parse: (text: string) => T | null;
  onCommit: (value: T) => void;
}) {
  const disabled = React.useContext(DisabledContext);
  const [draft, setDraft] = React.useState<string | null>(null);
  return (
    <Input
      data-slot="color-picker-input"
      spellCheck={false}
      autoComplete="off"
      disabled={disabled}
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value);
        const parsed = parse(e.target.value);
        if (parsed !== null) onCommit(parsed);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => e.key === "Enter" && setDraft(null)}
      className={cn(
        "h-6 min-w-0 rounded-none px-1.5 text-center font-mono tabular-nums first:rounded-l-md last:rounded-r-md not-first:-ml-px focus-visible:z-10",
        className,
      )}
      {...props}
    />
  );
}

const channel = (max: number) => (text: string) => {
  if (!/^\s*\d+(\.\d+)?\s*%?\s*$/.test(text)) return null;
  const n = Number.parseFloat(text);
  return n >= 0 && n <= max ? n : null;
};

function ColorPickerInput({
  withoutAlpha,
  className,
}: {
  withoutAlpha?: boolean;
  className?: string;
}) {
  const store = useStoreApi();
  const { color, hsv, format } = useColorPicker((s) => s);
  const alpha = !withoutAlpha && (
    <DraftInput
      aria-label="Opacity (%)"
      className="w-12 flex-none"
      value={String(Math.round(color.a * 100))}
      parse={channel(100)}
      onCommit={(a) => store.setHsv({ ...store.get().hsv, a: a / 100 })}
    />
  );
  let fields: React.ReactNode;
  if (format === "hex") {
    fields = (
      <DraftInput
        aria-label="Hex"
        className="flex-1 text-left"
        value={toHex({ ...color, a: 1 })}
        parse={(text) =>
          /^#?([\da-f]{3}|[\da-f]{6})$/i.test(text.trim()) ? parseColor(text) : null
        }
        onCommit={(c) => store.setColor({ ...c, a: store.get().color.a })}
      />
    );
  } else if (format === "rgb") {
    fields = (["r", "g", "b"] as const).map((k) => (
      <DraftInput
        key={k}
        aria-label={{ r: "Red", g: "Green", b: "Blue" }[k]}
        className="flex-1"
        value={String(Math.round(color[k]))}
        parse={channel(255)}
        onCommit={(n) => store.setColor({ ...store.get().color, [k]: n })}
      />
    ));
  } else if (format === "hsl") {
    const hsl = rgbToHsl(color);
    const h = Math.round(hsv.s === 0 ? hsv.h : hsl.h);
    fields = (
      [
        ["Hue", h, 360],
        ["Saturation (%)", Math.round(hsl.s), 100],
        ["Lightness (%)", Math.round(hsl.l), 100],
      ] as const
    ).map(([label, value, max], i) => (
      <DraftInput
        key={label}
        aria-label={label}
        className="flex-1"
        value={String(value)}
        parse={channel(max)}
        onCommit={(n) => {
          const cur = rgbToHsl(store.get().color);
          const next = [h, cur.s, cur.l];
          next[i] = n;
          store.setColor(hslToRgb(next[0]!, next[1]!, next[2]!, store.get().color.a));
        }}
      />
    ));
  } else {
    fields = (
      [
        ["Hue", "h", 360],
        ["Saturation (%)", "s", 100],
        ["Brightness (%)", "v", 100],
      ] as const
    ).map(([label, k, max]) => (
      <DraftInput
        key={k}
        aria-label={label}
        className="flex-1"
        value={String(Math.round(hsv[k]))}
        parse={channel(max)}
        onCommit={(n) => store.setHsv({ ...store.get().hsv, [k]: n })}
      />
    ));
  }
  return (
    <div data-slot="color-picker-input-group" className={cn("flex min-w-0 flex-1", className)}>
      {fields}
      {alpha}
    </div>
  );
}

/** Colors to pick again, as one stop for Tab. The arrow keys move between them. */
function ColorPickerSwatches({
  colors,
  label,
  className,
}: {
  colors: readonly string[];
  label: string;
  className?: string;
}) {
  const store = useStoreApi();
  const current = useColorPicker((s) => toHex(s.color));
  if (!colors.length) return null;
  return (
    <Listbox
      orientation="horizontal"
      activation="manual"
      aria-label={label}
      value={colors.includes(current) ? current : null}
      onValueChange={(color) => {
        const next = color && parseColor(color);
        if (next) store.setColor(next);
      }}
      className={cn("flex flex-wrap gap-1.5", className)}
    >
      {colors.map((color) => (
        <ListboxItem
          key={color}
          value={color}
          aria-label={color}
          className="motion-hover size-5 cursor-interactive rounded-sm shadow-[inset_0_0_0_1px_var(--border)] outline-none focus-visible:ring-2 focus-visible:ring-ring data-[selected]:ring-2 data-[selected]:ring-fg data-[selected]:ring-offset-2 data-[selected]:ring-offset-popover"
          style={{ background: `linear-gradient(${color}, ${color}), ${CHECKER}` }}
        />
      ))}
    </Listbox>
  );
}

export {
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
  formatColor,
  parseColor,
  useColorPicker,
};
export type { ColorFormat, ColorPickerProps, Hsva, Rgba };
