import {
  RiAddLine,
  RiFocus3Line,
  RiFullscreenLine,
  RiZoomInLine,
  RiZoomOutLine,
} from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import {
  BlocklyCanvas,
  BlocklyDeleteZone,
  isDragging,
  onDrag,
  pointerPosition,
  useBlockDrag,
} from "@sprocket/ui/blockly";
import { Button } from "@sprocket/ui/chrome/button";
import * as Blockly from "blockly/core";
import { Debouncer } from "@tanstack/pacer";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { setKey, type FunctionDecl, type Program, type Type, type ValueSet } from "@sprocket/lang";
import {
  completionsAt,
  indexProgram,
  narrowTo,
  slotWantsBoolean,
  withoutBitwise,
  type Completion,
  type CompletionSet,
} from "../../blocks/completion.ts";
import {
  retypeLiteral,
  setChoices,
  fitChoice,
  fitForevers,
  setEditorHooks,
  SHAPE,
  binaryShape,
  logicValues,
  valueLogic,
  slotKey,
  slotShapes,
  styleShadow,
  styleVariable,
  reportsBoolean,
  slotTakesBoolean,
  type DropdownRequest,
  type ParamRequest,
} from "../../blocks/definitions.ts";
import { arrange } from "../../blocks/arrange.ts";
import { carryBlock } from "../../blocks/carry.ts";
import { setCanvasReload } from "../../blocks/canvases.ts";
import {
  type Layout,
  BLANK,
  CHOICE,
  HOLE,
  LITERALS,
  SCENE_MENU,
  lineage,
  programToState,
  stateToProgram,
  type BlockState,
  type WorkspaceState,
} from "../../blocks/serialize.ts";
import { withoutUndrawable } from "../../blocks/looseBlocks.ts";
import {
  inject,
  insert,
  openAdd,
  openInsert,
  editField,
  enableCanvasClicks,
  freeSpotInView,
  openSlot,
  pointOf,
  refocus,
  scriptOfWorkspace,
  setOpener,
  themes,
  type Anchor,
  type Placement,
  type Target,
} from "../../blocks/workspace.ts";
import { keepsSelection, restoreSelection, selectedBlocks } from "../../blocks/selection.ts";
import {
  fitMinimap,
  installPlugins,
  onMinimapMenu,
  refreshMinimap,
  setMinimap,
  syncMinimapTheme,
} from "../../blocks/plugins.ts";
import { useMinimapMenu } from "./MinimapMenu.tsx";
import { attachCanvas, canvasLoaded, takeReplayed } from "../../blocks/undoBridge.ts";
import { getSetting, onSettingsChange, useSetting } from "../../settings.ts";
import { useKeybindings } from "../../settings/keybindings.ts";
import { COMMANDS, commandShortcut } from "../shell/commands.ts";
import { findScript, sceneInfo } from "../../project/model.ts";
import { followVariables, freshFunctionName, saveFunction } from "../../project/refactor.ts";
import { renamedPublic } from "../../project/scopeRename.ts";
import { store, useStudio, type Analysis } from "../../project/store.ts";
import { currentWorkspace, useHasDebugger } from "../shell/workspaces.ts";
import { addRequest } from "../../extensions/requests.ts";
import { formatValue, literalText } from "../../blocks/formatValue.ts";
import type { PreviewContext } from "../../blocks/preview.ts";
import { enableReporting } from "../../blocks/report.ts";
import { runningRuntime } from "../scene/runner.ts";
import { showInlineValues } from "../../blocks/inlineValues.ts";
import { inlineValues } from "../../project/inlineValues.ts";
import { useBreakpoints, useConditions, useLogs } from "../../project/breakpoints.ts";
import { usePaused } from "../scene/debugger.ts";
import "../../extensions/devtools/blockMenu.ts";
import { Backpack, BackpackZone } from "./Backpack.tsx";
import { CompletionPopup } from "./CompletionPopup.tsx";
import { anchorTopLeft, rememberViewport, restoreViewport } from "./viewport.ts";
import { SearchMenu } from "../shell/SearchMenu.tsx";
import { ParamMenu } from "./ParamMenu.tsx";
import { afterShown, registerEditorFocus } from "../panels/scriptView.ts";
import { useZoomTarget } from "../shell/zoomTargets.ts";

export interface PopupChoice {
  set: CompletionSet;
  placement: Placement;
}

interface Popup {
  choices: PopupChoice[];
  index: number;
  at: Anchor;
  context: PreviewContext;
  restoreFocus: Blockly.ReturnEphemeralFocus;
}

const LOOSE_WARNING =
  'This isn\'t under an event handler ("when …") or function definition ("define" block), so it won\'t run or show up in TypeScript. Snap it into a script.';

