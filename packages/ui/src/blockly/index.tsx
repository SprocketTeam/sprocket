import * as Blockly from "blockly/core";
import { RiDeleteBinLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useEffect, useRef, useState, useSyncExternalStore, type Ref } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
  createMenuController,
} from "@sprocket/ui/chrome/context-menu";
import { Input } from "@sprocket/ui/chrome/input";
import { onPressClick } from "@sprocket/ui/lib/press";

export interface MenuExtras {
  alt?: { text: string; callback: () => void };
  submenu?: Option[];
  /** Why it's disabled, under its text. */
  disabledWhy?: string;
}

// Blockly keeps generateContextMenu out of its public types.
const blockMenu = (block: Blockly.BlockSvg) =>
  block as Blockly.BlockSvg & { generateContextMenu(e: Event): Option[] | null };

type Option = (
  | Blockly.ContextMenuRegistry.ContextMenuOption
  | Blockly.ContextMenuRegistry.LegacyContextMenuOption
  | { separator: true }
) &
  MenuExtras;

interface PendingMenu {
  options: Option[];
  openEvent: Event;
  at: { x: number; y: number };
  time: number;
}

type Dialog =
  | { kind: "alert"; message: string; done: () => void }
  | { kind: "confirm"; message: string; done: (ok: boolean) => void }
  | { kind: "prompt"; message: string; value: string; done: (value: string | null) => void };

let shortcutOf: (id: string) => string | undefined = () => undefined;

/** The key shown beside a menu item, by its registry id. */
export function setMenuShortcuts(lookup: (id: string) => string | undefined) {
  shortcutOf = lookup;
}

// Blockly calls in from outside React, so these live in a tiny store.
let pending: PendingMenu | null = null;
let menuOpen = false;
let dialog: Dialog | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function locate(e: Event, rect: Blockly.utils.Rect | undefined, ws: Blockly.WorkspaceSvg) {
  if (e instanceof MouseEvent) return { x: e.clientX, y: e.clientY };
  if (rect) {
    const at = Blockly.utils.svgMath.wsToScreenCoordinates(
      ws,
      new Blockly.utils.Coordinate(rect.left, rect.bottom),
    );
    return { x: at.x, y: at.y };
  }
  const box = ws.getParentSvg().getBoundingClientRect();
  return { x: box.left + 40, y: box.top + 40 };
}

function offerMenu(
  e: Event,
  options: Option[] | null,
  ws: Blockly.WorkspaceSvg,
  rect?: Blockly.utils.Rect,
) {
  if (!options?.length) return;
  const at = locate(e, rect, ws);
  pending = { options, openEvent: e, at, time: performance.now() };
  if (!(e instanceof MouseEvent)) {
    ws.getInjectionDiv()
      .closest('[data-slot="menu-context-trigger"]')
      ?.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: at.x,
          clientY: at.y,
        }),
      );
  }
}

export type DragPhase =
  | { phase: "start" }
  | { phase: "move"; delta: Blockly.utils.Coordinate }
  | { phase: "drop"; target: Blockly.IDragTarget | null; deleting: boolean }
  | { phase: "revert" };

export type DragEvent = DragPhase & { draggable: Blockly.IDraggable; event?: Event };

const dragListeners = new Map<Blockly.WorkspaceSvg, Set<(e: DragEvent) => void>>();
const activeDraggers = new Map<Blockly.WorkspaceSvg, SprocketDragger>();

export function onDrag(workspace: Blockly.WorkspaceSvg, listener: (e: DragEvent) => void) {
  let set = dragListeners.get(workspace);
  if (!set) dragListeners.set(workspace, (set = new Set()));
  set.add(listener);
  return () => {
    set.delete(listener);
    // A disposed workspace kept as a key would keep its whole SVG tree.
    if (!set.size) dragListeners.delete(workspace);
  };
}

export function isBlocklyMenuOpen() {
  return menuOpen;
}

export function isDragging(workspace: Blockly.WorkspaceSvg) {
  return activeDraggers.has(workspace);
}

function workspaceOf(draggable: Blockly.IDraggable) {
  const ws = (draggable as { workspace?: unknown }).workspace;
  return ws instanceof Blockly.WorkspaceSvg ? ws : null;
}

const fresh = new WeakSet<Blockly.IDraggable>();

/** A block just made to be dragged (out of a menu or a chip): cancelling its drag deletes it. */
export function dragsAsNew(block: Blockly.BlockSvg) {
  fresh.add(block);
}

