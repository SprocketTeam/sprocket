import type { CSSProperties } from "react";
import { fontFamily } from "./fonts.ts";
import { anchorPoint, isA, nodeSpec, type NodeType, type PropValue } from "./model.ts";

type Props = Record<string, PropValue>;

const LENGTH = /^-?\d+(\.\d+)?(px|%|rem|em|vw|vh)?$/;
const KEYWORDS = new Set(["auto", "none", "fit-content", "min-content", "max-content"]);

export function isLength(value: string) {
  const v = value.trim();
  return v === "" || KEYWORDS.has(v) || LENGTH.test(v);
}

// A bare number is pixels, as in the inspector's number fields.
export function lengthCss(value: PropValue | undefined): string | undefined {
  if (value === undefined || value === "" || typeof value === "boolean" || Array.isArray(value))
    return undefined;
  if (typeof value === "number") return `${value}px`;
  const v = value.trim();
  if (KEYWORDS.has(v)) return v;
  if (!LENGTH.test(v)) return undefined;
  return /\d$/.test(v) ? `${v}px` : v;
}

const WEIGHT: Record<string, number> = { normal: 400, medium: 500, semibold: 600, bold: 700 };
const SHADOW: Record<string, string> = {
  small: "0 1px 2px rgb(0 0 0 / 0.08), 0 1px 3px rgb(0 0 0 / 0.06)",
  medium: "0 4px 6px rgb(0 0 0 / 0.08), 0 2px 4px rgb(0 0 0 / 0.06)",
  large: "0 10px 15px rgb(0 0 0 / 0.1), 0 4px 6px rgb(0 0 0 / 0.05)",
};
export const ALIGN = { stretch: "stretch", start: "flex-start", center: "center", end: "flex-end" };
const JUSTIFY: Record<string, string> = { start: "flex-start", center: "center", end: "flex-end" };

type Side = "left" | "center" | "right" | "fill";
type Row = "top" | "center" | "bottom" | "fill";

/** Godot's layout presets: the edges an absolute control is pinned to, across and down. */
export const PRESETS: Record<string, [Side, Row]> = {
  "top-left": ["left", "top"],
  top: ["center", "top"],
  "top-right": ["right", "top"],
  left: ["left", "center"],
  center: ["center", "center"],
  right: ["right", "center"],
  "bottom-left": ["left", "bottom"],
  bottom: ["center", "bottom"],
  "bottom-right": ["right", "bottom"],
  fill: ["fill", "fill"],
};

/** Whether a Position prop does anything with the node's current placement, so the Inspector can hide it. */
export function placementUses(prop: string, p: Props): boolean {
  const position = String(p.position ?? "static");
  if (prop === "anchor") return position === "absolute";
  if (!["left", "top", "right", "bottom"].includes(prop)) return true;
  if (position === "static") return false;
  const preset = position === "absolute" ? PRESETS[String(p.anchor)] : undefined;
  if (!preset) return true;
  const [across, down] = preset;
  if (prop === "left") return across !== "right";
  if (prop === "right") return across === "right" || across === "fill";
  if (prop === "top") return down !== "bottom";
  return down === "bottom" || down === "fill";
}

// A side left as auto (or unreadable) is 0 from that edge.
const offset = (value: PropValue | undefined) => {
  const css = lengthCss(value);
  return !css || KEYWORDS.has(css) ? 0 : css;
};

function anchored([across, down]: [Side, Row], p: Props): CSSProperties {
  const style: CSSProperties = {};
  const middle = (by: string | 0) => (by === 0 ? "50%" : `calc(50% + ${by})`);
  if (across === "center") style.left = middle(offset(p.left));
  else {
    if (across !== "right") style.left = offset(p.left);
    if (across !== "left") style.right = offset(p.right);
  }
  if (down === "center") style.top = middle(offset(p.top));
  else {
    if (down !== "bottom") style.top = offset(p.top);
    if (down !== "top") style.bottom = offset(p.bottom);
  }
  const x = across === "center" ? "-50%" : "0";
  const y = down === "center" ? "-50%" : "0";
  // The translate property, not transform: a scale then shrinks it in place instead of scaling
  // the shift too and drifting it.
  if (x !== "0" || y !== "0") style.translate = `${x} ${y}`;
  return style;
}

// Empty means the node's usual look; any number, 0 too, is that many pixels.
function pixelsSet(value: PropValue | undefined): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string" || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

const FADES = "opacity, color, background-color, border-color, box-shadow, filter";

const VERTICAL: Record<string, string> = { center: "center", bottom: "end" };

