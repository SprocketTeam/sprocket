import { withoutUndrawable } from "./looseBlocks.ts";
import * as Blockly from "blockly/core";
import type { BlockTheme } from "./palette.ts";
import type { NodeScript } from "../project/model.ts";
import { HOLE, programToState } from "./serialize.ts";
import type { Program, SceneInfo } from "@sprocket/lang";
import {
  binaryShape,
  setEditorHooks,
  SHAPE,
  slotTakesBoolean,
  styleShadow,
  styleVariable,
} from "./definitions.ts";
import { RENDERER } from "./renderer.ts";
import { setup, themes } from "./workspace.ts";
import { CANVASES_RELOADED } from "./canvases.ts";
import { kept } from "../hot.ts";
import { emit } from "../listeners.ts";

// Kept, so a hot update neither leaks another hidden workspace nor keeps a dead one.
const state = kept(import.meta.hot, "state", () => ({
  host: null as Blockly.WorkspaceSvg | null,
  cache: new Map<string, SVGSVGElement | null>(),
  theme: undefined as BlockTheme | undefined,
  context: undefined as PreviewContext | undefined,
}));

/** The script a block is for, so its words are the ones it has there: "change scene to", not "go to". */
export interface PreviewContext {
  program: Program;
  scene: SceneInfo;
}

const NOWHERE: PreviewContext = {
  program: { records: [], globals: [], functions: [], scripts: [] },
  scene: { nodes: {} },
};

const contextKeys = new WeakMap<PreviewContext, string>();
function contextKey(context: PreviewContext | undefined) {
  if (!context) return "";
  let key = contextKeys.get(context);
  if (key === undefined) {
    const { program, scene } = context;
    // What a block's words come from.
    const { app, scenes, pages, prefabs, subscenes } = scene;
    const names = program.functions.map((f) => [f.name, f.params.map((p) => p.name)]);
    const kept = program.globals.map((g) => [g.name, !!g.saved, g.storage]);
    key = JSON.stringify([app, scenes, pages, prefabs, subscenes, names, kept, program.stores]);
    contextKeys.set(context, key);
  }
  return key;
}
const { cache } = state;
const MAX_CACHED = 600;

interface Drawn {
  version: number;
  latest: SVGSVGElement;
  again: () => SVGSVGElement | null;
}

const pictures = kept(import.meta.hot, "pictures", () => ({
  version: 0,
  drawn: new WeakMap<SVGSVGElement, Drawn>(),
  listeners: new Set<() => void>(),
}));

export function forgetPreviews() {
  cache.clear();
  pictures.version++;
  emit(pictures.listeners);
}

export function onPreviewsChange(listener: () => void) {
  pictures.listeners.add(listener);
  return () => void pictures.listeners.delete(listener);
}

/** A picture in the colors of now: two block styles on one base share a theme, so its key can't tell. */
export function latestPreview(svg: SVGSVGElement): SVGSVGElement {
  const drawn = pictures.drawn.get(svg);
  if (!drawn) return svg;
  if (drawn.version !== pictures.version) {
    drawn.version = pictures.version;
    drawn.latest = drawn.again() ?? drawn.latest;
  }
  return drawn.latest;
}

const alive = (ws: Blockly.WorkspaceSvg) =>
  Blockly.Workspace.getById(ws.id) === ws && ws.getParentSvg()?.isConnected;

function workspace() {
  if (state.host && alive(state.host)) return state.host;
  state.host?.getInjectionDiv()?.parentElement?.remove();
  cache.clear();
  const div = document.createElement("div");
  Object.assign(div.style, {
    position: "fixed",
    left: "-10000px",
    top: "0",
    width: "1200px",
    height: "800px",
    visibility: "hidden",
    pointerEvents: "none",
  });
  document.body.append(div);
  state.host = Blockly.inject(div, {
    renderer: RENDERER,
    theme: themes.dark,
    sounds: false,
    trashcan: false,
    move: { scrollbars: false, drag: false, wheel: false },
  });
  setEditorHooks(state.host, {
    fillSlot: () => {},
    openDropdown: () => {},
    program: () => (state.context ?? NOWHERE).program,
    scene: () => (state.context ?? NOWHERE).scene,
  });
  // After its colors are in, which can be later than `forgetPreviews` was called.
  state.host.addChangeListener((event) => {
    if (event.type === Blockly.Events.THEME_CHANGE) forgetPreviews();
  });
  return state.host;
}