export class SprocketDragger extends Blockly.dragging.Dragger {
  private finished = false;

  constructor(draggable: Blockly.IDraggable) {
    super(draggable);
    if (fresh.has(draggable)) this.revertShouldDelete = true;
  }

  private send(phase: DragPhase, event?: Event) {
    const ws = workspaceOf(this.draggable);
    if (!ws) return;
    // A throw here would leave the drag open, and the canvas saves nothing during a drag.
    for (const listener of dragListeners.get(ws) ?? [])
      try {
        listener({ ...phase, draggable: this.draggable, event });
      } catch (error) {
        console.error(error);
      }
  }

  private settle() {
    this.finished = true;
    fresh.delete(this.draggable);
    const ws = workspaceOf(this.draggable);
    if (ws && activeDraggers.get(ws) === this) activeDraggers.delete(ws);
  }

  override onDragStart(e?: PointerEvent | KeyboardEvent) {
    const draggable = super.onDragStart(e);
    const ws = workspaceOf(this.draggable);
    if (ws) activeDraggers.set(ws, this);
    this.send({ phase: "start" }, e);
    return draggable;
  }

  override onDrag(
    e: PointerEvent | KeyboardEvent | undefined,
    totalDelta: Blockly.utils.Coordinate,
  ) {
    if (this.finished) return;
    super.onDrag(e, totalDelta);
    this.send({ phase: "move", delta: totalDelta }, e);
  }

  override onDragEnd(e?: PointerEvent | KeyboardEvent) {
    // Cancelling the gesture after a revert ends the drag again; it's already over.
    if (this.finished) return;
    const target = this.dragTarget;
    const at =
      e instanceof PointerEvent ? new Blockly.utils.Coordinate(e.clientX, e.clientY) : null;
    const deleting =
      !!at &&
      Blockly.isDeletable(this.draggable) &&
      this.wouldDeleteDraggable(at, this.draggable as Blockly.IDraggable & Blockly.IDeletable);
    this.send({ phase: "drop", target, deleting }, e);
    this.settle();
    super.onDragEnd(e);
  }

  override onDragRevert(e?: PointerEvent | KeyboardEvent) {
    if (this.finished) return;
    this.send({ phase: "revert" }, e);
    this.settle();
    super.onDragRevert(e);
  }
}

let pointer: { x: number; y: number } | null = null;

export function pointerPosition() {
  return pointer;
}

const ARROWS: Record<string, Blockly.Direction | undefined> = {
  ArrowUp: Blockly.Direction.UP,
  ArrowDown: Blockly.Direction.DOWN,
  ArrowLeft: Blockly.Direction.LEFT,
  ArrowRight: Blockly.Direction.RIGHT,
};

function focusByKeyboard(block: Blockly.BlockSvg) {
  Blockly.keyboardNavigationController.setIsActive(true);
  Blockly.getFocusManager().focusNode(block);
}

/** Blockly's own keyboard move, which goes from one place the block fits to the next. */
function moveByKeyboard(
  block: Blockly.BlockSvg,
  direction: Blockly.Direction,
  e: KeyboardEvent,
  isNew: boolean,
) {
  const { mover } = Blockly.KeyboardMover;
  // A press drops it; on its own, the focus it takes away would cancel the move.
  const onPress = () => mover.finishMove();
  const stop = onDrag(block.workspace, ({ phase }) => {
    if (phase !== "drop" && phase !== "revert") return;
    stop();
    window.removeEventListener("pointerdown", onPress, { capture: true });
    queueMicrotask(() => Blockly.Events.setGroup(false));
  });
  if (isNew) dragsAsNew(block);
  focusByKeyboard(block);
  if (!mover.startMove(block, e)) {
    stop();
    Blockly.Events.setGroup(false);
    return;
  }
  window.addEventListener("pointerdown", onPress, { capture: true });
  mover.move(direction, e);
}

