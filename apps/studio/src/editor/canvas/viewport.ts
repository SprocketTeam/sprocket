import { Debouncer } from "@tanstack/pacer";
import * as Blockly from "blockly/core";

interface Viewport {
  x: number;
  y: number;
  scale: number;
}

const KEY = "sprocket:viewports";
const PAD = 24;

function load(): Record<string, Viewport> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Viewport>;
  } catch {
    return {};
  }
}

let viewports = load();

// Scrolling fires many changes a second; storage only needs where it settles.
const persist = new Debouncer(
  () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(viewports));
    } catch {
      // A convenience; losing it is fine.
    }
  },
  { wait: 400 },
);
if (typeof window !== "undefined") window.addEventListener("pagehide", () => persist.flush());

export function rememberViewport(key: string, workspace: Blockly.WorkspaceSvg) {
  viewports = {
    ...viewports,
    [key]: { x: workspace.scrollX, y: workspace.scrollY, scale: workspace.scale },
  };
  persist.maybeExecute();
}

export function restoreViewport(key: string, workspace: Blockly.WorkspaceSvg) {
  const saved = viewports[key];
  if (saved) {
    workspace.setScale(saved.scale);
    workspace.scroll(saved.x, saved.y);
  } else {
    anchorTopLeft(workspace);
  }
}

export function anchorTopLeft(workspace: Blockly.WorkspaceSvg) {
  if (!workspace.getTopBlocks(false).length) return;
  const blocks = workspace.getBlocksBoundingBox();
  const view = workspace.getMetricsManager().getViewMetrics(true);
  const pad = PAD / workspace.scale;
  const dx = blocks.left - pad - view.left;
  const dy = blocks.top - pad - view.top;
  workspace.scroll(
    workspace.scrollX - dx * workspace.scale,
    workspace.scrollY - dy * workspace.scale,
  );
}