export function renderPreview(
  key: string,
  theme: BlockTheme,
  place: (workspace: Blockly.WorkspaceSvg) => void,
  scale = 0.6,
  context?: PreviewContext,
): SVGSVGElement | null {
  if (theme !== state.theme) {
    cache.clear();
    state.theme = theme;
  }
  const cacheKey = `${scale}:${key}:${contextKey(context)}`;
  const hit = cache.get(cacheKey);
  if (hit !== undefined || cache.has(cacheKey)) {
    // Kept in use order, so the oldest is the first one dropped.
    cache.delete(cacheKey);
    cache.set(cacheKey, hit!);
    return hit!;
  }
  let svg: SVGSVGElement | null = null;
  let failed = false;
  const ws = workspace();
  Blockly.Events.disable();
  state.context = context;
  try {
    if (ws.getTheme() !== themes[theme]) ws.setTheme(themes[theme]);
    ws.clear();
    place(ws);
    for (const block of ws.getBlocksByType("sp_var", false)) styleVariable(block);
    Blockly.renderManagement.triggerQueuedRenders();
    const box = ws.getBlocksBoundingBox();
    // The bounding box leaves out the outline's stroke.
    const pad = 2;
    const width = box.right - box.left + pad * 2;
    const height = box.bottom - box.top + pad * 2;
    if (box.right > box.left && box.bottom > box.top) {
      svg = document.createElementNS(Blockly.utils.dom.SVG_NS, "svg");
      svg.setAttribute(
        "class",
        `${ws.getRenderer().getClassName()} ${themes[theme].getClassName()}`,
      );
      svg.setAttribute("viewBox", `${box.left - pad} ${box.top - pad} ${width} ${height}`);
      svg.setAttribute("width", String(width * scale));
      svg.setAttribute("height", String(height * scale));
      for (const block of ws.getTopBlocks(false)) svg.append(block.getSvgRoot().cloneNode(true));
    }
  } catch (error) {
    // Not cached: mid hot update a block can fail once and draw fine after.
    failed = true;
    if (import.meta.env.DEV) console.error(error);
  } finally {
    ws.clear();
    Blockly.Events.enable();
  }
  if (failed) return null;
  cache.set(cacheKey, svg);
  if (svg)
    pictures.drawn.set(svg, {
      version: pictures.version,
      latest: svg,
      again: () => renderPreview(key, theme, place, scale, context),
    });
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!);
  return svg;
}

/** `boolean`: the block's value is true or false, so it's drawn as a hexagon, as it will be. */
export function previewOfState(
  state: Blockly.serialization.blocks.State,
  theme: BlockTheme,
  boolean = false,
  context?: PreviewContext,
) {
  return renderPreview(
    `${boolean}:${JSON.stringify(state)}`,
    theme,
    (ws) => {
      const top = Blockly.serialization.blocks.append(state, ws, { recordUndo: false });
      const hexagon = (block: Blockly.BlockSvg) => {
        block.setOutputShape(SHAPE.hexagon);
        void block.queueRender();
      };
      if (boolean && top.outputConnection) hexagon(top as Blockly.BlockSvg);
      // The canvas shapes and colors its empty slots after checking; a preview never is.
      for (const block of ws.getAllBlocks(false)) {
        if (block.isShadow()) styleShadow(block);
        if (block.type === "sp_binary") block.setOutputShape(binaryShape(block));
        const input = block.outputConnection?.targetConnection?.getParentInput();
        const parent = block.getParent();
        const fits = block.type === HOLE || !block.isShadow();
        if (fits && input && parent && slotTakesBoolean(parent, input.name)) hexagon(block);
      }
    },
    0.68,
    context,
  );
}

/** All of a script's blocks, where they are on its canvas. */
export function previewOfScript(
  script: Pick<NodeScript, "program" | "layout">,
  theme: BlockTheme,
  scale?: number,
) {
  setup();
  const { state } = withoutUndrawable(programToState(script.program, script.layout), script.layout);
  return renderPreview(
    `script:${JSON.stringify(state)}`,
    theme,
    (ws) => {
      for (const block of state.blocks?.blocks ?? [])
        Blockly.serialization.blocks.append(block, ws, { recordUndo: false });
    },
    scale,
  );
}

if (import.meta.hot) {
  // Pictures drawn before a renderer or definition update show the old blocks.
  window.addEventListener(CANVASES_RELOADED, forgetPreviews);
  import.meta.hot.dispose(() => window.removeEventListener(CANVASES_RELOADED, forgetPreviews));
}