function followSignatures(before: Program, after: Program): Program {
  let result = followVariables(before, after);
  // A pasted or duplicated define block gets its own name, so no call is ever ambiguous.
  for (const fn of after.functions) {
    if (before.functions.some((f) => f.id === fn.id)) continue;
    const others = { ...result, functions: result.functions.filter((f) => f.id !== fn.id) };
    if (!others.functions.some((f) => f.name === fn.name)) continue;
    const name = freshFunctionName(others, fn.name);
    result = {
      ...result,
      functions: result.functions.map((f) => (f.id === fn.id ? { ...f, name } : f)),
    };
  }
  for (const fn of after.functions) {
    const old = before.functions.find((f) => f.id === fn.id);
    if (!old || sameSignature(old, fn)) continue;
    const from = fn.params.map((p, i) => {
      const byName = old.params.findIndex((q) => q.name === p.name);
      if (byName >= 0) return byName;
      return fn.params.length === old.params.length ? i : -1;
    });
    const renamed = {
      ...result,
      functions: result.functions.map((f) => (f.id === fn.id ? old : f)),
    };
    result = saveFunction(
      renamed,
      { name: fn.name, params: fn.params, returns: fn.returns, from },
      fn.id,
    );
    result = {
      ...result,
      functions: result.functions.map((f) => (f.id === fn.id ? { ...f, body: fn.body } : f)),
    };
  }
  return result;
}

function sameSignature(a: FunctionDecl, b: FunctionDecl) {
  return (
    a.name === b.name &&
    JSON.stringify(a.params) === JSON.stringify(b.params) &&
    JSON.stringify(a.returns) === JSON.stringify(b.returns)
  );
}

const viewportKey = (scriptId: string) => `${store.state.workspace}:${scriptId}`;

const scriptScene = (scriptId: string) => {
  const ref = findScript(store.state.project, scriptId);
  return sceneInfo(store.state.project, ref?.scene, ref?.node);
};

const scriptOf = (scriptId: string) => findScript(store.state.project, scriptId)?.script.program;