function textLayoutOf(type: "Label" | "Heading", p: Props): CSSProperties {
  const style: CSSProperties = {};
  if (p.horizontalAlign === "center" || p.horizontalAlign === "right")
    style.textAlign = p.horizontalAlign;
  const down = VERTICAL[String(p.verticalAlign)];
  // A block takes alignContent too, and unlike in a grid its cut-off lines can end in an ellipsis.
  if (down)
    Object.assign(style, { ...(p.wrap !== false && { display: "grid" }), alignContent: down });
  if (p.wrap === false)
    Object.assign(style, {
      whiteSpace: type === "Label" ? "pre" : "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
    });
  return style;
}

/** What a node's own props mean in CSS: its layout, then its position, size, spacing and look. */
// How round each node draws when its border radius is empty; the Game's classes match.
const NATURAL_RADIUS: Partial<Record<NodeType, number | "round">> = {
  Button: 10,
  SubmitButton: 10,
  TextInput: 10,
  TextArea: 10,
  Dropdown: 10,
  Combobox: 10,
  Option: 8,
  Image: 8,
  ProgressBar: "round",
};

export function naturalRadius(type: NodeType): string {
  return String(NATURAL_RADIUS[type] ?? 6);
}

type Box = {
  paddingX: number;
  paddingY: number;
  marginX: number;
  marginY: number;
  borderWidth: number;
};
const FIELD_BOX: Box = { paddingX: 12, paddingY: 8, marginX: 0, marginY: 0, borderWidth: 1 };
// Each node's spacing and border when those props are empty; the Game's classes match.
const NATURAL_BOX: Partial<Record<NodeType, Partial<Box>>> = {
  Button: { paddingX: 16, paddingY: 8 },
  SubmitButton: { paddingX: 16, paddingY: 8 },
  TextInput: FIELD_BOX,
  TextArea: FIELD_BOX,
  Dropdown: FIELD_BOX,
  Combobox: FIELD_BOX,
  Option: { paddingX: 12, paddingY: 6 },
  NumberInput: FIELD_BOX,
  List: { borderWidth: 1 },
};

const BOX_PROPS = new Set(["paddingX", "paddingY", "marginX", "marginY", "borderWidth"]);

/** The classes a button's look comes from differ in their spacing too. */
function buttonBox(p: Props): Partial<Box> | undefined {
  if (p.variant === "plain") return {};
  const border = p.variant === "outline" ? 1 : 0;
  const alone = p.icon && p.text === "";
  return {
    paddingX: (alone ? 8 : 16) - border,
    paddingY: 8 - border,
    borderWidth: border,
  };
}

/** What an empty padding, margin or border width draws as on this node, in pixels. */
export function naturalBox(type: NodeType, prop: string, p: Props = {}): number | undefined {
  if (!BOX_PROPS.has(prop)) return undefined;
  if (type === "Separator" && (prop === "marginX" || prop === "marginY")) return undefined;
  const box = isA(type, "Button") ? buttonBox(p) : NATURAL_BOX[type];
  return box?.[prop as keyof Box] ?? 0;
}