export function pickUp(
  block: Blockly.BlockSvg,
  from: PointerEvent,
  fresh = true,
  {
    dropOnRelease = false,
    onDrop,
    grab: held,
  }: {
    dropOnRelease?: boolean;
    onDrop?: () => void;
    /** Where the pointer holds the block, in workspace units from its corner. */
    grab?: { x: number; y: number };
  } = {},
) {
  const ws = block.workspace;
  class Carry extends SprocketDragger {
    constructor(draggable: Blockly.IDraggable) {
      super(draggable);
      this.revertShouldDelete = fresh;
    }

    /** Ends the drag and keeps the block, for the keyboard to go on with. */
    letGo(e: KeyboardEvent) {
      this.revertShouldDelete = false;
      this.onDragRevert(e);
    }
  }
  const grab = held ?? { x: 10 / ws.scale, y: 10 / ws.scale };
  const at = Blockly.utils.svgMath.screenToWsCoordinates(
    ws,
    new Blockly.utils.Coordinate(from.clientX, from.clientY),
  );
  block.moveTo(new Blockly.utils.Coordinate(at.x - grab.x, at.y - grab.y));
  const dragger = new Carry(block);
  dragger.onDragStart(from);

  const start = { x: from.clientX, y: from.clientY };
  // Picked up mid-drag (the button already down), any release drops it; from a press, a release
  // in place is a click and the block keeps following the pointer.
  const midDrag = from.type !== "pointerdown";
  const delta = (e: PointerEvent) =>
    new Blockly.utils.Coordinate(e.clientX - start.x, e.clientY - start.y);
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const onMove = (e: PointerEvent) => dragger.onDrag(e, delta(e));
  const onDown = (e: PointerEvent) => {
    // The drop is this click's whole job; Blockly mustn't also start a gesture.
    swallow(e);
    onPressClick(window, swallow);
    finish();
    try {
      dragger.onDrag(e, delta(e));
      dragger.onDragEnd(e);
    } finally {
      Blockly.Events.setGroup(false);
    }
    onDrop?.();
  };
  const onUp = (e: PointerEvent) => {
    if (midDrag || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) onDown(e);
  };
  const onKey = (e: KeyboardEvent) => {
    const arrow = ARROWS[e.key];
    const drops = e.key === "Enter" || e.key === " ";
    if (e.key !== "Escape" && !drops && !arrow) return;
    swallow(e);
    // The Enter that picked it may still be held.
    if (drops && e.repeat) return;
    finish();
    if (arrow) {
      dragger.letGo(e);
      moveByKeyboard(block, arrow, e, fresh);
      return;
    }
    try {
      if (drops) dragger.onDragEnd(e);
      else dragger.onDragRevert(e);
    } finally {
      Blockly.Events.setGroup(false);
    }
    if (!drops) return;
    onDrop?.();
    if (!block.isDeadOrDying()) focusByKeyboard(block);
  };
  function finish() {
    window.removeEventListener("pointermove", onMove, { capture: true });
    window.removeEventListener("pointerdown", onDown, { capture: true });
    window.removeEventListener("keydown", onKey, { capture: true });
    window.removeEventListener("pointerup", onUp, { capture: true });
  }
  window.addEventListener("pointermove", onMove, { capture: true });
  window.addEventListener("pointerdown", onDown, { capture: true });
  if (dropOnRelease) window.addEventListener("pointerup", onUp, { capture: true });
  window.addEventListener("keydown", onKey, { capture: true });
}

// Blockly has no Escape for a pointer drag: put the block back, then end the gesture.
function cancelDrag(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  for (const [ws, dragger] of activeDraggers) {
    if (!ws.isDragging()) continue;
    e.preventDefault();
    e.stopPropagation();
    dragger.onDragRevert(e);
    ws.cancelCurrentGesture();
  }
}

let installed = false;

export function installBlocklyChrome() {
  if (installed) return;
  installed = true;
  Blockly.registry.register(
    Blockly.registry.Type.BLOCK_DRAGGER,
    Blockly.registry.DEFAULT,
    SprocketDragger,
    true,
  );
  window.addEventListener(
    "pointermove",
    (e) => {
      pointer = { x: e.clientX, y: e.clientY };
    },
    { passive: true, capture: true },
  );

  Blockly.BlockSvg.prototype.showContextMenu = function (this: Blockly.BlockSvg, e: Event) {
    if (this.isShadow()) {
      let owner = this.getParent();
      while (owner?.isShadow()) owner = owner.getParent();
      owner?.showContextMenu(e);
      return;
    }
    const options = blockMenu(this).generateContextMenu(e);
    Blockly.ContextMenu.setCurrentBlock(this);
    offerMenu(e, options, this.workspace, this.getBoundingRectangle());
  };
  Blockly.WorkspaceSvg.prototype.showContextMenu = function (this: Blockly.WorkspaceSvg, e: Event) {
    if (this.isReadOnly() || this.isFlyout) return;
    const options = Blockly.ContextMenuRegistry.registry.getContextMenuOptions(
      { workspace: this, focusedNode: this },
      e,
    );
    this.configureContextMenu?.(options, e);
    offerMenu(e, options, this);
  };

  Blockly.dialog.setAlert((message, done) => {
    dialog = { kind: "alert", message, done: () => done?.() };
    emit();
  });
  Blockly.dialog.setConfirm((message, done) => {
    dialog = { kind: "confirm", message, done };
    emit();
  });
  Blockly.dialog.setPrompt((message, value, done) => {
    dialog = { kind: "prompt", message, value, done };
    emit();
  });

  window.addEventListener("keydown", cancelDrag, { capture: true });
}