export function BlockEditor({ scriptId }: { scriptId: string }) {
  const container = useRef<HTMLDivElement>(null);
  const { show: showMinimapMenu, menu: minimapMenu } = useMinimapMenu("blocks");
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  useZoomTarget(container, {
    zoom: (dir) => workspaceRef.current?.zoomCenter(dir),
    reset: () => {
      const workspace = workspaceRef.current;
      if (!workspace) return;
      workspace.setScale(workspace.options.zoomOptions.startScale);
      anchorTopLeft(workspace);
    },
  });
  // State too, so the delete zone can register with the workspace once it exists.
  const [workspace, setWorkspace] = useState<Blockly.WorkspaceSvg | null>(null);
  const [popup, setPopup] = useState<Popup | null>(null);
  const giveBackFocus = useRef<Blockly.ReturnEphemeralFocus>(null);
  const [dropdown, setDropdown] = useState<DropdownRequest | null>(null);
  const [paramMenu, setParamMenu] = useState<ParamRequest | null>(null);
  const analysis = useStudio((s) => s.analyses[scriptId]);
  const reveal = useStudio((s) => s.reveal);
  const allBreakpoints = useBreakpoints();
  const breakpoints = useHasDebugger() ? allBreakpoints[scriptId] : undefined;
  const conditions = useConditions()[scriptId];
  const logs = useLogs()[scriptId];
  const paused = usePaused();
  const pausedAt = paused?.scriptId === scriptId ? paused.blockId : null;
  const reloads = useStudio((s) => s.reloads[scriptId] ?? 0);
  const blockTheme = useStudio((s) => s.blockTheme);
  const loadingRef = useRef(false);
  // Until the canvas is back where it was, its scroll isn't worth remembering.
  const placedRef = useRef(false);
  const loadedRef = useRef<Blockly.WorkspaceSvg | null>(null);
  // Loose blocks this canvas can't draw now, kept as they were saved.
  const apartRef = useRef<Layout>({});
  const [hotReloads, setHotReloads] = useState(0);
  // A function made where someone clicked stays there, instead of going to the middle.
  const madeHere = useRef<typeof reveal>(null);
  // Blockly clamps scrolling to the canvas size, so a hidden tab waits until it has one.
  const sizeRef = useRef({ width: 0, height: 0 });
  const place = useEffectEvent(() => {
    const workspace = workspaceRef.current;
    const { width, height } = sizeRef.current;
    if (placedRef.current || !workspace || !width || !height) return;
    Blockly.svgResize(workspace);
    restoreViewport(viewportKey(scriptId), workspace);
    placedRef.current = true;
  });

  const openMinimapMenu = useEffectEvent((...args: Parameters<typeof showMinimapMenu>) =>
    showMinimapMenu(...args),
  );

  useEffect(() => {
    if (!container.current || !scriptOf(scriptId)) return;
    const workspace = inject(container.current, { size: "compact", theme: store.state.blockTheme });
    installPlugins();
    onMinimapMenu(workspace, (...args) => openMinimapMenu(...args));
    setMinimap(workspace, getSetting("canvas.minimap").blocks);
    const stopMinimap = onSettingsChange(() =>
      setMinimap(workspace, getSetting("canvas.minimap").blocks),
    );
    workspaceRef.current = workspace;
    scriptOfWorkspace.set(workspace, scriptId);
    setWorkspace(workspace);
    const stopFocus = registerEditorFocus(`blocks:${scriptId}`, () => {
      const focus = Blockly.getFocusManager();
      // The focus runs a couple of frames late, when this workspace may already be disposed.
      if (!focus.isRegistered(workspace)) return;
      if (!container.current?.offsetWidth || container.current.contains(document.activeElement))
        return;
      focus.focusTree(workspace);
    });
    // Text measures 0 wide in a hidden tab, so blocks drawn there come out squashed.
    let hidden = container.current.offsetWidth === 0;

    setEditorHooks(workspace, {
      fillSlot: (connection) => openSlot(workspace, connection),
      openDropdown: setDropdown,
      editParam: setParamMenu,
      variableValue: (name) => {
        const live = runningRuntime(scriptId)?.inspect().globals;
        if (live && name in live) return formatValue(live[name]);
        const start = scriptOf(scriptId)?.globals.find((g) => g.name === name)?.value;
        return start && literalText(start);
      },
      program: () => scriptOf(scriptId)!,
      scene: () => scriptScene(scriptId),
    });

    // Mid-edit (typing a name), reading waits longer, until the editor closes.
    let waitingOnEditor = false;
    const reader = new Debouncer(() => read(), { wait: () => (waitingOnEditor ? 250 : 60) });
    let signatureBase: Program | undefined;
    const read = () => {
      const script = scriptOf(scriptId);
      // Mid-drag, the preview marker hides whatever it wraps or sits above from saving; the
      // drop reads again.
      if (!script || isDragging(workspace)) return;
      const state = Blockly.serialization.workspaces.save(workspace) as WorkspaceState;
      const { program, aliases, loose, ...read } = stateToProgram(state, script);
      const layout = { ...apartRef.current, ...read.layout };
      // An undo or redo put calls and signatures back together already.
      if (takeReplayed(workspace)) {
        signatureBase = program;
        store.setScript(scriptId, program, layout, aliases, loose);
        return;
      }
      const base = signatureBase ?? script;
      const followed = followSignatures(base, program);
      const renames = renamedPublic(base, program);
      if (followed === program && !renames.length) {
        signatureBase = program;
        store.setScript(scriptId, program, layout, aliases, loose);
        return;
      }
      store.setScript(scriptId, program, layout, aliases, loose);
      // Mid-edit (typing a name), wait until the editor closes before touching calls.
      waitingOnEditor = Blockly.WidgetDiv.isVisible() || Blockly.DropDownDiv.isVisible();
      if (waitingOnEditor) {
        signatureBase = base;
        reader.maybeExecute();
        return;
      }
      signatureBase = followed;
      if (followed !== program)
        store.rewriteScript(scriptId, followed, undefined, { follows: true });
      store.followRenames(scriptId, renames);
    };
    const detachHistory = attachCanvas(scriptId, workspace, () => {
      reader.cancel();
      read();
    });
    setCanvasReload(workspace, () => {
      reader.cancel();
      // A canvas that didn't finish loading has less than the project does.
      if (!loadingRef.current) read();
      setHotReloads((n) => n + 1);
    });
    workspace.addChangeListener((event) => {
      if (event.type === Blockly.Events.VIEWPORT_CHANGE) {
        // A hidden tab measures 0 wide and Blockly clamps its scroll to that; don't keep it.
        if (loadingRef.current || !placedRef.current || hidden) return;
        rememberViewport(viewportKey(scriptId), workspace);
        return;
      }
      if (event.type === Blockly.Events.SELECTED) {
        const id = (event as Blockly.Events.Selected).newElementId;
        if (!id && keepsSelection(workspace)) return;
        store.selectBlock(id ? { scriptId, blockId: id } : null);
        return;
      }
      if (event.type === Blockly.Events.FINISHED_LOADING) signatureBase = undefined;
      const bubble = event.type === Blockly.Events.BUBBLE_OPEN;
      if (loadingRef.current || (event.isUiEvent && !bubble)) return;
      waitingOnEditor = false;
      reader.maybeExecute();
    });

    // Resizing a comment bubble fires no event; reading when the drag ends saves its size.
    const resized = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.(".blocklyResizeHandle")) reader.maybeExecute();
    };
    container.current.addEventListener("pointerup", resized, true);
    const stopResizeRead = () => container.current?.removeEventListener("pointerup", resized, true);

    const stopOpener = setOpener(workspace, (placements, index, at) => {
      const current = store.state.analyses[scriptId];
      const script = scriptOf(scriptId);
      if (!current || !script) return;
      const scene = scriptScene(scriptId);
      const { kind, features } = currentWorkspace();
      const choice = (placement: Placement): PopupChoice => {
        const all = completionsAt(script, current.checked, pointOf(placement.target), scene);
        const set = narrowTo(all, features.blocks);
        return { set: kind === "basic" ? withoutBitwise(set) : set, placement };
      };
      // One menu in place of another: the first one still holds focus, and only it can let go.
      giveBackFocus.current?.(false);
      // One-shot: picking closes the popup, and so does the popover's own close event.
      const focus = Blockly.getFocusManager();
      const release = focus.ephemeralFocusTaken()
        ? undefined
        : focus.takeEphemeralFocus(container.current!);
      let released = false;
      const restoreFocus: Blockly.ReturnEphemeralFocus = (restore) => {
        if (released) return;
        released = true;
        release?.(restore);
      };
      giveBackFocus.current = restoreFocus;
      setPopup({
        choices: placements.map(choice),
        index,
        at,
        context: { program: script, scene },
        restoreFocus,
      });
    });

    const stopDragRead = onDrag(workspace, (e) => {
      if (e.phase === "drop" || e.phase === "revert") setTimeout(() => reader.maybeExecute());
    });
    const stopCanvasClicks = enableCanvasClicks(workspace);
    const host = container.current;
    // Commands on "the selected block" mean this canvas's from here on.
    const claim = () => {
      if (store.state.selectedBlock?.scriptId === scriptId) return;
      const block = selectedBlocks(workspace).at(-1);
      if (block || store.state.selectedBlock)
        store.selectBlock(block ? { scriptId, blockId: block.id } : null);
    };
    host.addEventListener("focusin", claim);
    const stopReporting = enableReporting(workspace, scriptId);
    const resize = new ResizeObserver(([entry]) => {
      if (entry) sizeRef.current = entry.contentRect;
      const zero = !entry || entry.contentRect.width === 0 || entry.contentRect.height === 0;
      if (zero) {
        hidden = true;
        return;
      }
      const wasHidden = hidden;
      hidden = false;
      // First, so a block that fails to draw (here or in the minimap) can't leave the canvas
      // at its old size.
      Blockly.svgResize(workspace);
      try {
        if (wasHidden) remeasure(workspace);
        setMinimap(workspace, getSetting("canvas.minimap").blocks);
      } finally {
        if (wasHidden && placedRef.current) restoreViewport(viewportKey(scriptId), workspace);
        place();
        fitMinimap(workspace);
      }
    });
    resize.observe(container.current);
    return () => {
      reader.cancel();
      stopOpener();
      giveBackFocus.current?.(false);
      stopResizeRead();
      stopCanvasClicks();
      host.removeEventListener("focusin", claim);
      if (store.state.selectedBlock?.scriptId === scriptId) store.selectBlock(null);
      stopDragRead();
      stopReporting();
      stopFocus();
      stopMinimap();
      setMinimap(workspace, false);
      onMinimapMenu(workspace, null);
      resize.disconnect();
      detachHistory();
      workspace.dispose();
      workspaceRef.current = null;
      setWorkspace(null);
    };
    // The load effect below doesn't rerun for anything else, so a new canvas would stay empty.
  }, [scriptId]);

  useEffect(() => {
    const workspace = workspaceRef.current;
    const script = findScript(store.state.project, scriptId)?.script;
    if (!workspace || !script) return;
    loadingRef.current = true;
    const scroll = { x: workspace.scrollX, y: workspace.scrollY };
    const selected = selectedBlocks(workspace).map((block) => block.id);
    const canvas = workspace.getWorkspaceFocusTarget();
    const focused = !!Blockly.common.getSelected() && !keepsSelection(workspace);
    // Off the blocks about to go, or Blockly would move it to whatever is nearby.
    if (focused && selected.length && canvas) Blockly.getFocusManager().focusNode(canvas);
    // A reload isn't an edit: the canvas's own undo steps stay as they were.
    Blockly.Events.setRecordUndo(false);
    try {
      workspace.clear();
      const { state, apart } = withoutUndrawable(
        programToState(script.program, script.layout),
        script.layout,
      );
      apartRef.current = apart;
      Blockly.serialization.workspaces.load(state, workspace);
      const placed = Object.keys(script.layout ?? {}).filter((id) => !(id in apart));
      if (!placed.length) arrange(workspace);
      const tops = workspace.getTopBlocks(false);
      if (tops.length !== placed.length || tops.some((b) => !placed.includes(b.id))) {
        const state = Blockly.serialization.workspaces.save(workspace) as WorkspaceState;
        const read = stateToProgram(state, script.program);
        store.adoptCanvas(scriptId, read.program, { ...apart, ...read.layout });
      }
    } catch (error) {
      if (!hotReloads) throw error;
      // Still counts as loading, so the empty canvas isn't saved; the next update loads it again.
      console.error(error);
      return;
    } finally {
      Blockly.Events.setRecordUndo(true);
    }
    // A hot update makes a new canvas for a script that was reloaded before: it has no scroll to keep.
    const reloaded = loadedRef.current === workspace;
    loadedRef.current = workspace;
    if (reloaded) workspace.scroll(scroll.x, scroll.y);
    else {
      placedRef.current = false;
      requestAnimationFrame(() => place());
    }
    refreshMinimap(workspace);
    loadingRef.current = false;
    restoreSelection(workspace, selected);
    if (focused && selected.length) refocus(workspace);
    const current = store.state.analyses[scriptId];
    if (current) decorate(workspace, current, script.program);
    canvasLoaded(scriptId);
  }, [scriptId, reloads, hotReloads]);

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace || workspace.getTheme() === themes[blockTheme]) return;
    workspace.setTheme(themes[blockTheme]);
    syncMinimapTheme(workspace);
  }, [blockTheme]);

  const close = (restore: boolean) => {
    popup?.restoreFocus(restore);
    setPopup(null);
    // Opened from outside the canvas, there may be nothing to give focus back to.
    if (restore)
      setTimeout(() => {
        const workspace = workspaceRef.current;
        if (workspace && document.activeElement === document.body) refocus(workspace);
      });
  };

  useEffect(() => {
    const element = container.current;
    if (!element || (!dropdown && !popup && !paramMenu)) return;
    const onPointerDown = () => {
      if (dropdown) {
        dropdown.done(false);
        setDropdown(null);
      }
      if (paramMenu) {
        paramMenu.done(false);
        setParamMenu(null);
      }
      if (popup) close(false);
    };
    element.addEventListener("pointerdown", onPointerDown, { capture: true });
    return () => element.removeEventListener("pointerdown", onPointerDown, { capture: true });
  });

  useEffect(() => {
    const workspace = workspaceRef.current;
    const script = scriptOf(scriptId);
    if (workspace && analysis && script) decorate(workspace, analysis, script);
  }, [analysis, scriptId]);

  // Classes on the block's own path, so a block inside a marked one isn't marked too.
  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const marked = new Set(breakpoints ?? []);
    for (const block of workspace.getAllBlocks(false)) {
      const root = block.getSvgRoot();
      root.classList.toggle("sp-breakpoint", marked.has(block.id));
      root.classList.toggle("sp-conditional", marked.has(block.id) && !!conditions?.[block.id]);
      root.classList.toggle("sp-logpoint", marked.has(block.id) && !!logs?.[block.id]);
      root.classList.toggle("sp-paused", block.id === pausedAt);
    }
  }, [breakpoints, conditions, logs, pausedAt, reloads, hotReloads, analysis]);

  useEffect(() => {
    const workspace = workspaceRef.current;
    const script = scriptOf(scriptId);
    if (!workspace || !script || paused?.scriptId !== scriptId) return;
    const aliases = store.state.analyses[scriptId]?.aliases;
    const values = inlineValues(script, paused.snapshot, paused.blockId, aliases);
    showInlineValues(
      workspace,
      new Map([...values].map(([id, shown]) => [aliases?.get(id) ?? id, shown])),
    );
    return () => showInlineValues(workspace, new Map());
  }, [paused, scriptId, reloads, hotReloads, analysis]);

  // Waits for the tab being shown to take focus and for the canvas to restore its scroll.
  useEffect(() => {
    if (!reveal || reveal.scriptId !== scriptId) return;
    let cancelled = false;
    afterShown(() => {
      const workspace = workspaceRef.current;
      if (cancelled || !workspace || !container.current?.offsetWidth) return;
      const block = workspace.getBlockById(reveal.blockId);
      if (!block) return;
      const name = reveal.rename && block.getField("NAME");
      if (name) return editField(workspace, name);
      if (reveal === madeHere.current)
        workspace.scrollBoundsIntoView(block.getBoundingRectangleWithoutChildren());
      else workspace.centerOnBlock(block.id);
      Blockly.getFocusManager().focusNode(block);
    });
    return () => {
      cancelled = true;
    };
  }, [reveal, scriptId]);

  const pick = (completion: Completion, target: Target) => {
    const workspace = workspaceRef.current;
    if (!popup || !workspace) return;
    close(!completion.block || !!completion.requires);
    store.used(completion.key);
    if (completion.requires) {
      // Nothing changes until the extension is added; then the block comes, ready to drop.
      addRequest.set({
        id: completion.requires.id,
        onAdded: () => placeBlock(completion, target),
      });
      return;
    }
    placeBlock(completion, target, true);
  };

  const placeBlock = (completion: Completion, target: Target, editNow = false) => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    if (target.kind === "connection" && target.connection.getSourceBlock().isDeadOrDying()) return;
    if (completion.loose && target.kind === "connection")
      target = { kind: "top", at: freeSpotInView(workspace) };
    const carryFrom = target.kind === "top" ? pointerOnCanvas() : undefined;
    if (completion.action === "function") makeFunction(workspace, target);
    else if (completion.action === "variable")
      store.makeVariable(scriptId, target.kind === "top" ? target.at : freeSpotInView(workspace));
    else if (completion.action) store.openDialog({ kind: completion.action, scriptId });
    else if (completion.block && carryFrom) carry(workspace, target, completion.block, carryFrom);
    else if (completion.block && !insert(workspace, target, completion.block, { editNow }))
      refocus(workspace);
  };

  // One group from the new block to its drop, so one undo takes it back.
  const carry = (
    workspace: Blockly.WorkspaceSvg,
    target: Target,
    state: BlockState,
    from: PointerEvent,
    options?: Parameters<typeof carryBlock>[2],
  ) => {
    Blockly.Events.setGroup(true);
    const block = insert(workspace, target, state, { focus: false });
    if (block) return carryBlock(block, from, options);
    Blockly.Events.setGroup(false);
    refocus(workspace);
  };

  // Like dragging from Scratch's palette: a new block, held where the press left the menu.
  const dragOut = (completion: Completion, from: PointerEvent) => {
    const workspace = workspaceRef.current;
    if (!popup || !workspace || !completion.block) return;
    close(false);
    store.used(completion.key);
    const at = Blockly.utils.svgMath.screenToWsCoordinates(
      workspace,
      new Blockly.utils.Coordinate(from.clientX, from.clientY),
    );
    carry(workspace, { kind: "top", at }, completion.block, from, { dropOnRelease: true });
  };

  // By position, not `:hover`: the pointer is usually over the menu (in a portal), and right
  // after a dialog `:hover` is stale.
  const pointerOnCanvas = () => {
    const at = pointerPosition();
    const box = container.current?.getBoundingClientRect();
    if (!at || !box) return undefined;
    const inside = at.x >= box.left && at.x <= box.right && at.y >= box.top && at.y <= box.bottom;
    if (!inside) return undefined;
    return new PointerEvent("pointermove", { clientX: at.x, clientY: at.y });
  };

  const makeFunction = (workspace: Blockly.WorkspaceSvg, target: Target) => {
    const view = workspace.getMetricsManager().getViewMetrics(true);
    const at =
      target.kind === "top"
        ? { x: target.at.x, y: target.at.y }
        : { x: view.left + 40, y: view.top + 40 };
    store.makeFunction(scriptId, at);
    madeHere.current = store.state.reveal;
  };

  return (
    <div className="relative size-full">
      <BlocklyCanvas ref={container} className="absolute inset-0" />
      {minimapMenu}
      {workspace && <CanvasToolbar workspace={workspace} />}
      {popup && (
        <CompletionPopup
          choices={popup.choices}
          index={popup.index}
          at={popup.at}
          context={popup.context}
          onPick={pick}
          onDragOut={dragOut}
          onClose={close}
        />
      )}
      {dropdown && (
        <SearchMenu
          request={dropdown}
          onClose={(restore) => {
            dropdown.done(restore);
            setDropdown(null);
          }}
        />
      )}
      {paramMenu && (
        <ParamMenu
          request={paramMenu}
          program={scriptOf(scriptId)}
          onClose={(restore) => {
            paramMenu.done(restore);
            setParamMenu(null);
          }}
        />
      )}
    </div>
  );
}

