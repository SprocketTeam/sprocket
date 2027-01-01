import type { BlockIcon } from "@sprocket/lang";
import * as Blockly from "blockly/core";
import { kept, keptClass } from "../hot.ts";
import { BLOCK_ICON_PATHS } from "./blockIconPaths.ts";
import { reloadCanvases } from "./canvases.ts";
import { internals, patchMethod } from "./patch.ts";

// Icons on blocks are drawn inline in the block's text color (`color` in styles.css), never as
// white images under a CSS filter: a filter on an SVG image doesn't repaint reliably when the
// theme changes, and costs a composited layer for every arrow.

type Shape = Record<string, string>;

const { createSvgElement } = Blockly.utils.dom;
const { Svg } = Blockly.utils;

const filled = (d: string): Shape => ({ d, fill: "currentColor" });
const stroked = (d: string): Shape => ({
  d,
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "2",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
});

export const ICONS = {
  run: [filled("M7 4.5v15l12-7.5z")],
  add: [stroked("M12 5v14M5 12h14")],
  remove: [stroked("M5 12h14")],
  // Remix's database-2 line icon.
  saved: [
    filled(
      "M5 12.5C5 12.8134 5.46101 13.3584 6.53047 13.8931C7.91405 14.5849 9.87677 15 12 15C14.1232 15 16.0859 14.5849 17.4695 13.8931C18.539 13.3584 19 12.8134 19 12.5V10.3287C17.35 11.3482 14.8273 12 12 12C9.17273 12 6.64996 11.3482 5 10.3287V12.5ZM19 15.3287C17.35 16.3482 14.8273 17 12 17C9.17273 17 6.64996 16.3482 5 15.3287V17.5C5 17.8134 5.46101 18.3584 6.53047 18.8931C7.91405 19.5849 9.87677 20 12 20C14.1232 20 16.0859 19.5849 17.4695 18.8931C18.539 18.3584 19 17.8134 19 17.5V15.3287ZM3 17.5V7.5C3 5.01472 7.02944 3 12 3C16.9706 3 21 5.01472 21 7.5V17.5C21 19.9853 16.9706 22 12 22C7.02944 22 3 19.9853 3 17.5ZM12 10C14.1232 10 16.0859 9.58492 17.4695 8.89313C18.539 8.3584 19 7.81342 19 7.5C19 7.18658 18.539 6.6416 17.4695 6.10687C16.0859 5.41508 14.1232 5 12 5C9.87677 5 7.91405 5.41508 6.53047 6.10687C5.46101 6.6416 5 7.18658 5 7.5C5 7.81342 5.46101 8.3584 6.53047 8.89313C7.91405 9.58492 9.87677 10 12 10Z",
    ),
  ],
  // A saved variable that's also kept in the signed-in person's account.
  cloud: [stroked("M7 19h10a4.5 4.5 0 0 0 .9-8.9 6 6 0 0 0-11.8 0A4.5 4.5 0 0 0 7 19z")],
} satisfies Record<string, Shape[]>;

export type IconName = keyof typeof ICONS | BlockIcon;

const shapesOf = (icon: IconName): Shape[] =>
  icon in ICONS ? ICONS[icon as keyof typeof ICONS] : [filled(BLOCK_ICON_PATHS[icon as BlockIcon])];

// A clickable icon sits in a round button this wide, so it's easy to hit when zoomed out.
export const ICON_BUTTON = 28;

class Icon extends Blockly.FieldImage {
  private readonly glyph: number;

  constructor(
    private readonly icon: IconName,
    size: number,
    alt: string,
    onClick?: (field: Blockly.FieldImage) => void,
  ) {
    const box = onClick ? Math.max(size, ICON_BUTTON) : size;
    super(`icon:${icon}`, box, box, alt, onClick);
    this.glyph = size;
  }

  override initView() {
    const box = this.size_.width;
    const inset = (box - this.glyph) / 2;
    const clickable = !!internals<{ clickHandler: unknown }>(this).clickHandler;
    if (clickable)
      createSvgElement(
        Svg.CIRCLE,
        { class: "sp-icon-button sp-focus-ring", cx: box / 2, cy: box / 2, r: box / 2 - 1 },
        this.fieldGroup_,
      );
    const svg = createSvgElement(
      Svg.SVG,
      {
        class: "sp-icon",
        x: inset,
        y: inset,
        width: this.glyph,
        height: this.glyph,
        viewBox: "0 0 24 24",
        "aria-hidden": "true",
      },
      this.fieldGroup_,
    );
    for (const shape of shapesOf(this.icon)) createSvgElement(Svg.PATH, shape, svg);
    this.imageElement = svg as unknown as SVGImageElement;
    this.fieldGroup_?.classList.add("blocklyField", "blocklyImageField");
    if (clickable) this.fieldGroup_?.classList.add("sp-icon-field");
    this.recomputeAriaContext();
  }
}

/** A FieldImage that draws one of ICONS, so it takes the block's text color. */
export const FieldIcon = keptClass(import.meta.hot, "FieldIcon", Icon);

// Scratch's dropdown arrow (zelos draws it as a 12.71 × 8.79 image), with its faint shadow.
const ARROW_WIDTH = 12.71;
const ARROW_HEIGHT = 8.79;
const ARROW: Shape[] = [
  {
    d: "M12.71,2.44A2.41,2.41,0,0,1,12,4.16L8.08,8.08a2.45,2.45,0,0,1-3.45,0L.72,4.16A2.42,2.42,0,0,1,0,2.44,2.48,2.48,0,0,1,.71.71C1,.47,1.43,0,6.36,0S11.75.46,12,.71A2.44,2.44,0,0,1,12.71,2.44Z",
    fill: "#231f20",
    opacity: "0.1",
  },
  {
    d: "M6.36,7.79a1.43,1.43,0,0,1-1-.42L1.42,3.45a1.44,1.44,0,0,1,0-2c.56-.56,9.31-.56,9.87,0a1.44,1.44,0,0,1,0,2L7.37,7.37A1.43,1.43,0,0,1,6.36,7.79Z",
    fill: "currentColor",
  },
];

const state = kept(import.meta.hot, "state", () => ({ installed: false }));

/** Every dropdown's arrow is drawn inline; Blockly still positions it with a transform. */
export function installDropdownArrow() {
  state.installed = true;
  patchMethod<Blockly.FieldDropdown, [], void>(
    "icons",
    Blockly.FieldDropdown.prototype,
    "createSVGArrow_",
    () =>
      function () {
        const field = internals<{ fieldGroup_: SVGGElement | null; svgArrow: SVGElement | null }>(
          this,
        );
        const size = this.getConstants()!.FIELD_DROPDOWN_SVG_ARROW_SIZE;
        const scale = size / ARROW_WIDTH;
        const arrow = createSvgElement(
          Svg.G,
          { class: "sp-arrow", "aria-hidden": "true" },
          field.fieldGroup_,
        );
        const fit = createSvgElement(
          Svg.G,
          { transform: `translate(0 ${(size - ARROW_HEIGHT * scale) / 2}) scale(${scale})` },
          arrow,
        );
        for (const shape of ARROW) createSvgElement(Svg.PATH, shape, fit);
        field.svgArrow = arrow;
      },
  );
}

if (import.meta.hot) {
  import.meta.hot.accept();
  if (state.installed) {
    installDropdownArrow();
    reloadCanvases();
  }
}