export function styleOf(type: NodeType, p: Props): CSSProperties {
  if (!isA(type, "Control")) return {};
  const style: CSSProperties = {};
  // CSS's own defaults are left out, so the HTML view only shows what's been set.
  const set = <K extends keyof CSSProperties>(key: K, value: CSSProperties[K] | undefined) => {
    if (value !== undefined && value !== "" && value !== "auto" && value !== "none")
      style[key] = value;
  };

  if (type === "Container") {
    style.display = "flex";
    style.flexDirection = p.direction === "row" ? "row" : "column";
    style.gap = Number(p.gap);
    if (p.align !== "stretch") set("alignItems", ALIGN[String(p.align) as keyof typeof ALIGN]);
    if (p.justify !== "start")
      set("justifyContent", JUSTIFY[String(p.justify)] ?? (p.justify as string));
    if (p.wrap) style.flexWrap = "wrap";
  }
  if (type === "Dialog") style.gap = Number(p.gap);
  // A subpage fills it, like the area between an app's header and tab bar.
  if (type === "Subpages") Object.assign(style, { display: "flex", flexDirection: "column" });
  // Layouts are where absolutely placed children are measured from.
  if (isA(type, "Layout") && (p.position ?? "static") === "static") style.position = "relative";
  const maxWidth = isA(type, "Layout") && typeof p.maxWidth === "number" ? p.maxWidth : null;
  if (maxWidth !== null) Object.assign(style, { maxWidth, width: "100%", marginInline: "auto" });
  if (p.expand) Object.assign(style, { flexGrow: 1, minWidth: 0 });

  if (p.position && p.position !== "static") {
    style.position = p.position as CSSProperties["position"];
    const preset = p.position === "absolute" ? PRESETS[String(p.anchor)] : undefined;
    if (preset) Object.assign(style, anchored(preset, p));
    else
      for (const side of ["left", "top", "right", "bottom"] as const) set(side, lengthCss(p[side]));
  }
  if (p.alignSelf && p.alignSelf !== "auto")
    style.placeSelf = ALIGN[String(p.alignSelf) as keyof typeof ALIGN];
  if (typeof p.zIndex === "number") style.zIndex = p.zIndex;

  const rotation = Number(p.rotation) || 0;
  const scaled = [p.scaleX, p.scaleY].map((v) => {
    const n = Number(v ?? 1);
    return Number.isFinite(n) ? n : 1;
  });
  if (rotation) style.rotate = `${rotation}deg`;
  if (scaled.some((n) => n !== 1)) style.scale = scaled.join(" ");
  if (p.pivot && p.pivot !== "center") {
    const pivot = anchorPoint(p.pivot);
    style.transformOrigin = `${pivot.x * 100}% ${pivot.y * 100}%`;
  }

  // Canvas's width and height are game pixels; it sizes itself.
  if (type !== "Canvas") {
    set("width", lengthCss(p.width));
    set("height", lengthCss(p.height));
  }
  set("minWidth", lengthCss(p.minWidth));
  set("minHeight", lengthCss(p.minHeight));
  set("maxHeight", lengthCss(p.maxHeight));

  const padX = pixelsSet(p.paddingX);
  const padY = pixelsSet(p.paddingY);
  if (padX !== undefined && padX === padY) style.padding = padX;
  else {
    if (padY !== undefined) style.paddingBlock = padY;
    if (padX !== undefined) style.paddingInline = padX;
  }
  const marginX = pixelsSet(p.marginX);
  const marginY = pixelsSet(p.marginY);
  if (marginX !== undefined && marginX === marginY) style.margin = marginX;
  else {
    if (marginY !== undefined) style.marginBlock = marginY;
    if (marginX !== undefined) style.marginInline = marginX;
  }

  set("color", (p.color as string) || undefined);
  if (Number(p.fontSize) > 0) style.fontSize = Number(p.fontSize);
  if (p.fontWeight && p.fontWeight !== "normal") style.fontWeight = WEIGHT[String(p.fontWeight)];
  if (typeof p.lineHeight === "number") style.lineHeight = p.lineHeight;
  if (p.font) style.fontFamily = fontFamily(p.font);
  if (Number(p.letterSpacing)) style.letterSpacing = Number(p.letterSpacing);
  if (type === "Label" || type === "Heading") Object.assign(style, textLayoutOf(type, p));
  if (type === "Paragraph") set("textAlign", p.horizontalAlign as CSSProperties["textAlign"]);

  if (type !== "Canvas") set("background", (p.background as string) || undefined);
  const borderWidth = pixelsSet(p.borderWidth);
  if (borderWidth === 0) style.border = "none";
  else if (borderWidth !== undefined)
    style.border = `${borderWidth}px solid ${String(p.borderColor || "#d4d4d8")}`;
  if (p.borderRadius !== "" && Number.isFinite(Number(p.borderRadius ?? NaN)))
    style.borderRadius = Number(p.borderRadius);
  const opacity = Number(p.opacity ?? 1);
  if (opacity < 1) style.opacity = Math.max(0, opacity);
  set("boxShadow", SHADOW[String(p.shadow)]);
  if (Number(p.fade) > 0)
    Object.assign(style, { transitionProperty: FADES, transitionDuration: `${Number(p.fade)}s` });
  if (typeof p.cursor === "string" && p.cursor !== "default") style.cursor = p.cursor;
  if (p.selectable === true) style.userSelect = "text";
  return style;
}

// A box of its own, which a part of a sentence isn't: it's as wide and tall as its text.
const NOT_INLINE = [
  "display",
  "textAlign",
  "alignContent",
  "overflow",
  "textOverflow",
  "flexGrow",
  "minWidth",
  "minHeight",
  "maxHeight",
  "width",
  "height",
  "placeSelf",
] as const;

/** The style of a Label or a Link in a Paragraph. */
export function inlineStyleOf(type: NodeType, p: Props): CSSProperties {
  const style = styleOf(type, p);
  for (const key of NOT_INLINE) delete style[key];
  return style;
}

const defaults = new WeakMap<object, Props>();

// Game frames ask for these for every node, so each class's are built once (and shared, so frozen).
export function defaultsOf(type: NodeType): Props {
  const spec = nodeSpec(type);
  let found = defaults.get(spec);
  if (!found) {
    found = Object.freeze(Object.fromEntries(spec.props.map((p) => [p.name, p.default])));
    defaults.set(spec, found);
  }
  return found;
}

const UNITLESS = new Set(["zIndex", "opacity", "fontWeight", "flexGrow", "lineHeight"]);

/** The same style as a CSS declaration list, the way it would read in HTML. */
export function cssText(style: CSSProperties): string {
  return Object.entries(style)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([key, v]) => {
      const prop = key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      const value = typeof v === "number" && !UNITLESS.has(key) ? `${v}px` : String(v);
      return `${prop}: ${value}`;
    })
    .join("; ");
}