const TYPED_REPORTERS = new Set([
  "sp_var",
  "sp_call",
  "sp_field",
  "sp_index",
  "sp_prop",
  "sp_method_value",
  "sp_static_value",
  "sp_static_field",
]);
const originalTooltips = new WeakMap<Blockly.Block, Blockly.Tooltip.TipInfo>();
// Only a change in what a slot asks for retypes its literal, so a mismatch made on purpose stays.
const lastExpected = new WeakMap<Blockly.Block, string>();

/** Fits the slot, and carries over what the canvas knows about its literal when a new one replaces it. */
function refit(block: Blockly.Block, set: ValueSet | undefined, changed = false) {
  if (block.isDisposed()) return;
  const connection = block.outputConnection?.targetConnection;
  fitChoice(block, set, changed);
  const now = connection?.targetBlock() as Blockly.BlockSvg | null | undefined;
  if (!now || now === block || !now.isShadow()) return;
  const expected = lastExpected.get(block);
  if (expected !== undefined) lastExpected.set(now, expected);
  styleShadow(now);
}

// Which known set each slot had, by its value's id: another one empties a menu it doesn't have.
const lastSet = new Map<string, string>();

function decorate(workspace: Blockly.WorkspaceSvg, analysis: Analysis, script: Program) {
  const messages = new Map<string, string[]>();
  for (const { nodeId, message } of analysis.checked.diagnostics) {
    const id = analysis.aliases.get(nodeId) ?? nodeId;
    const block = workspace.getBlockById(id);
    // Empty slots already look empty; outlining every new block would be noise.
    if (!block || (block.isShadow() && isEmptySlot(block))) continue;
    messages.set(id, [...(messages.get(id) ?? []), message]);
  }
  const loose = new Set(analysis.loose);

  const index = indexProgram(script);
  const membersOfTarget = (targetId: string | undefined, kind: "field" | "method") => {
    const type = targetId ? analysis.checked.types.get(targetId) : undefined;
    const classes = type?.kind === "instance" ? lineage(script.classes ?? [], type.name) : [];
    if (classes.length)
      return classes.flatMap((c) =>
        c.members.flatMap((m) => (m.kind === kind && !m.static ? [m.name] : [])),
      );
    if (type?.kind !== "record" || kind !== "field") return undefined;
    return script.records.find((r) => r.name === type.name)?.fields.map((f) => f.name);
  };
  const inScope = (statementId: string | undefined, writable: boolean) =>
    (statementId ? analysis.checked.scopes.get(statementId) : undefined)
      ?.filter((v) => !writable || !v.constant)
      .map((v) => v.name);

  if (!workspace.isDragging()) fitForevers(workspace.getAllBlocks(false));

  const retype: [Blockly.Block, Type][] = [];
  const shown: [Blockly.Block, Type][] = [];
  const slots: [Blockly.Block, ValueSet | undefined, boolean][] = [];
  for (const block of workspace.getBlocksByType("sp_binary", false)) {
    const known = logicValues(block).flatMap((v) => analysis.checked.types.get(v.id) ?? []);
    if (known.length)
      valueLogic.set(
        block,
        known.some((t) => t.kind !== "boolean" && t.kind !== "any"),
      );
    else valueLogic.delete(block);
  }
  const typing = Blockly.WidgetDiv.isVisible() || Blockly.DropDownDiv.isVisible();
  for (const block of workspace.getAllBlocks(false)) {
    // A literal's box stays put while someone types in it.
    if (block.outputConnection?.targetConnection && !typing) {
      const set = analysis.checked.values.get(block.id);
      const before = lastSet.get(block.id);
      if (set || analysis.checked.types.has(block.id)) {
        slots.push([block, set, !!set && before !== undefined && before !== setKey(set)]);
        if (set) lastSet.set(block.id, setKey(set));
        else lastSet.delete(block.id);
      }
    }
    if (block.isShadow()) {
      styleShadow(block);
      markProblem(block, messages.get(block.id)?.join("\n"));
      const expected = analysis.checked.expected.get(block.id);
      if (expected && LITERALS.has(block.type)) {
        const key = JSON.stringify(expected);
        const before = lastExpected.get(block);
        if (before !== undefined && before !== key) retype.push([block, expected]);
        else if (before === undefined && isHexText(block, expected)) shown.push([block, expected]);
        lastExpected.set(block, key);
      }
      const input = block.outputConnection?.targetConnection?.getParentInput();
      const parent = block.getParent();
      if (block.type === HOLE && input && parent) {
        const boolean =
          slotTakesBoolean(parent, input.name) ||
          slotWantsBoolean(script, analysis.checked, parent.id, input.name, index);
        const shape = boolean ? SHAPE.hexagon : SHAPE.round;
        slotShapes.set(slotKey(parent, input.name), shape);
        setOutputShape(block, shape);
      }
      continue;
    }

    const slot = block.outputConnection?.targetConnection?.getParentInput();
    const holder = block.getParent();
    if (slot && holder) {
      const boolean =
        slotTakesBoolean(holder, slot.name) ||
        slotWantsBoolean(script, analysis.checked, holder.id, slot.name, index);
      slotShapes.set(slotKey(holder, slot.name), boolean ? SHAPE.hexagon : SHAPE.round);
    }

    switch (block.type) {
      case "sp_var": {
        styleVariable(block);
        const names = inScope(analysis.statementOf.get(block.id), false);
        if (names) setChoices(block, "NAME", names);
        break;
      }
      case "sp_set": {
        const names = inScope(block.id, true);
        if (names) setChoices(block, "NAME", names);
        break;
      }
      case "sp_field":
      case "sp_set_field": {
        const fields = membersOfTarget(block.getInputTargetBlock("TARGET")?.id, "field");
        if (fields) setChoices(block, "NAME", fields);
        break;
      }
      case "sp_method_value":
      case "sp_method_call": {
        const methods = membersOfTarget(block.getInputTargetBlock("TARGET")?.id, "method");
        if (methods) setChoices(block, "METHOD", methods);
        break;
      }
    }

    if (block.type === "sp_binary") setOutputShape(block, binaryShape(block));
    if (TYPED_REPORTERS.has(block.type)) {
      const type = analysis.checked.types.get(block.id);
      const boolean = type ? type.kind === "boolean" : reportsBoolean(block);
      setOutputShape(block, boolean ? SHAPE.hexagon : SHAPE.round);
    }

    const root = block.getSvgRoot();
    const isLoose = !block.getParent() && loose.has(block.id);
    root.classList.toggle("sp-loose", isLoose);
    const problem = isLoose ? LOOSE_WARNING : messages.get(block.id)?.join("\n");
    markProblem(block, problem, !isLoose);
  }
  for (const [block, type] of retype) retypeLiteral(block, type);
  for (const [block, set, changed] of slots) if (changed) refit(block, set, true);
  // Same program either way, so it isn't an edit to undo.
  Blockly.Events.disable();
  try {
    for (const [block, type] of shown) retypeLiteral(block, type);
    for (const [block, set, changed] of slots) if (!changed) refit(block, set);
  } finally {
    Blockly.Events.enable();
  }
}