const isRightPress = (e: MouseEvent) => e.button === 2 || (e.button === 0 && e.ctrlKey);

// A plain press on a canvas closes its block menu and carries on there: a drag, a pan, a box select.
export const pressesThroughBlockMenu = (e: PointerEvent) =>
  menuOpen &&
  e.button === 0 &&
  !isRightPress(e) &&
  e.target instanceof Element &&
  !!e.target.closest(".injectionDiv");

const offeredNow = () => (pending && performance.now() - pending.time < 1000 ? pending : null);

export function BlocklyCanvas({
  ref,
  className,
}: {
  ref: Ref<HTMLDivElement>;
  className?: string;
}) {
  const [menu, setMenu] = useState<PendingMenu | null>(null);
  const [open, setOpen] = useState(false);
  const [alt, setAlt] = useState(false);
  const [controller] = useState(() => createMenuController());
  const [point, setPoint] = useState<{ x: number; y: number }>();
  useEffect(() => {
    if (!open) return;
    const track = (e: KeyboardEvent) => setAlt(e.altKey);
    window.addEventListener("keydown", track, { capture: true });
    window.addEventListener("keyup", track, { capture: true });
    return () => {
      window.removeEventListener("keydown", track, { capture: true });
      window.removeEventListener("keyup", track, { capture: true });
    };
  }, [open]);
  const show = (offered: PendingMenu) => {
    setMenu(offered);
    setAlt(offered.openEvent instanceof MouseEvent && offered.openEvent.altKey);
    pending = null;
  };
  const items = (options: Option[], at: PendingMenu) =>
    options.map((option, i) => {
      if ("separator" in option && option.separator) return <ContextMenuSeparator key={i} />;
      const item = option as Exclude<Option, { separator: true }>;
      const text = typeof item.text === "string" ? item.text : item.text?.textContent;
      if (item.submenu)
        return (
          <ContextMenuSub key={i}>
            <ContextMenuSubTrigger
              disabled={!item.enabled}
              disabledWhy={item.enabled ? undefined : item.disabledWhy}
            >
              {text}
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="max-w-80 min-w-40">
              {items(item.submenu, at)}
            </ContextMenuSubContent>
          </ContextMenuSub>
        );
      const swapped = alt && item.alt;
      const keys = !swapped && "id" in item && item.id ? shortcutOf(item.id) : undefined;
      return (
        <ContextMenuItem
          key={i}
          disabled={!item.enabled}
          disabledWhy={item.enabled ? undefined : item.disabledWhy}
          onClick={(e) => {
            if (e.altKey && item.alt) return item.alt.callback();
            const scope = "scope" in item ? item.scope : {};
            const location = new Blockly.utils.Coordinate(at.at.x, at.at.y);
            (item.callback as (...args: unknown[]) => void)(
              scope,
              at.openEvent,
              e.nativeEvent,
              location,
            );
          }}
        >
          <span className="truncate">{swapped ? item.alt!.text : text}</span>
          {keys && <ContextMenuShortcut className="pl-4">{keys}</ContextMenuShortcut>}
        </ContextMenuItem>
      );
    });
  return (
    <ContextMenu
      controller={controller}
      modal={false}
      open={open}
      onOpenChange={(next) => {
        // Only open for options Blockly just offered; anywhere else, nothing (and no browser menu).
        const offered = next ? offeredNow() : null;
        if (next && !offered) return;
        if (offered) show(offered);
        menuOpen = next;
        setOpen(next);
      }}
    >
      <ContextMenuTrigger
        render={
          <div
            ref={(element) => {
              if (typeof ref === "function") return ref(element);
              if (ref) ref.current = element;
            }}
            // Blockly cancels a right-click on its canvas, and the trigger skips a canceled event.
            onContextMenu={({ nativeEvent: event }) => {
              const offered = offeredNow();
              if (!event.defaultPrevented || !offered) return;
              setPoint({ x: event.clientX, y: event.clientY });
              // Already open, it moves there with the new options.
              if (open) show(offered);
              else void controller.open({ event, focus: "popup" });
            }}
            className={cn("select-auto", className)}
          />
        }
      />
      <ContextMenuContent anchor={point} className="min-w-48">
        {menu && items(menu.options, menu)}
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function useBlockDrag(workspace: Blockly.WorkspaceSvg | null) {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (!workspace) return;
    setDragging(isDragging(workspace));
    return onDrag(workspace, (e) => {
      if (e.phase === "start") setDragging(true);
      else if (e.phase !== "move") setDragging(false);
    });
  }, [workspace]);
  return dragging;
}

