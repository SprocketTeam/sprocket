import { Runtime, SELF, type Report, type ReportOptions, type SceneHost } from "@sprocket/lang";
import * as Blockly from "blockly/core";
import { allNodes, findScript, NODE_TYPES, sceneInfo } from "../project/model.ts";
import { store } from "../project/store.ts";
import { getSetting } from "../settings.ts";
import { runningRuntime } from "../editor/scene/runner.ts";
import { questionsAt } from "../editor/scene/questions.ts";
import { projectStorage } from "../editor/projects/storage.ts";
import { formatValue } from "./formatValue.ts";
import { provideBlocksHost } from "./host.ts";
import { LITERALS, readExpr, readStatements, type BlockState } from "./serialize.ts";

// Outside a run, props read from the project; nothing a reporter does changes it.
function idleScene(scriptId: string): SceneHost | undefined {
  const ref = findScript(store.state.project, scriptId);
  const owner = ref?.node;
  if (!owner) return;
  const byName = new Map(allNodes(ref?.scene.root ?? null).map((n) => [n.name, n]));
  return {
    info: sceneInfo(store.state.project, ref?.scene, owner),
    get: (name, prop) => {
      const node = name === SELF ? owner : byName.get(name);
      if (!node) return undefined;
      return node.props[prop] ?? NODE_TYPES[node.type].props.find((p) => p.name === prop)?.default;
    },
    set: () => {},
  };
}

function evaluate(
  scriptId: string,
  block: Blockly.BlockSvg,
  options: ReportOptions,
): Promise<Report> {
  const program = findScript(store.state.project, scriptId)?.script.program;
  if (!program) return Promise.resolve({ ok: false, nodeId: block.id, message: "Nothing to run." });
  const state = Blockly.serialization.blocks.save(block, { addNextBlocks: false })!;
  const expr = readExpr(state as BlockState);
  const runtime =
    runningRuntime(scriptId) ??
    new Runtime(program, {
      scene: idleScene(scriptId),
      storage: projectStorage(),
      print: () => {},
    });
  return runtime.report(expr, options);
}

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function isColor(scriptId: string, block: Blockly.BlockSvg, value: string) {
  if (!HEX.test(value)) return false;
  const type = store.state.analyses[scriptId]?.checked.types.get(block.id);
  return !type || type.kind === "color";
}

let bubble: { element: HTMLElement; dismiss: () => void } | null = null;

export function dismissReport() {
  bubble?.dismiss();
}

function placeBubble(element: HTMLElement, block: Blockly.BlockSvg) {
  const rect = block.getBoundingRectangleWithoutChildren();
  const at = Blockly.utils.svgMath.wsToScreenCoordinates(
    block.workspace,
    new Blockly.utils.Coordinate((rect.left + rect.right) / 2, rect.bottom),
  );
  element.style.left = `${at.x}px`;
  element.style.top = `${at.y + 6}px`;
}

function makeBubble(block: Blockly.BlockSvg) {
  // A popped-out panel is in a window of its own.
  const element = block.getSvgRoot().ownerDocument.createElement("div");
  element.className = "sp-report";
  element.role = "status";
  return element;
}

function show(scriptId: string, block: Blockly.BlockSvg, report: Report) {
  dismissReport();
  const ws = block.workspace;
  const element = makeBubble(block);
  const { body, defaultView } = element.ownerDocument;
  const view = defaultView ?? window;
  // Scrolls inside, because the arrow sits outside the box.
  const content = element.ownerDocument.createElement("div");
  content.className = "sp-report-content";
  element.append(content);
  if (!report.ok) element.dataset[report.notice ? "notice" : "error"] = "";
  if (report.ok && typeof report.value === "string" && isColor(scriptId, block, report.value)) {
    const swatch = document.createElement("span");
    swatch.className = "sp-report-swatch";
    swatch.style.background = report.value;
    content.append(swatch, report.value);
  } else if (report.ok && report.value == null) {
    element.dataset.empty = "";
    content.textContent = "null";
  } else if (report.ok && typeof report.value === "string") {
    // The quotes are drawn by the styles, so only the text can be selected and copied.
    const text = document.createElement("q");
    text.textContent = report.value;
    content.append(text);
  } else content.textContent = report.ok ? formatValue(report.value) : report.message;
  placeBubble(element, block);
  const room = view.innerHeight - Number.parseFloat(element.style.top) - 24;
  content.style.maxHeight = `${Math.min(240, Math.max(60, room))}px`;
  body.append(element);

  const onWheel = (e: Event) => {
    if (!element.contains(e.target as Node)) dismiss();
  };
  const onPointer = (e: Event) => {
    if (!element.contains(e.target as Node)) dismiss();
  };
  const onChange = (e: Blockly.Events.Abstract) => {
    if (e.type === Blockly.Events.CLICK) return;
    if (e.type === Blockly.Events.VIEWPORT_CHANGE || !e.isUiEvent) dismiss();
  };
  const dismiss = () => {
    element.remove();
    view.removeEventListener("pointerdown", onPointer, true);
    view.removeEventListener("wheel", onWheel, true);
    ws.removeChangeListener(onChange);
    if (bubble?.element === element) bubble = null;
  };
  view.addEventListener("pointerdown", onPointer, true);
  view.addEventListener("wheel", onWheel, true);
  ws.addChangeListener(onChange);
  bubble = { element, dismiss };
}