function isEmptySlot(block: Blockly.Block) {
  if (block.type === HOLE) return true;
  const picked = { [CHOICE]: "CHOICE", [SCENE_MENU]: "SCENE" }[block.type];
  return !!picked && ["", BLANK].includes(String(block.getFieldValue(picked)));
}

function markProblem(block: Blockly.BlockSvg, problem: string | undefined, outlined = true) {
  block.getSvgRoot().classList.toggle("sp-error", problem !== undefined && outlined);
  if (problem !== undefined) {
    if (!originalTooltips.has(block)) originalTooltips.set(block, block.tooltip);
    block.setTooltip(problem);
  } else if (originalTooltips.has(block)) {
    block.setTooltip(originalTooltips.get(block)!);
    originalTooltips.delete(block);
  }
}

// A color already written as hex shows as a swatch on load; anything else keeps its text.
function isHexText(block: Blockly.Block, expected: Type) {
  if (expected.kind !== "color" || block.type !== "sp_text") return false;
  const raw = String(block.getFieldValue("TEXT") ?? "").toLowerCase();
  return Blockly.utils.colour.parse(raw) === raw;
}

function setOutputShape(block: Blockly.BlockSvg, shape: number) {
  if (block.getOutputShape() === shape) return;
  block.setOutputShape(shape);
  void block.queueRender();
}