export const dropZoneClass = cn(
  "pointer-events-none flex min-h-0 w-full basis-0 items-center justify-center rounded-lg border border-dashed transition-[background-color,border-color,color,flex-grow] duration-(--motion-enter) ease-(--motion-ease-out) [&_svg]:size-5",
  "data-hot:border-solid",
);

// Measured live: the zones resize while hovered, so a cached rect would drift from what's drawn.
export function dropZoneRect(element: HTMLElement | null | undefined) {
  const r = element?.getBoundingClientRect();
  return r && r.width > 0 ? new Blockly.utils.Rect(r.top, r.bottom, r.left, r.right) : null;
}

export function BlocklyDeleteZone({
  workspace,
  className,
}: {
  workspace: Blockly.WorkspaceSvg | null;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useBlockDrag(workspace);
  const [hot, setHot] = useState(false);
  if (!dragging && hot) setHot(false);

  useEffect(() => {
    if (!workspace) return;
    class Zone extends Blockly.DeleteArea {
      override id = "sprocketDeleteZone";
      override getClientRect() {
        return dropZoneRect(ref.current);
      }
      override onDragEnter(element: Blockly.IDraggable) {
        super.onDragEnter(element);
        setHot(true);
      }
      override onDragExit(element: Blockly.IDraggable) {
        super.onDragExit(element);
        setHot(false);
      }
      override onDrop(element: Blockly.IDraggable) {
        super.onDrop(element);
        setHot(false);
      }
    }
    const zone = new Zone();
    const { Capability } = Blockly.ComponentManager;
    workspace.getComponentManager().addComponent({
      component: zone,
      weight: 1,
      capabilities: [Capability.DELETE_AREA, Capability.DRAG_TARGET],
    });
    return () => {
      workspace.getComponentManager().removeComponent(zone.id);
    };
  }, [workspace]);

  return (
    <div
      ref={ref}
      aria-label="Delete"
      aria-hidden={!dragging}
      data-hot={hot || undefined}
      className={cn(
        dropZoneClass,
        "grow-3 border-destructive/40 bg-destructive/5 text-destructive/80",
        "data-hot:grow-4 data-hot:border-destructive data-hot:bg-destructive/15 data-hot:text-destructive",
        className,
      )}
    >
      <RiDeleteBinLine />
    </div>
  );
}

export function BlocklyDialogs() {
  const ask = useSyncExternalStore(
    subscribe,
    () => dialog,
    () => null,
  );
  return ask ? <BlocklyDialog key={ask.message} dialog={ask} /> : null;
}

function BlocklyDialog({ dialog: d }: { dialog: Dialog }) {
  const [open, setOpen] = useState(true);
  const [value, setValue] = useState(d.kind === "prompt" ? d.value : "");
  const [answered, setAnswered] = useState(false);
  // Closing, Cancel, and Escape all land here; Blockly hears back exactly once.
  const finish = (ok: boolean) => {
    if (answered) return;
    setAnswered(true);
    setOpen(false);
    if (d.kind === "alert") d.done();
    else if (d.kind === "confirm") d.done(ok);
    else d.done(ok ? value : null);
  };
  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => !o && finish(false)}
      onOpenChangeComplete={(o) => {
        if (!o && dialog === d) {
          dialog = null;
          emit();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {d.kind === "alert" ? "Heads up" : d.kind === "confirm" ? "Are you sure?" : "Name it"}
          </AlertDialogTitle>
          <AlertDialogDescription>{d.message}</AlertDialogDescription>
        </AlertDialogHeader>
        {d.kind === "prompt" && (
          <Input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && finish(true)}
          />
        )}
        <AlertDialogFooter>
          {d.kind !== "alert" && <AlertDialogCancel>Cancel</AlertDialogCancel>}
          <AlertDialogAction onClick={() => finish(true)}>OK</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

if (import.meta.hot) import.meta.hot.accept(() => location.reload());
