import {
  RiExpandWidthLine,
  RiPauseFill,
  RiPlayFill,
  RiRepeatLine,
  RiSkipBackFill,
  RiZoomInLine,
  RiZoomOutLine,
} from "@remixicon/react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { announce } from "@ui-sdk/core";
import { cn } from "@sprocket/ui/lib/utils";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { Toggle } from "@sprocket/ui/chrome/toggle";
import { Toolbar, ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { useCanvasDrags } from "@sprocket/ui/hooks/use-canvas-drags";
import {
  assetIdOf,
  assetRef,
  droppedAssetIds,
  hasAssetDrag,
  isImage,
} from "../../../project/assets.ts";
import { changesAt, eventHandlers } from "../../../project/eventEffects.ts";
import { eventsBetween, lengthOf, overlaysOf, playhead } from "../../../project/keyframes.ts";
import { locateNode, type SceneNode } from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { SnapToggle } from "../../../ui/SnapToggle.tsx";
import { setAnimationPreview } from "../../scene/animationPreview.ts";
import { openSpriteEditor } from "../../shell/dock/dock.ts";
import { useZoomTarget } from "../../shell/zoomTargets.ts";
import { PanelCommandItem } from "../PanelCommandItem.tsx";
import { takesFocus, useEngagedKeys } from "../useEngagedKeys.ts";
import { ANIMATION_COMMANDS, canPasteItems, type AnimationCommandId } from "./animationCommands.ts";
import {
  activeTimeline,
  createTimelineSession,
  timelineClipboard,
  type TimelineActions,
  type TimelineDraft,
  type TimelineSession,
} from "./session.ts";
import {
  addEvent,
  addFrames,
  copyItems,
  deleteItems,
  frameId,
  frameStep,
  insertFrames,
  itemBeside,
  itemNear,
  itemsOf,
  majorStep,
  moveItems,
  newLayerName,
  pasteItems,
  pickedEnd,
  pickedLayerSpan,
  pickedSpan,
  propsOf,
  renameEvent,
  reorder,
  sheetOf,
  shiftItems,
  snapNear,
  snapTargets,
  SNAPS,
  snapTo,
  spaceFrames,
  stretchFrames,
  stretchLayer,
  withLayerKeys,
  zoomed,
  type Direction,
  type Sheet,
  type Spacing,
} from "./timeline.ts";
import { TimelineLabels } from "./TimelineLabels.tsx";
import { PAD, RULER_ROW, type LaneDrop } from "./lanes.ts";
import { Playhead, RulerMarks, TimelineLanes } from "./TimelineLanes.tsx";
import { TimelineSide } from "./TimelineSide.tsx";
import { TimeText } from "./TimeText.tsx";

const say = (did: string, ids: ReadonlySet<string>) =>
  announce(`${did} ${ids.size} ${ids.size === 1 ? "item" : "items"}`);

/** How near, in pixels, a drag snaps to another item. */
const REACH = 6;

// Kept between animations and panel reopenings, like a zoom level.
let lastSnap = 0.05;
let lastSnapOn = false;
let lastPerSecond = 160;
let lastSpacing: Spacing = "even";

const commandOf = (id: AnimationCommandId) => ANIMATION_COMMANDS.find((c) => c.id === id)!;

const NAVIGATION: Partial<Record<string, Direction>> = {
  j: "previous",
  k: "next",
  ArrowUp: "up",
  ArrowDown: "down",
};

export function Timeline({
  sprite,
  animation,
  lead,
}: {
  sprite: SceneNode;
  animation: SceneNode;
  /** What goes first in the bar. */
  lead: ReactNode;
}) {
  const props = animation.props;
  const sheet = sheetOf(props);
  const loop = props.loop !== false;
  const length = lengthOf(props);
  const [session] = useState(createTimelineSession);
  const { clock, draft, flash } = session;
  const [playing, setPlaying] = useState(false);
  const [perSecond, setPerSecondState] = useState(lastPerSecond);
  const [snapStep, setSnapStepState] = useState(lastSnap);
  const [snapOn, setSnapOnState] = useState(lastSnapOn);
  const snap = snapOn ? snapStep : 0;
  const step = snap || 1 / 60;
  const [spacing, setSpacingState] = useState(lastSpacing);
  const [viewWidth, setViewWidth] = useState(0);
  const width = Math.max(viewWidth, PAD + (length + 0.5) * perSecond + 40);
  const shownLength = (width - PAD) / perSecond;
  const [picked, setPickedState] = useState<ReadonlySet<string>>(new Set());
  const pickedNow = useRef(picked);
  const setPicked = (next: ReadonlySet<string>) => {
    pickedNow.current = next;
    setPickedState(next);
  };
  // Focus that was on an item stays with the selection, wherever sorting or pasting puts it.
  const [first] = picked;
  useEffect(() => {
    const lanes = lanesRef.current;
    const active = lanes?.ownerDocument.activeElement;
    if (first && active?.closest("[data-item]") && lanes?.contains(active))
      lanes.querySelector<HTMLElement>(`[data-item="${first}"]`)?.focus({ preventScroll: true });
  }, [first]);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const lanesRef = useRef<HTMLDivElement>(null);
  const menuAt = useRef(0);
  const assets = useStudio((s) => s.project.assets);
  const images = (assets ?? []).filter(isImage);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const drags = useCanvasDrags();

  const setSnapOn = (on: boolean) => {
    lastSnapOn = on;
    setSnapOnState(on);
  };
  const setSnapStep = (n: number) => {
    lastSnap = n;
    setSnapStepState(n);
    setSnapOn(true);
  };
  const setSpacing = (s: Spacing) => {
    lastSpacing = s;
    setSpacingState(s);
  };

  // The lanes reach the panel's edge however short the animation is.
  const labelsWidth = () => labelsRef.current?.offsetWidth ?? 0;
  useEffect(() => {
    const el = scrollerRef.current;
    const labels = labelsRef.current;
    if (!el || !labels) return;
    const observer = new ResizeObserver(() =>
      setViewWidth(Math.max(0, el.clientWidth - labels.offsetWidth)),
    );
    observer.observe(el);
    observer.observe(labels);
    return () => observer.disconnect();
  }, []);

  // Several wheel events can land before a render, so each zoom builds on the last.
  const perSecondNow = useRef(perSecond);
  const zoomAnchor = useRef<{ time: number; offset: number } | null>(null);
  const zoomTo = (next: number, offset: number) => {
    const el = scrollerRef.current;
    const was = perSecondNow.current;
    if (!el || next === was) return;
    zoomAnchor.current = { time: (el.scrollLeft + offset - PAD) / was, offset };
    perSecondNow.current = next;
    lastPerSecond = next;
    setPerSecondState(next);
  };
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    const at = zoomAnchor.current;
    if (!el || !at) return;
    zoomAnchor.current = null;
    el.scrollLeft = Math.max(0, PAD + at.time * perSecond - at.offset);
  }, [perSecond]);

  // A pinch, or a wheel with Cmd or Ctrl (or any wheel over the ruler), zooms around the pointer.
  const zoomNow = useRef(zoomTo);
  useEffect(() => {
    zoomNow.current = zoomTo;
  });
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const at = (clientX: number) => clientX - el.getBoundingClientRect().left - labelsWidth();
    const wheel = (e: WheelEvent) => {
      const onRuler = (e.target as HTMLElement).closest?.("[data-ruler]");
      if (!e.ctrlKey && !e.metaKey && !(onRuler && Math.abs(e.deltaY) > Math.abs(e.deltaX))) return;
      e.preventDefault();
      zoomNow.current(zoomed(perSecondNow.current, e.deltaY), at(e.clientX));
    };
    // Safari and the desktop app's WebKit send pinches as gesture events, not Ctrl-wheel.
    let scale = 1;
    const gesture = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { scale: number; clientX: number };
      if (e.type === "gesturechange")
        zoomNow.current(
          zoomed(perSecondNow.current, -Math.log(g.scale / scale) * 100),
          at(g.clientX),
        );
      scale = e.type === "gesturestart" ? 1 : g.scale;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("gesturestart", gesture);
    el.addEventListener("gesturechange", gesture);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("gesturestart", gesture);
      el.removeEventListener("gesturechange", gesture);
    };
  }, []);

  // Zooming from a button or a key keeps the playhead where it is, or the middle if it's out of view.
  const zoomBy = (dir: 1 | -1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const head = PAD + clock.get() * perSecondNow.current - el.scrollLeft;
    const inView = head >= 0 && head <= viewWidth;
    zoomTo(zoomed(perSecondNow.current, dir * -30), inView ? head : viewWidth / 2);
  };
  const zoomToFit = () => {
    if (length <= 0 || !viewWidth) return;
    zoomTo(Math.min(2000, Math.max(10, (viewWidth - PAD - 24) / length)), 0);
    requestAnimationFrame(() => scrollerRef.current?.scrollTo({ left: 0 }));
  };
  useZoomTarget(rootRef, {
    zoom: zoomBy,
    reset: () => zoomTo(160, 0),
  });

  const latest = () => sheetOf(locateNode(store.state.project, animation.id)?.node.props ?? {});
  const write = (next: Sheet) => store.setProps(animation.id, propsOf(next));
  const setLength = (n: number) => store.setProp(animation.id, "length", n);
  const setTime = (t: number) => clock.set(Math.min(shownLength, Math.max(0, t)));
  const snapped = (t: number, free = false) => snapTo(t, free ? 0 : snap);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const from = { at: performance.now(), time: clock.get() };
    const events = latest().events;
    let played = from.time > 0 ? from.time : -1;
    const tick = (now: number) => {
      const elapsed = from.time + (now - from.at) / 1000;
      const at = playhead(elapsed, length, loop);
      const passed = eventsBetween(events, played, elapsed, length, loop);
      played = elapsed;
      if (passed.length) flash.set({ name: passed.at(-1)!.name, n: (flash.get()?.n ?? 0) + 1 });
      clock.set(at.time);
      if (at.done) return setPlaying(false);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // Restarting on every edit would stop it from moving.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, length, loop]);

  const togglePlay = () => {
    if (!playing && !loop && clock.get() >= length) clock.set(0);
    setPlaying(!playing);
  };

  // The Scene view shows the sprite at the playhead once it's moved off the start.
  const overlaid = sprite.children.some(
    (c) => c.type === "Animation" && overlaysOf(c).includes(animation.name),
  );
  const pictures = [
    ...new Set([...sheet.times, ...sheet.layers.flatMap((l) => l.keys.map((k) => k.time))]),
  ].sort((a, b) => a - b);
  const files = useStudio((s) => s.project.files);
  const bases = useStudio((s) => s.project.bases);
  const handlers = eventHandlers({ ...store.state.project, files, bases }, sprite.id);
  const pose = useRef<() => void>(() => {});
  // Moving the sprite shows it where it's put, until the playhead moves again.
  const posed = useRef({ time: -1, props: sprite.props });
  useEffect(() => {
    pose.current = () => {
      const now = clock.get();
      if (posed.current.time !== now) posed.current = { time: now, props: sprite.props };
      const events = (draft.get()?.sheet ?? sheet).events;
      const shows = playing || (now > 0 && posed.current.props === sprite.props);
      const changes = shows
        ? changesAt(handlers, sprite, { name: animation.name, events }, now)
        : undefined;
      session.changes.set(changes);
      // Between two of its pictures the sprite looks the same, so the Scene view has nothing to do.
      const time = overlaid ? now : (pictures.filter((t) => t <= now + 1e-9).at(-1) ?? 0);
      setAnimationPreview(
        playing || now > 0
          ? { spriteId: sprite.id, animation: animation.name, time, changes }
          : null,
      );
    };
    pose.current();
  });
  useEffect(() => {
    const stop = clock.subscribe(() => pose.current());
    const stopDraft = draft.subscribe(() => pose.current());
    return () => {
      stop();
      stopDraft();
      setAnimationPreview(null);
    };
  }, [clock, draft]);

  const eventAt = (t: number) => {
    const r = addEvent(latest(), snapped(t));
    write(r.sheet);
    setPicked(new Set([r.id]));
  };

  // A new layer at `at` among the layers, showing the images from the start.
  const insertLayer = (at: number, refs: string[] = []) => {
    setPicked(new Set());
    const layer = withLayerKeys(
      { name: newLayerName(sheet.layers), keys: [] },
      refs,
      0,
      frameStep(sheet.times),
    );
    write({ ...sheet, layers: [...sheet.layers.slice(0, at), layer, ...sheet.layers.slice(at)] });
  };
  const layerRefsAt = (layer: number, refs: string[], at: number) =>
    write({
      ...sheet,
      layers: sheet.layers.map((l, n) =>
        n === layer ? withLayerKeys(l, refs, at, frameStep(sheet.times)) : l,
      ),
    });
  const addFrameImages = (refs: string[]) => {
    if (refs.length) write(addFrames(sheet, refs));
  };
  const changeLayers = (layers: Sheet["layers"]) => {
    setPicked(new Set());
    write({ ...sheet, layers });
  };

  const droppedImages = (e: React.DragEvent) =>
    droppedAssetIds(e)
      .filter((id) => images.some((a) => a.id === id))
      .map(assetRef);

  // Images dragged in from Assets or Files land where they're dropped.
  const land = (key: string, refs: string[], e: React.DragEvent) => {
    const [first, second, n] = key.split(":");
    const at = snapped(timeAt(e.clientX), e.altKey);
    if (key === "image") write(insertFrames(sheet, refs, at));
    else if (first === "layer") layerRefsAt(Number(second), refs, at);
    else if (second === "image") insertLayer(0, refs);
    else if (second === "layer") insertLayer(Number(n) + 1, refs);
    else insertLayer(sheet.layers.length, refs);
  };
  const drop: LaneDrop = (key) => ({
    "data-dropping": dropOn === key || undefined,
    onDragOver: (e) => {
      if (!hasAssetDrag(e)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "copy";
      if (dropOn !== key) setDropOn(key);
    },
    onDragLeave: (e) => {
      if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
      setDropOn((on) => (on === key ? null : on));
    },
    onDrop: (e) => {
      if (!hasAssetDrag(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setDropOn(null);
      const refs = droppedImages(e);
      if (refs.length) land(key, refs, e);
    },
  });

  const deletePicked = () => {
    if (!pickedNow.current.size) return;
    say("Deleted", pickedNow.current);
    write(deleteItems(latest(), pickedNow.current));
    setPicked(new Set());
  };
  const spaceEvenly = () => write(spaceFrames(latest(), pickedNow.current, length));
  const selectAll = () => setPicked(new Set(itemsOf(sheet).map((i) => i.id)));
  const nudge = (by: number) => {
    const r = moveItems(latest(), pickedNow.current, by);
    write(r.sheet);
    setPicked(r.picked);
  };
  const copyPicked = () => {
    const items = copyItems(latest(), pickedNow.current, length);
    if (!items) return;
    timelineClipboard.set({ workspace: store.state.workspace, items });
    say("Copied", pickedNow.current);
  };
  const paste = () => {
    const copied = timelineClipboard.get();
    if (!copied || !canPasteItems()) return;
    const r = pasteItems(latest(), copied.items, clock.get());
    write(r.sheet);
    setPicked(r.picked);
    say("Pasted", r.picked);
  };
  const duplicate = () => {
    const now = latest();
    const items = copyItems(now, pickedNow.current, length);
    if (!items) return;
    const r = pasteItems(now, items, pickedEnd(now, pickedNow.current, length, step));
    write(r.sheet);
    setPicked(r.picked);
  };

  const actions: TimelineActions = {
    play: togglePlay,
    toStart: () => clock.set(0),
    toEnd: () => clock.set(length),
    addEvent: () => eventAt(clock.get()),
    hasPicked: () => pickedNow.current.size > 0,
    hasItems: () => itemsOf(latest()).length > 0,
    frameCount: () => latest().frames.length,
    selectAll,
    cut: () => {
      copyPicked();
      deletePicked();
    },
    copy: copyPicked,
    paste,
    duplicate,
    remove: deletePicked,
    spaceEvenly,
    zoomToFit,
  };
  useEffect(() => {
    activeTimeline.set(actions);
  });
  useEffect(() => () => activeTimeline.set(null), []);

  const timeAt = (clientX: number) => {
    const r = lanesRef.current!.getBoundingClientRect();
    return (clientX - r.left - PAD) / perSecondNow.current;
  };
  const underLabels = (el: Element) =>
    el === scrollerRef.current ? { left: labelsWidth(), top: 24 } : {};

  // The lanes in seconds, whose width grows with a drag past the end.
  const range = () => ({
    min: -PAD / perSecondNow.current,
    max: (lanesRef.current!.offsetWidth - PAD) / perSecondNow.current,
  });

  // While snapping is on, a drag also lands on other items, which shows as a line down the lanes.
  const landOn = (t: number, targets: readonly number[], free: boolean) =>
    snap && !free
      ? snapNear(t, targets, REACH / perSecondNow.current, snap)
      : { time: snapTo(t, 0), hit: undefined };
  const lander =
    (targets: () => readonly number[]) =>
    (value: number, { alt }: { alt: boolean }) => {
      const { time, hit } = landOn(value, targets(), alt);
      return { value: time, hit };
    };

  const scrub = (e: React.PointerEvent<HTMLElement>) => {
    setPlaying(false);
    const targets = [0, length, ...itemsOf(sheet).map((i) => i.time)];
    const to = (x: number, alt: boolean) => setTime(landOn(timeAt(x), targets, alt).time);
    to(e.clientX, e.altKey);
    const from = clock.get();
    drags.follow(e, {
      now: true,
      scroll: underLabels,
      onMove: ({ x, alt }) => to(x, alt),
      onEnd: ({ canceled, moved }) => canceled && moved && clock.set(from),
    });
  };

  const dragEnd = (e: React.PointerEvent<HTMLElement>, handle: HTMLElement) => {
    const targets = itemsOf(sheet).map((i) => i.time);
    drags.span(e, handle, {
      span: { id: "end", start: 0, end: length },
      track: lanesRef.current!,
      range,
      scroll: underLabels,
      land: lander(() => [...targets, clock.get()]),
      limits: { min: 0, size: 0.001 },
      onStep: ({ end, hit }) =>
        draft.set({ length: end, at: { time: end, hit: hit !== undefined } }),
      onDrop: ({ end }) => setLength(end),
      onEnd: () => draft.set(null),
      say: () => "Moved the end",
    });
  };

  // Dragging either end of the selected frames or layer keys stretches them, spaced the chosen way.
  const dragSpan = (e: React.PointerEvent<HTMLElement>, handle: HTMLElement) => {
    const start = latest();
    const layer = handle.dataset.layer === undefined ? undefined : Number(handle.dataset.layer);
    const from =
      layer === undefined
        ? pickedSpan(start, picked, length)
        : pickedLayerSpan(start, layer, picked, length);
    if (!from) return;
    const targets = snapTargets(start, picked, clock.get(), length);
    const stretched = (s: number, end: number) =>
      layer === undefined
        ? stretchFrames(start, from, s, end, spacing)
        : stretchLayer(start, layer, from, s, end, spacing);
    drags.span(e, handle, {
      span: { id: "picked", start: from.start, end: from.end },
      track: lanesRef.current!,
      range,
      scroll: underLabels,
      land: lander(() => targets),
      limits: { min: from.min, max: from.max, size: 0.01 * from.which.length },
      onStep: ({ start: s, end, hit }) =>
        draft.set({
          sheet: stretched(s, end),
          at: {
            time: handle.dataset.spanEdge === "start" ? s : end,
            hit: hit !== undefined,
          },
        }),
      onDrop: ({ start: s, end }) => {
        write(stretched(s, end));
        say("Stretched", picked);
      },
      onEnd: () => draft.set(null),
    });
  };

  // Picks follow Shift or Cmd as in a file list; a press on a picked item drags them all.
  const pressItem = (e: React.PointerEvent<HTMLElement>, el: HTMLElement) => {
    const id = el.dataset.item!;
    const adding = e.shiftKey || e.metaKey || e.ctrlKey;
    let chosen = picked;
    if (adding) {
      const next = new Set(picked);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setPicked(next);
      if (!next.has(id)) return;
      chosen = next;
    } else if (!picked.has(id)) {
      chosen = new Set([id]);
      setPicked(chosen);
    }
    const start = latest();
    const at = itemsOf(start).find((i) => i.id === id)?.time ?? 0;
    const targets = snapTargets(start, chosen, clock.get(), length);
    drags.span(e, el, {
      span: { id, start: at, end: at },
      track: lanesRef.current!,
      range,
      scroll: underLabels,
      land: lander(() => targets),
      limits: { min: 0 },
      onStep: ({ start: time, by, hit }) =>
        draft.set({
          sheet: shiftItems(start, chosen, by),
          at: { time, hit: hit !== undefined },
        }),
      onDrop: ({ by }) => {
        const r = moveItems(start, chosen, by);
        write(r.sheet);
        setPicked(r.picked);
        say("Moved", r.picked);
      },
      onEnd: ({ moved }) => {
        draft.set(null);
        if (!moved && !adding && chosen.size > 1) setPicked(new Set([id]));
      },
    });
  };

  // A drag on empty lanes picks every item it touches. A finger scrolls instead.
  const pressLanes = (e: React.PointerEvent<HTMLElement>) => {
    const adding = e.shiftKey || e.metaKey || e.ctrlKey;
    if (!adding) setPicked(new Set());
    if (e.pointerType === "touch") return;
    const lanes = lanesRef.current!;
    const inLanes = (x: number, y: number) => {
      const origin = lanes.getBoundingClientRect();
      return { x: x - origin.left, y: y - origin.top };
    };
    drags.lasso(e, {
      toCanvas: inLanes,
      items: () => {
        const origin = lanes.getBoundingClientRect();
        return [...lanes.querySelectorAll<HTMLElement>("[data-item]")].map((el) => {
          const r = el.getBoundingClientRect();
          const box = { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
          return { key: el.dataset.item!, box };
        });
      },
      selected: [...picked],
      scroll: underLabels,
      onStep: ({ box, keys }) => draft.set({ box, picked: new Set(keys) }),
      onSelect: (keys) => setPicked(new Set(keys)),
      onEnd: () => draft.set(null),
    });
  };

  const itemOf = (target: EventTarget) =>
    (target as HTMLElement).closest<HTMLElement>("[data-item]")?.dataset.item;

  const press = (e: React.PointerEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    const item = el.closest<HTMLElement>("[data-item]");
    const id = item?.dataset.item;
    if (e.button === 2) {
      menuAt.current = timeAt(e.clientX);
      if (id && !picked.has(id)) setPicked(new Set([id]));
      return;
    }
    if (e.button !== 0) return;
    const edge = el.closest<HTMLElement>("[data-span-edge]");
    if (edge) dragSpan(e, edge);
    else if (item) pressItem(e, item);
    else pressLanes(e);
  };

  // An event's name, or the picture a frame or key shows.
  const open = (id: string) => {
    const [kind, a, b] = id.split(":");
    if (kind === "event") return setRenaming(Number(a));
    const now = latest();
    const image =
      kind === "frame" ? now.frames[Number(a)] : now.layers[Number(a)]?.keys[Number(b)]?.image;
    const asset = image && assetIdOf(image);
    if (asset) openSpriteEditor(asset);
  };

  const goTo = (id: string | undefined, adding: boolean) => {
    if (!id) return;
    setPicked(new Set(adding ? [...pickedNow.current, id] : [id]));
    const el = lanesRef.current?.querySelector<HTMLElement>(`[data-item="${id}"]`);
    el?.focus({ preventScroll: true });
    reveal(el);
  };
  const reveal = (el: HTMLElement | null | undefined) => {
    const scroller = scrollerRef.current;
    if (!el || !scroller) return;
    const [r, view] = [el.getBoundingClientRect(), scroller.getBoundingClientRect()];
    const left = view.left + labelsWidth() + PAD;
    if (r.left < left) scroller.scrollLeft -= left - r.left;
    else if (r.left > view.right - 24) scroller.scrollLeft += r.left - view.right + 48;
    if (r.top < view.top + 24) scroller.scrollTop -= view.top + 24 - r.top;
    else if (r.bottom > view.bottom) scroller.scrollTop += r.bottom - view.bottom;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // Escape cancels the drag.
    if (drags.isDragging()) return;
    const target = e.target as HTMLElement;
    if (target.closest?.("input, textarea, [contenteditable], [role=combobox], [role=menu]"))
      return;
    const id = itemOf(target);
    // A button reached with Tab takes its own presses; one that was clicked leaves Space to Play.
    if (e.key === "Tab") tabbed.current = true;
    if (tabbed.current && (e.key === " " || e.key === "Enter") && !id && target.closest?.("button"))
      return;
    const inRow = !!target.closest?.("[data-row]");
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const some = pickedNow.current.size > 0;
    if (mod && !e.altKey && !e.shiftKey) {
      if (key === "a") selectAll();
      else if (key === "c" && some) copyPicked();
      else if (key === "x" && some) actions.cut();
      else if (key === "v" && canPasteItems()) paste();
      else if (key === "d" && some) duplicate();
      else return;
    } else if (mod || (inRow && (e.altKey || key === "Delete" || key === "Backspace"))) return;
    else if (key === " ") togglePlay();
    else if ((key === "Delete" || key === "Backspace") && some) deletePicked();
    else if (key === "Home") clock.set(0);
    else if (key === "End") clock.set(length);
    else if (key === "Escape" && some) setPicked(new Set());
    else if (e.shiftKey && e.code === "Digit1") zoomToFit();
    else if (key === "Enter" && id) {
      if (picked.size === 1 && picked.has(id)) open(id);
      else goTo(id, e.shiftKey);
    } else if (NAVIGATION[key] && !e.altKey) {
      const from = id && picked.has(id) ? id : [...pickedNow.current].at(-1);
      goTo(
        from ? itemBeside(sheet, from, NAVIGATION[key]) : itemNear(sheet, clock.get()),
        e.shiftKey,
      );
    } else if (key === "ArrowLeft" || key === "ArrowRight") {
      const by = (key === "ArrowLeft" ? -1 : 1) * step * (e.shiftKey ? 10 : 1);
      if (some && !target.closest?.("[data-playhead]")) nudge(by);
      else {
        setPlaying(false);
        setTime(snapTo(Math.max(0, clock.get() + by), 0));
      }
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const tabbed = useRef(false);
  const engage = useEngagedKeys(rootRef, onKeyDown);

  const grid = (every: number, strength: number) => ({
    image: `linear-gradient(to right, color-mix(in oklab, var(--fg) ${strength}%, transparent) 1px, transparent 1px)`,
    size: `${every * perSecond}px 100%`,
  });
  const lines = [
    grid(majorStep(perSecond), 9),
    // Closer than this, the snap steps are only a gray wash.
    ...(snap * perSecond >= 7 ? [grid(snap, 5)] : []),
  ];
  const snapLabel = SNAPS.find((s) => Math.abs(s.step - snapStep) < 1e-9)?.label ?? "";
  const framesPicked = sheet.times.filter((_, i) => picked.has(frameId(i))).length;

  return (
    <div
      ref={rootRef}
      className="@container flex size-full min-h-0 flex-col text-xs outline-none"
      tabIndex={-1}
      onFocusCapture={engage}
      onPointerDownCapture={(e) => {
        engage();
        // oxlint-disable-next-line react/immutability -- it's a ref, changed in an event
        tabbed.current = false;
        if (takesFocus(e.target)) rootRef.current?.focus({ preventScroll: true });
      }}
    >
      <Toolbar
        aria-label="Animation"
        className="h-9 shrink-0 gap-1.5 overflow-x-auto border-b px-2"
      >
        {lead}
        <div className="flex shrink-0 items-center border-l pl-1.5">
          <Hint label="Back to Start (Home)">
            <ToolbarButton
              size="icon-sm"
              variant="ghost"
              aria-label="Back to Start"
              onClick={() => clock.set(0)}
            >
              <RiSkipBackFill />
            </ToolbarButton>
          </Hint>
          <Hint label={playing ? "Pause (Space)" : "Play (Space)"}>
            <ToolbarButton
              size="icon-sm"
              variant="ghost"
              aria-label={playing ? "Pause" : "Play"}
              onClick={togglePlay}
            >
              {playing ? <RiPauseFill /> : <RiPlayFill />}
            </ToolbarButton>
          </Hint>
          <Hint label="Loop">
            <Toggle
              size="sm"
              aria-label="Loop"
              pressed={loop}
              onPressedChange={(on) => store.setProp(animation.id, "loop", on)}
            >
              <RiRepeatLine />
            </Toggle>
          </Hint>
        </div>
        <TimeText session={session} length={length} onTime={setTime} onLength={setLength} />
        <SnapToggle
          className="ml-auto shrink-0"
          on={snapOn}
          onOnChange={setSnapOn}
          amount={snapLabel}
          amounts={SNAPS.map((s) => s.label)}
          onAmount={(label) => {
            const found = SNAPS.find((s) => s.label === label);
            if (found) setSnapStep(found.step);
          }}
        />
        <div className="flex shrink-0 items-center">
          <Hint label="Zoom Out">
            <ToolbarButton
              size="icon-sm"
              variant="ghost"
              aria-label="Zoom Out"
              onClick={() => zoomBy(-1)}
            >
              <RiZoomOutLine />
            </ToolbarButton>
          </Hint>
          <Hint label="Zoom In">
            <ToolbarButton
              size="icon-sm"
              variant="ghost"
              aria-label="Zoom In"
              onClick={() => zoomBy(1)}
            >
              <RiZoomInLine />
            </ToolbarButton>
          </Hint>
          <Hint label="Zoom to Fit (⇧1)">
            <ToolbarButton
              size="icon-sm"
              variant="ghost"
              aria-label="Zoom to Fit"
              onClick={zoomToFit}
            >
              <RiExpandWidthLine />
            </ToolbarButton>
          </Hint>
        </div>
      </Toolbar>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto @md:flex-row @md:overflow-hidden">
        <div
          ref={scrollerRef}
          className="min-h-28 min-w-0 flex-1 shrink-0 overflow-auto @md:min-h-0 @md:shrink"
        >
          <div className="flex min-h-full min-w-max">
            <div
              ref={labelsRef}
              className="sticky left-0 z-30 w-32 shrink-0 border-r bg-background @2xl:w-48 @5xl:w-56"
            >
              <div className={cn(RULER_ROW, "sticky top-0 z-10 border-b bg-background")} />
              <TimelineLabels
                layers={sheet.layers.map((l) => l.name)}
                drop={drop}
                onAddEvent={actions.addEvent}
                onAddFrames={addFrameImages}
                onAddLayer={() => insertLayer(sheet.layers.length)}
                onAddKey={(n, ref) => layerRefsAt(n, [ref], snapped(clock.get()))}
                onRenameLayer={(n, name) =>
                  write({
                    ...sheet,
                    layers: sheet.layers.map((l, m) => (m === n ? { ...l, name } : l)),
                  })
                }
                onDeleteLayer={(n) => changeLayers(sheet.layers.filter((_, m) => m !== n))}
                onMoveLayer={(from, to) => {
                  if (to !== from && to !== from + 1) changeLayers(reorder(sheet.layers, from, to));
                }}
              />
            </div>

            <LaneArea session={session} width={width} perSecond={perSecond}>
              <ContextMenu>
                <ContextMenuTrigger
                  render={
                    <div
                      data-ruler
                      className={cn(
                        RULER_ROW,
                        "sticky top-0 z-20 cursor-ew-resize touch-none border-b bg-background",
                      )}
                      onPointerDown={(e) => {
                        menuAt.current = timeAt(e.clientX);
                        if (e.button !== 0) return;
                        const end = (e.target as HTMLElement).closest<HTMLElement>("[data-end]");
                        if (end) dragEnd(e, end);
                        else scrub(e);
                      }}
                      onDoubleClick={(e) => {
                        if ((e.target as HTMLElement).closest("[data-end]")) setLength(0);
                      }}
                    />
                  }
                >
                  <RulerMarks
                    session={session}
                    length={length}
                    shownLength={shownLength}
                    perSecond={perSecond}
                  />
                  <Playhead session={session} perSecond={perSecond} length={length} handle />
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuItem onClick={() => eventAt(menuAt.current)}>
                    Add Event Here
                  </ContextMenuItem>
                  <ContextMenuItem onClick={() => setTime(snapped(menuAt.current))}>
                    Move Playhead Here
                  </ContextMenuItem>
                  <ContextMenuItem
                    onClick={() => {
                      const t = snapped(menuAt.current);
                      if (t > 0) setLength(t);
                    }}
                  >
                    End Here
                  </ContextMenuItem>
                  <ContextMenuItem onClick={() => setLength(0)}>Automatic Length</ContextMenuItem>
                  <ContextMenuSeparator />
                  <PanelCommandItem command={commandOf("animation.zoomToFit")} />
                </ContextMenuContent>
              </ContextMenu>

              <ContextMenu>
                <ContextMenuTrigger
                  render={
                    <div
                      ref={lanesRef}
                      className="relative flex-1 bg-repeat-x"
                      style={{
                        backgroundImage: lines.map((l) => l.image).join(),
                        backgroundSize: lines.map((l) => l.size).join(),
                        backgroundPositionX: PAD,
                      }}
                      onPointerDown={press}
                      onDoubleClick={(e) => {
                        const id = itemOf(e.target);
                        if (id) open(id);
                      }}
                    />
                  }
                >
                  <TimelineLanes
                    session={session}
                    sheet={sheet}
                    picked={picked}
                    length={length}
                    perSecond={perSecond}
                    renaming={renaming}
                    onRename={(i, name) => {
                      if (name !== null) write(renameEvent(latest(), i, name));
                      setRenaming(null);
                    }}
                    drop={drop}
                  />
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <PanelCommandItem command={commandOf("animation.cut")} />
                  <PanelCommandItem command={commandOf("animation.copy")} />
                  <PanelCommandItem command={commandOf("animation.paste")} />
                  <PanelCommandItem command={commandOf("animation.duplicate")} />
                  <PanelCommandItem command={commandOf("animation.delete")} />
                  <ContextMenuSeparator />
                  <PanelCommandItem command={commandOf("animation.selectAll")} />
                  <PanelCommandItem
                    command={commandOf("animation.spaceEvenly")}
                    title={framesPicked >= 2 ? "Space Selected Frames Evenly" : undefined}
                  />
                  <ContextMenuSeparator />
                  <ContextMenuItem onClick={() => setTime(snapped(menuAt.current))}>
                    Move Playhead Here
                  </ContextMenuItem>
                  <ContextMenuItem onClick={() => eventAt(menuAt.current)}>
                    Add Event Here
                  </ContextMenuItem>
                  <ContextMenuItem
                    onClick={() => {
                      const t = snapped(menuAt.current);
                      if (t > 0) setLength(t);
                    }}
                  >
                    End Here
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
              <Playhead session={session} perSecond={perSecond} length={length} />
            </LaneArea>
          </div>
        </div>

        <TimelineSide
          session={session}
          sprite={sprite}
          animation={animation}
          sheet={sheet}
          picked={picked}
          images={images}
          spacing={spacing}
          onSpacing={setSpacing}
          onChange={write}
          onPicked={setPicked}
          onDelete={deletePicked}
          onSpace={spaceEvenly}
        />
      </div>
    </div>
  );
}

const reachOf = (draft: TimelineDraft | null) =>
  draft?.sheet ? Math.max(0, ...itemsOf(draft.sheet).map((i) => i.time)) : (draft?.length ?? 0);

/** As wide as the animation, and wider while a drag goes past its end. */
function LaneArea({
  session,
  width,
  perSecond,
  children,
}: {
  session: TimelineSession;
  width: number;
  perSecond: number;
  children: ReactNode;
}) {
  const past = useSyncExternalStore(session.draft.subscribe, () =>
    Math.max(width, Math.round(PAD + (reachOf(session.draft.get()) + 0.5) * perSecond)),
  );
  return (
    <div className="relative flex shrink-0 flex-col" style={{ width: past }}>
      {children}
    </div>
  );
}
