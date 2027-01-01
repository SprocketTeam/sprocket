import * as Blockly from "blockly/core";
import { kept } from "../hot.ts";
import { patchMethod } from "./patch.ts";

const PROBE_SIZE = 100;
const state = kept(import.meta.hot, "state", () => ({
  installed: false,
  probe: null as SVGTextElement | null,
  scale: 1,
}));

// Blockly measures a field's text on a canvas at its computed font size. Under the desktop app's
// page zoom, WebKit reports that size divided by the zoom while the canvas isn't zoomed, so text
// measured too wide zoomed out and too narrow zoomed in.
function readScale() {
  if (!state.probe) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    state.probe = document.createElementNS("http://www.w3.org/2000/svg", "text");
    state.probe.style.fontSize = `${PROBE_SIZE}px`;
    svg.append(state.probe);
    document.body.append(svg);
  }
  return PROBE_SIZE / (parseFloat(getComputedStyle(state.probe).fontSize) || PROBE_SIZE);
}

function remeasure() {
  for (const workspace of Blockly.Workspace.getAll()) {
    if (!(workspace instanceof Blockly.WorkspaceSvg)) continue;
    for (const block of workspace.getAllBlocks(false))
      for (const input of block.inputList)
        for (const field of input.fieldRow) field.forceRerender();
  }
}

function onResize() {
  const next = readScale();
  if (next === state.scale) return;
  state.scale = next;
  remeasure();
}

function apply() {
  patchMethod<CanvasRenderingContext2D, [string], TextMetrics>(
    "textWidth",
    CanvasRenderingContext2D.prototype,
    "measureText",
    (measure) =>
      function (text) {
        const metrics = measure.call(this, text);
        if (state.scale === 1 || !this.canvas.classList.contains("blocklyComputeCanvas"))
          return metrics;
        return { width: metrics.width * state.scale } as TextMetrics;
      },
  );
  window.addEventListener("resize", onResize);
}

export function installTextWidthFix() {
  if (state.installed) return;
  state.installed = true;
  state.scale = readScale();
  apply();
}

if (import.meta.hot) {
  import.meta.hot.accept();
  import.meta.hot.dispose(() => window.removeEventListener("resize", onResize));
  if (state.installed) apply();
}