function CanvasToolbar({ workspace }: { workspace: Blockly.WorkspaceSvg }) {
  const zoom = (by: number) => workspace.zoomCenter(by);
  const dragging = useBlockDrag(workspace);
  const editable = !workspace.isReadOnly();
  const [saved, setSaved] = useState(0);
  const addButton = useSetting("blocks.addButton");
  const showBackpack = useSetting("canvas.backpack");
  const onLeft = useSetting("canvas.dropSide") === "left";
  const covered = dragging && !onLeft;
  const fit = useAltHeld();
  const addCommand = addButton === "insert" ? "blocks.insert" : "blocks.add";
  const bindings = useKeybindings();
  const addKeys = commandShortcut(
    COMMANDS.find((c) => c.id === addCommand)!,
    bindings,
  );
  const addButtonLabel = `${addButton === "insert" ? "Insert Block" : "Add Block"}${addKeys ? ` (${addKeys})` : ""}`;

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(0), 1000);
    return () => clearTimeout(timer);
  }, [saved]);

  return (
    <div className="pointer-events-none absolute inset-x-4 inset-y-3 z-10">
      <div
        aria-hidden={!dragging}
        className={cn(
          "absolute inset-y-0 flex w-11 flex-col gap-2 transition-opacity duration-(--motion-hover)",
          onLeft ? "left-0" : "right-0",
          !dragging && "opacity-0",
        )}
      >
        {editable && showBackpack && (
          <BackpackZone workspace={workspace} onSaved={() => setSaved((n) => n + 1)} />
        )}
        <BlocklyDeleteZone workspace={workspace} />
      </div>
      <div
        inert={covered}
        className={cn(
          "absolute inset-y-0 right-0 flex w-11 flex-col items-center gap-2 transition-opacity duration-(--motion-hover)",
          covered ? "opacity-0" : "*:pointer-events-auto",
        )}
      >
        {editable && (
          <ToolbarButton
            label={addButtonLabel}
            className="size-9 rounded-full border border-border bg-card shadow-sm [&_svg:not([class*='size-'])]:size-5"
            onClick={(e) => {
              const button = e.currentTarget;
              const inserted = addButton === "insert" && openInsert(workspace, button);
              if (!inserted) openAdd(workspace, undefined, button);
            }}
          >
            <RiAddLine />
          </ToolbarButton>
        )}
        {editable && showBackpack && <Backpack workspace={workspace} saved={saved > 0} />}
        <div className="mt-auto flex flex-col items-center gap-1 rounded-full border bg-card p-1 shadow-sm *:first:rounded-t-full *:last:rounded-b-full">
          <ToolbarButton label="Zoom in" onClick={() => zoom(1)}>
            <RiZoomInLine />
          </ToolbarButton>
          <ToolbarButton label="Zoom out" onClick={() => zoom(-1)}>
            <RiZoomOutLine />
          </ToolbarButton>
          <ToolbarButton
            label={fit ? "Zoom to Fit" : "Reset Zoom"}
            onClick={(e) => {
              if (fit || e.altKey) return zoomToFit(workspace);
              workspace.setScale(workspace.options.zoomOptions.startScale);
              anchorTopLeft(workspace);
            }}
          >
            {fit ? <RiFullscreenLine /> : <RiFocus3Line />}
          </ToolbarButton>
        </div>
      </div>
    </div>
  );
}

function useAltHeld() {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => setHeld(e.altKey);
    const release = () => setHeld(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", release);
    };
  }, []);
  return held;
}

function ToolbarButton({
  label,
  className,
  ...props
}: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      tooltip={label}
      tooltipSide="left"
      className={cn("text-muted-fg hover:text-fg", className)}
      {...props}
    />
  );
}

function remeasure(workspace: Blockly.WorkspaceSvg) {
  for (const block of workspace.getAllBlocks(false))
    for (const input of block.inputList) for (const field of input.fieldRow) field.forceRerender();
}

// Blockly's fills the view, so a short script came out huge; never past the starting zoom.
function zoomToFit(workspace: Blockly.WorkspaceSvg) {
  workspace.zoomToFit();
  const start = workspace.options.zoomOptions.startScale;
  if (workspace.scale > start) {
    workspace.setScale(start);
    workspace.scrollCenter();
  }
}