/** The clicked reporter that waits for its value. There's one at a time. */
let waiting: { block: Blockly.BlockSvg; cancel: () => void } | null = null;

export function cancelWaiting() {
  waiting?.cancel();
}

/** Shows that a block waits, until the returned function is called or `stop` aborts. */
function wait(
  block: Blockly.BlockSvg,
  stop: AbortController,
  text = "Waiting… Click again to cancel",
): () => void {
  dismissReport();
  const ws = block.workspace;
  const root = block.getSvgRoot();
  const element = makeBubble(block);
  element.dataset.waiting = "";
  element.textContent = text;
  placeBubble(element, block);
  element.ownerDocument.body.append(element);
  root.classList.add("sp-waiting");

  const cancel = () => {
    end();
    stop.abort();
  };
  const onChange = (e: Blockly.Events.Abstract) => {
    if (e.type === Blockly.Events.VIEWPORT_CHANGE) placeBubble(element, block);
    else if (!e.isUiEvent) cancel();
  };
  const { workspace, running } = store.state;
  const unsubscribe = store.subscribe(() => {
    if (store.state.workspace !== workspace || store.state.running !== running) cancel();
  });
  // Another tab in front of the script leaves its canvas without a size.
  const canvas = ws.getParentSvg();
  const resize = new ResizeObserver(() => {
    const { width, height } = canvas.getBoundingClientRect();
    if (width && height) placeBubble(element, block);
    else cancel();
  });
  resize.observe(canvas);
  ws.addChangeListener(onChange);
  const end = () => {
    element.remove();
    root.classList.remove("sp-waiting");
    ws.removeChangeListener(onChange);
    unsubscribe();
    resize.disconnect();
    if (waiting === mine) waiting = null;
  };
  const mine = { block, cancel };
  waiting = mine;
  return end;
}

/** Works out a clicked reporter's value, and does what it takes to get it. */
async function run(scriptId: string, block: Blockly.BlockSvg) {
  const again = waiting?.block === block;
  cancelWaiting();
  if (again) return;
  const root = block.getSvgRoot();
  const { body } = root.ownerDocument;
  const stop = new AbortController();
  let end: (() => void) | undefined;
  root.classList.add("sp-reporting");
  const report = await evaluate(scriptId, block, {
    signal: stop.signal,
    onWait: () => (end = wait(block, stop)),
    questions: questionsAt({ container: body, block: root.getBoundingClientRect() }),
  });
  root.classList.remove("sp-reporting");
  end?.();
  if (!block.isDeadOrDying() && !(report.ok === false && report.cancelled))
    show(scriptId, block, report);
}

/** Runs a block once in the running project, from its menu, so nobody does it by accident. */
async function runBlock(scriptId: string, block: Blockly.BlockSvg) {
  const again = waiting?.block === block;
  cancelWaiting();
  const runtime = runningRuntime(scriptId);
  if (again || !runtime) return;
  const state = Blockly.serialization.blocks.save(block, { addNextBlocks: true })!;
  const root = block.getSvgRoot();
  const stop = new AbortController();
  let end: (() => void) | undefined;
  const report = await runtime.runBlocks(readStatements(state as BlockState), {
    signal: stop.signal,
    onWait: () => (end = wait(block, stop, "Running…")),
    questions: questionsAt({
      container: root.ownerDocument.body,
      block: root.getBoundingClientRect(),
    }),
  });
  end?.();
  if (!block.isDeadOrDying() && !report.ok && !report.cancelled) show(scriptId, block, report);
}

provideBlocksHost({
  isRunning: (scriptId) => !!runningRuntime(scriptId),
  runBlock: (scriptId, block) => void runBlock(scriptId, block),
  runsBlock: (block) => waiting?.block === block,
});

import.meta.hot?.dispose(() => {
  cancelWaiting();
  dismissReport();
});

export function enableReporting(workspace: Blockly.WorkspaceSvg, scriptId: string) {
  let pressedShadow = false;
  const svg = workspace.getParentSvg();
  const onPointerDown = (e: PointerEvent) => {
    const id = (e.target as Element).closest("[data-id]")?.getAttribute("data-id");
    // An empty slot is a shadow; clicking it opens the add-block menu instead.
    pressedShadow = !!id && !!workspace.getBlockById(id)?.isShadow();
  };
  const onChange = (e: Blockly.Events.Abstract) => {
    if (e.type !== Blockly.Events.CLICK) return;
    const click = e as Blockly.Events.Click;
    if (click.targetType !== "block" || !click.blockId || pressedShadow) return;
    if (!getSetting("blocks.showValues")) return;
    const block = workspace.getBlockById(click.blockId);
    // A typed-in value already shows what it is.
    if (!block?.outputConnection || block.isShadow() || LITERALS.has(block.type)) return;
    void run(scriptId, block);
  };
  svg.addEventListener("pointerdown", onPointerDown, { capture: true });
  workspace.addChangeListener(onChange);
  return () => {
    svg.removeEventListener("pointerdown", onPointerDown, { capture: true });
    workspace.removeChangeListener(onChange);
    if (waiting?.block.workspace === workspace) cancelWaiting();
    dismissReport();
  };
}
