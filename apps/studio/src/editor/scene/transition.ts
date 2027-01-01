import { easeAt, type Ease } from "@sprocket/lang";
import type { TransitionOrder } from "../../project/model.ts";
import type { Transition } from "../../project/session.ts";
import { transitionLength } from "../../project/transitionRules.ts";
import { currentSurfaces } from "../shell/surfaces.ts";
import { applyRules, ruledNames } from "./transitionNodes.ts";
import { cascadeTimes, cssEase, moveStep } from "./transitionTiming.ts";
import { motionReduced } from "../../motion.ts";

// Like the View Transitions API, but a node's name is its transition name: the old frame is
// frozen into a snapshot over the game, and whatever shares a name with the new frame glides
// from its old box to its new one while the two crossfade.

export const EASE = "cubic-bezier(0.2, 0, 0, 1)";
export const EASE_IN = "cubic-bezier(0.5, 0, 0.9, 0.4)";
// Even, so a slide is seen crossing the screen rather than mostly landing at once.
export const EASE_IN_OUT = "cubic-bezier(0.65, 0, 0.35, 1)";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Frozen {
  /** What's removed at the end: fixed over the stage, it clips to what shows. */
  outer: HTMLElement;
  /** What a kind animates or masks, inside `outer`. */
  host: HTMLElement;
  frame: HTMLElement;
}

export interface Snapshot extends Frozen {
  doc: Document;
  stage: HTMLElement;
  rect: DOMRect;
  old: Map<string, Box>;
  /** Advanced mode: a second copy holding only the nodes with their own part. */
  ruled: Frozen | null;
  /** Where the copies go instead of fixed over the page, like the transition editor's preview. */
  into?: HTMLElement;
}

export interface Playing {
  hosts: HTMLElement[];
  animations: Animation[];
  timer: number;
  stopped: boolean;
}

let active: Playing | null = null;
interface Press {
  x: number;
  y: number;
  /** The middle of the node pressed. */
  node: { x: number; y: number };
}
const lastPress = new WeakMap<Document, Press>();
const watched = new WeakSet<Document>();

const documents = () => [
  ...new Set([document, ...currentSurfaces().map((surface) => surface.ownerDocument)]),
];

/** Remembers where the player last pressed a game screen, which an iris can open from. */
export function watchPresses() {
  for (const doc of documents()) {
    if (watched.has(doc)) continue;
    watched.add(doc);
    doc.addEventListener(
      "pointerdown",
      (e) => {
        const target = e.target as Element | null;
        if (!target?.closest?.("[data-game]")) return;
        const r = (target.closest("[data-name]") ?? target).getBoundingClientRect();
        lastPress.set(doc, {
          x: e.clientX,
          y: e.clientY,
          node: { x: r.left + r.width / 2, y: r.top + r.height / 2 },
        });
      },
      true,
    );
  }
}

function stop(playing: Playing) {
  playing.stopped = true;
  clearTimeout(playing.timer);
  for (const animation of playing.animations) animation.cancel();
  for (const host of playing.hosts) host.remove();
}

export function cancelTransitions() {
  if (active) stop(active);
  active = null;
}

/** Freezes what's showing now, then plays the change into whatever draws on the next frame. */
export function beginTransition(t: Transition) {
  cancelTransitions();
  const stages = documents().flatMap((doc) => [
    ...doc.querySelectorAll<HTMLElement>("[data-game]"),
  ]);
  active = play(t, stages, 40);
}

/** The same on one stage, like the transition editor's preview: change the stage right after.
 * The copies go in `into`, which sits over the stage, so they scroll with it. */
export function previewTransition(t: Transition, stage: HTMLElement, into: HTMLElement) {
  const playing = play(t, [stage], 1, into);
  return () => {
    if (playing) stop(playing);
  };
}

function play(t: Transition, stages: HTMLElement[], layer: number, into?: HTMLElement) {
  const reduced = motionReduced();
  const kind = reduced ? "fade" : t.kind;
  const duration = t.seconds * 1000;
  // Reduce Motion plays a plain fade, so nodes' own parts are left out too.
  const rules = reduced ? [] : t.rules;
  const { shown, skip } = ruledNames(rules);
  const snapshots: Snapshot[] = [];
  for (const stage of stages) {
    const scopes = scopesIn(stage, t.within);
    if (!scopes.length) continue;
    const old =
      kind === "morph" || kind === "cascade" || rules.length
        ? boxes(named(scopes))
        : new Map<string, Box>();
    const base = freeze(stage, t.within, layer, into);
    for (const name of skip) for (const el of named([base.frame]).get(name) ?? []) hide(el);
    snapshots.push({
      doc: stage.ownerDocument,
      stage,
      rect: stage.getBoundingClientRect(),
      old,
      ...base,
      ruled: rules.length ? only(freeze(stage, t.within, layer + 1, into), shown) : null,
      into,
    });
  }
  if (!snapshots.length) return null;
  const animations: Animation[] = [];
  const playing: Playing = {
    hosts: snapshots.flatMap((s) => (s.ruled ? [s.outer, s.ruled.outer] : [s.outer])),
    animations,
    stopped: false,
    timer: 0,
  };
  playing.timer = window.setTimeout(
    () => stop(playing),
    transitionLength(t.seconds, rules) * 1000 + 50,
  );
  // Reduce Motion keeps the plain fade's own curve too: no bounce or overshoot.
  const ease = reduced ? "auto" : t.ease;
  const curve = (own: string) => (ease === "auto" ? own : cssEase(ease));
  const timing = { duration, easing: curve(EASE), fill: "forwards" } as const;
  const step = moveStep(t.toward, t.direction);
  requestAnimationFrame(() => {
    if (playing.stopped) return;
    for (const s of snapshots) {
      const stage = into || s.stage.isConnected ? s.stage : closestStage(s);
      const scopes = stage ? scopesIn(stage, t.within) : [];
      const move = { x: step.x * s.rect.width, y: step.y * s.rect.height };
      if (kind === "fade" || kind === "morph")
        animations.push(s.host.animate({ opacity: [1, 0] }, timing));
      if (kind === "morph") morph(s, scopes, timing, animations, skip);
      if (kind === "slide") {
        const even = { ...timing, easing: curve(EASE_IN_OUT) };
        animations.push(
          s.frame.animate({ translate: ["0px 0px", `${move.x}px ${move.y}px`] }, even),
          ...scopes.map((scope) => {
            const { x, y } = frameOf(scope).toLocal(-move.x, -move.y);
            return scope.animate({ translate: [shifted(scope, x, y), shifted(scope, 0, 0)] }, even);
          }),
        );
      }
      if (kind === "cascade")
        cascade(s, scopes, animations, {
          duration,
          move,
          stagger: t.stagger * 1000,
          order: t.order,
          enter: curve(EASE),
          leave: curve(EASE_IN),
          skip,
        });
      if (kind === "iris") iris(s, t, duration, ease);
      if (kind === "dip") dip(s, t.color, duration, ease, animations);
      if (kind === "wipe") wipe(s, step, duration, ease);
      if (kind === "dots") dots(s, duration, ease);
      if (kind === "blinds")
        blinds(s, step, duration, t.stagger * 1000, curve(EASE_IN_OUT), animations);
      if (kind === "zoom")
        animations.push(
          s.host.animate(
            { scale: [1, t.zoom], opacity: [1, 0], filter: ["blur(0px)", `blur(${t.blur}px)`] },
            { ...timing, easing: curve(EASE_IN) },
          ),
        );
      if (kind === "door") door(s, step, duration, curve(EASE_IN), animations);
      if (s.ruled && stage)
        applyRules(s, stage, scopes, rules, {
          seconds: t.seconds,
          within: t.within,
          direction: t.direction,
          layer: layer + 1,
          slide: kind === "slide" ? { ...timing, easing: curve(EASE_IN_OUT) } : null,
          move,
          playing,
          textLines: t.textLines,
        });
    }
  });
  return playing;
}

const hide = (el: HTMLElement) => {
  el.style.visibility = "hidden";
};

/** Hides all of a copy but the named nodes (and what's inside them). */
function only(frozen: Frozen, names: Set<string>): Frozen {
  frozen.frame.style.visibility = "hidden";
  frozen.frame.style.background = "transparent";
  for (const [name, els] of named([frozen.frame]))
    if (names.has(name)) for (const el of els) el.style.visibility = "visible";
  return frozen;
}

export function scopesIn(stage: HTMLElement, within: string): HTMLElement[] {
  if (!within) return [stage];
  return [...stage.querySelectorAll<HTMLElement>(`[data-node="${CSS.escape(within)}"]`)];
}

// The new frame may draw on a new stage (a scene change can remount it): take the one that sits
// where the old one did.
function closestStage(s: Snapshot): HTMLElement | undefined {
  const overlap = (r: DOMRect) =>
    Math.max(0, Math.min(r.right, s.rect.right) - Math.max(r.left, s.rect.left)) *
    Math.max(0, Math.min(r.bottom, s.rect.bottom) - Math.max(r.top, s.rect.top));
  let best: HTMLElement | undefined;
  let most = 0;
  for (const stage of s.doc.querySelectorAll<HTMLElement>("[data-game]")) {
    const area = overlap(stage.getBoundingClientRect());
    if (area > most) [best, most] = [stage, area];
  }
  return best;
}

const topNodes = (stage: HTMLElement) => [
  ...stage.querySelectorAll<HTMLElement>("[data-node]:not([data-node] *)"),
];

/** The copy leaves the page around the stage, and the rule that sets the project's font. */
function keepText(stage: HTMLElement, frame: HTMLElement) {
  const { color, colorScheme, fontFamily, fontSize } = getComputedStyle(stage);
  Object.assign(frame.style, { color, colorScheme, fontFamily, fontSize });
  const copies = topNodes(frame);
  topNodes(stage).forEach((el, i) => {
    copies[i]!.style.fontFamily = getComputedStyle(el).fontFamily;
  });
}

/** A copy of the stage, fixed over it (or filling `into`); for a subscene, only the subscene's part. */
export function freeze(
  stage: HTMLElement,
  within: string,
  layer: number,
  into?: HTMLElement,
): Frozen {
  const doc = stage.ownerDocument;
  const rect = stage.getBoundingClientRect();
  const room = into?.getBoundingClientRect();
  const clip = room
    ? { x: room.left, y: room.top, w: room.width, h: room.height }
    : visibleBox(stage);
  const keep = within ? scopesIn(stage, within) : [];
  for (const el of keep) el.setAttribute("data-ghost-keep", "");
  const frame = stage.cloneNode(true) as HTMLElement;
  keepText(stage, frame);
  for (const el of keep) el.removeAttribute("data-ghost-keep");
  if (within) {
    const kept = new Set(frame.querySelectorAll("[data-ghost-keep]"));
    const chain = new Set<Element>();
    for (const el of kept)
      for (let at: Element | null = el; at && at !== frame; at = at.parentElement) chain.add(at);
    const prune = (el: Element) => {
      for (const child of Array.from(el.children))
        if (!chain.has(child)) child.remove();
        else if (!kept.has(child)) prune(child);
    };
    prune(frame);
    frame.style.background = "transparent";
  }
  for (const el of [frame, ...frame.querySelectorAll("*")]) {
    for (const attr of ["data-node", "data-stage", "data-game", "data-focusable", "data-focused"])
      el.removeAttribute(attr);
    el.removeAttribute("id");
    el.removeAttribute("tabindex");
  }
  Object.assign(frame.style, {
    position: "absolute",
    left: `${rect.left - clip.x}px`,
    top: `${rect.top - clip.y}px`,
    margin: "0",
  });
  const outer = doc.createElement("div");
  outer.inert = true;
  outer.setAttribute("aria-hidden", "true");
  Object.assign(outer.style, {
    position: into ? "absolute" : "fixed",
    left: into ? "0" : `${clip.x}px`,
    top: into ? "0" : `${clip.y}px`,
    width: `${clip.w}px`,
    height: `${clip.h}px`,
    overflow: "hidden",
    pointerEvents: "none",
    zIndex: String(layer),
    borderRadius: stage.parentElement ? getComputedStyle(stage.parentElement).borderRadius : "",
  });
  const host = doc.createElement("div");
  Object.assign(host.style, { position: "absolute", inset: "0", overflow: "hidden" });
  host.append(frame);
  outer.append(host);
  (into ?? doc.body).append(outer);
  return { outer, host, frame };
}

// The part of the stage that shows, inside the panels that scroll or clip it.
function visibleBox(el: HTMLElement): Box {
  const r = el.getBoundingClientRect();
  let [left, top, right, bottom] = [r.left, r.top, r.right, r.bottom];
  for (let at = el.parentElement; at && at !== at.ownerDocument.body; at = at.parentElement) {
    if (getComputedStyle(at).overflow === "visible") continue;
    const p = at.getBoundingClientRect();
    [left, top] = [Math.max(left, p.left), Math.max(top, p.top)];
    [right, bottom] = [Math.min(right, p.right), Math.min(bottom, p.bottom)];
  }
  return { x: left, y: top, w: Math.max(0, right - left), h: Math.max(0, bottom - top) };
}

/** Each name drawn inside the scopes, with every copy of it (a node draws once per draw layer). */
export function named(scopes: HTMLElement[]): Map<string, HTMLElement[]> {
  const found = new Map<string, HTMLElement[]>();
  for (const scope of scopes)
    for (const el of scope.querySelectorAll<HTMLElement>("[data-name]")) {
      if (el.checkVisibility && !el.checkVisibility()) continue;
      const name = el.dataset.name!;
      found.set(name, [...(found.get(name) ?? []), el]);
    }
  return found;
}

// Only the outermost of the names both sides share move: a child already rides along with its parent.
function outermost(found: Map<string, HTMLElement[]>, shared: Set<string>) {
  const kept = new Map<string, HTMLElement[]>();
  for (const [name, els] of found) {
    if (!shared.has(name)) continue;
    const inner = els.some((el) => {
      for (let at = el.parentElement; at; at = at.parentElement)
        if (at.dataset.name && shared.has(at.dataset.name)) return true;
      return false;
    });
    if (!inner) kept.set(name, els);
  }
  return kept;
}

// What a node draws: a 2D node's body, or a control's own box; a 2D node with no body is its point.
export function boxOf(els: HTMLElement[]): Box | null {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (r: DOMRect) => {
    if (!r.width && !r.height) return;
    [left, top] = [Math.min(left, r.left), Math.min(top, r.top)];
    [right, bottom] = [Math.max(right, r.right), Math.max(bottom, r.bottom)];
  };
  for (const el of els) {
    const own = (
      el.querySelector<HTMLElement>(":scope > div > span") ?? el
    ).getBoundingClientRect();
    if (own.width || own.height) add(own);
    // A group draws nothing itself: its box is what's drawn inside it.
    else
      for (const inner of el.querySelectorAll<HTMLElement>("[data-name] > div > span"))
        add(inner.getBoundingClientRect());
  }
  if (left !== Infinity)
    return { x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top };
  const r = els[0]?.getBoundingClientRect();
  return r ? { x: r.left, y: r.top, w: 0, h: 0 } : null;
}

function boxes(found: Map<string, HTMLElement[]>) {
  const out = new Map<string, Box>();
  for (const [name, els] of found) {
    const box = boxOf(els);
    if (box) out.set(name, box);
  }
  return out;
}

// How a move in the element's own space shows on screen, found by nudging it, so the stage's
// fit, the camera and every parent's scale and rotation are all counted.
export function frameOf(el: HTMLElement) {
  const before = el.style.translate;
  const o = el.getBoundingClientRect();
  el.style.translate = shifted(before, 100, 0);
  const a = el.getBoundingClientRect();
  el.style.translate = shifted(before, 0, 100);
  const b = el.getBoundingClientRect();
  el.style.translate = before;
  const ex = { x: (a.left - o.left) / 100, y: (a.top - o.top) / 100 };
  const ey = { x: (b.left - o.left) / 100, y: (b.top - o.top) / 100 };
  const det = ex.x * ey.y - ey.x * ex.y || 1;
  return {
    origin: { x: o.left + o.width / 2, y: o.top + o.height / 2 },
    toLocal: (dx: number, dy: number) => ({
      x: (dx * ey.y - ey.x * dy) / det,
      y: (ex.x * dy - dx * ex.y) / det,
    }),
  };
}

// An anchored control is already shifted by its own translate (like -50% 0); moves add to it.
export function shifted(el: HTMLElement | string, x: number, y: number) {
  const own = typeof el === "string" ? el : el.style.translate;
  const [ox, oy] = (own || "0px").split(" ").map((v) => (v === "0" ? "0px" : v));
  return `calc(${ox ?? "0px"} + ${x}px) calc(${oy ?? "0px"} + ${y}px)`;
}

const ratio = (to: number, from: number) =>
  to > 0 && from > 0 ? Math.min(20, Math.max(0.05, to / from)) : 1;

// The translate and scale that make an element drawn at `at` look like it's at `look`.
export function pose(el: HTMLElement, at: Box, look: Box) {
  const { origin, toLocal } = frameOf(el);
  const sx = ratio(look.w, at.w);
  const sy = ratio(look.h, at.h);
  const { x, y } = toLocal(
    look.x - origin.x - sx * (at.x - origin.x),
    look.y - origin.y - sy * (at.y - origin.y),
  );
  return { translate: shifted(el, x, y), scale: `${sx} ${sy}` };
}

export const still = (el: HTMLElement) => ({ translate: shifted(el, 0, 0), scale: "1 1" });

function morph(
  s: Snapshot,
  scopes: HTMLElement[],
  timing: KeyframeAnimationOptions,
  animations: Animation[],
  skip: Set<string>,
) {
  const fresh = named(scopes);
  const shared = new Set([...fresh.keys()].filter((name) => s.old.has(name) && !skip.has(name)));
  const ghosts = outermost(named([s.frame]), shared);
  for (const [name, els] of outermost(fresh, shared)) {
    const from = s.old.get(name)!;
    const to = boxOf(els);
    if (!to) continue;
    for (const el of els) animations.push(el.animate([pose(el, to, from), still(el)], timing));
    for (const el of ghosts.get(name) ?? [])
      animations.push(el.animate([still(el), pose(el, from, to)], timing));
  }
}

const shown = (el: HTMLElement) =>
  el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true;

/** The named elements directly inside `el`, with no other named element between. */
function parts(el: HTMLElement): HTMLElement[] {
  return [...el.querySelectorAll<HTMLElement>("[data-name]")].filter((part) => {
    for (let at = part.parentElement; at && at !== el; at = at.parentElement)
      if (at.hasAttribute("data-name")) return false;
    return true;
  });
}

const clear = (color: string) => color === "transparent" || /,\s*0\)$/.test(color);

function drawsNothing(el: HTMLElement) {
  if (el.querySelector(":scope > div > span")) return false;
  const css = getComputedStyle(el);
  return (
    clear(css.backgroundColor) &&
    css.backgroundImage === "none" &&
    css.boxShadow === "none" &&
    [css.borderTopWidth, css.borderRightWidth, css.borderBottomWidth, css.borderLeftWidth].every(
      (w) => !parseFloat(w),
    )
  );
}

// A column of buttons cascades one by one; a heading and its shadow, drawn over each other, stay one.
function splits(el: HTMLElement) {
  const inside = parts(el).filter(shown);
  if (inside.length < 2 || !drawsNothing(el)) return false;
  const boxes = inside.map((part) => boxOf([part]));
  return boxes.every((a, i) =>
    boxes.slice(i + 1).every((b) => {
      if (!a || !b) return true;
      const w = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
      const h = Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2);
      return w <= 0 || h <= 0 || w * h <= 0.25 * Math.min(a.w * a.h, b.w * b.h);
    }),
  );
}

/** What moves in a cascade: the scene's own nodes, with groups opened up where their parts sit apart. */
function pieces(scopes: HTMLElement[], shared: Set<string>): Map<string, HTMLElement[]> {
  const found = new Map<string, HTMLElement[]>();
  const holds = (el: HTMLElement) =>
    [...el.querySelectorAll<HTMLElement>("[data-name]")].some((c) => shared.has(c.dataset.name!));
  const walk = (el: HTMLElement) => {
    for (const part of parts(el)) {
      const name = part.dataset.name!;
      if (!shown(part) || shared.has(name)) continue;
      if (holds(part) || splits(part)) walk(part);
      else found.set(name, [...(found.get(name) ?? []), part]);
    }
  };
  for (const scope of scopes) for (const root of parts(scope)) walk(root);
  return found;
}

// Like a game menu: the old pieces slide out one after another from the top, the new ones slide in
// from the other side in the same order, what shares a name morphs, and backdrops crossfade.
function cascade(
  s: Snapshot,
  scopes: HTMLElement[],
  animations: Animation[],
  options: {
    duration: number;
    /** How far the old pieces go on screen; the new ones come from as far the other way. */
    move: { x: number; y: number };
    stagger: number;
    order: TransitionOrder;
    enter: string;
    leave: string;
    /** Advanced mode's nodes, which do their own thing instead. */
    skip: Set<string>;
  },
) {
  const { duration, move: by, skip } = options;
  const shared = new Set(
    [...named(scopes).keys()].filter((name) => s.old.has(name) && !skip.has(name)),
  );
  morph(s, scopes, { duration, easing: options.enter, fill: "forwards" }, animations, skip);
  const kept = [...s.frame.querySelectorAll<HTMLElement>("[data-ghost-keep]")];
  const ghostScopes = kept.length ? kept : [s.frame];
  const fade = { duration: duration / 2, easing: "ease-out", fill: "forwards" } as const;
  for (const els of outermost(named(ghostScopes), shared).values())
    for (const el of els) animations.push(el.animate({ opacity: [1, 0] }, fade));
  if (!kept.length) {
    const color = getComputedStyle(s.frame).backgroundColor;
    animations.push(s.frame.animate({ backgroundColor: [color, "transparent"] }, fade));
  }
  const area = s.rect.width * s.rect.height;
  const move = (found: Map<string, HTMLElement[]>, phase: "out" | "in") => {
    const all = [...found.values()].flatMap((els) => {
      const box = boxOf(els);
      return box ? [{ els, box }] : [];
    });
    const backdrop = (box: Box) => box.w * box.h >= 0.8 * area;
    for (const { els, box } of all) {
      if (!backdrop(box)) continue;
      for (const el of els)
        animations.push(
          phase === "out"
            ? el.animate({ opacity: [1, 0] }, fade)
            : el.animate({ opacity: [0, 1] }, { ...fade, fill: "backwards" }),
        );
    }
    const moving = all.filter(({ box }) => !backdrop(box));
    const times = cascadeTimes(
      moving.map(({ box }) => box.y - box.h / 2),
      duration,
      phase,
      options.stagger,
      options.order,
    );
    moving.forEach(({ els }, i) => {
      const { delay, duration: length } = times[i]!;
      for (const el of els) {
        const sign = phase === "out" ? 1 : -1;
        const { x, y } = frameOf(el).toLocal(by.x * sign, by.y * sign);
        const [home, away] = [shifted(el, 0, 0), shifted(el, x, y)];
        animations.push(
          phase === "out"
            ? el.animate(
                [
                  { translate: home, opacity: 1 },
                  { opacity: 1, offset: 0.6 },
                  { translate: away, opacity: 0 },
                ],
                { delay, duration: length, easing: options.leave, fill: "both" },
              )
            : el.animate(
                [
                  { translate: away, opacity: 0 },
                  { opacity: 1, offset: 0.4 },
                  { translate: home, opacity: 1 },
                ],
                { delay, duration: length, easing: options.enter, fill: "backwards" },
              ),
        );
      }
    });
  };
  const passing = new Set([...shared, ...skip]);
  move(pieces(ghostScopes, passing), "out");
  move(pieces(scopes, passing), "in");
}

// Runs a mask over the snapshot each frame: `draw` gets how far along it is, eased, and the box.
function masked(
  s: Snapshot,
  duration: number,
  ease: Ease | "auto",
  draw: (t: number, box: DOMRect) => { image: string; size?: string },
) {
  const host = s.host;
  const box = host.getBoundingClientRect();
  const start = performance.now();
  const frame = (now: number) => {
    if (!host.isConnected) return;
    const t = Math.min(1, (now - start) / duration);
    const { image, size } = draw(ease === "auto" ? 1 - (1 - t) ** 3 : easeAt(ease, t), box);
    host.style.maskImage = image;
    host.style.setProperty("-webkit-mask-image", image);
    if (size) {
      host.style.maskSize = size;
      host.style.setProperty("-webkit-mask-size", size);
    }
    if (t < 1) requestAnimationFrame(frame);
  };
  frame(start);
}

// The new frame opens in a circle through the snapshot, from its origin; a press off the stage
// (or none yet) opens from the middle.
function iris(s: Snapshot, spec: Transition, duration: number, ease: Ease | "auto") {
  const press = lastPress.get(s.doc);
  const at = spec.origin === "press" ? press : spec.origin === "node" ? press?.node : undefined;
  const on =
    at &&
    at.x >= s.rect.left &&
    at.x <= s.rect.right &&
    at.y >= s.rect.top &&
    at.y <= s.rect.bottom;
  const [fx, fy] = spec.origin === "point" ? [spec.originX, spec.originY] : [0.5, 0.5];
  const point = on
    ? at
    : { x: s.rect.left + fx * s.rect.width, y: s.rect.top + fy * s.rect.height };
  masked(s, duration, ease, (t, box) => {
    const cx = point.x - box.left;
    const cy = point.y - box.top;
    const r = t * Math.hypot(Math.max(cx, box.width - cx), Math.max(cy, box.height - cy));
    return {
      image: `radial-gradient(circle at ${cx}px ${cy}px, transparent ${r}px, #000 ${r + 2}px)`,
    };
  });
}

// A soft edge crosses the screen the way things move, leaving the new frame behind it.
function wipe(s: Snapshot, step: { x: number; y: number }, duration: number, ease: Ease | "auto") {
  const to = step.x < 0 ? "right" : step.x > 0 ? "left" : step.y < 0 ? "bottom" : "top";
  masked(s, duration, ease, (t, box) => {
    const length = step.x ? box.width : box.height;
    const soft = Math.max(24, length * 0.15);
    const edge = (1 - t) * (length + soft);
    return {
      image: `linear-gradient(to ${to}, #000 ${edge - soft}px, transparent ${edge}px)`,
    };
  });
}

// A grid of holes grows until they meet, like a halftone print.
function dots(s: Snapshot, duration: number, ease: Ease | "auto") {
  masked(s, duration, ease, (t, box) => {
    const cell = Math.max(16, Math.round(Math.min(box.width, box.height) / 12));
    const r = t * cell * 0.72;
    return {
      image: `radial-gradient(circle at center, transparent ${r}px, #000 ${r + 1}px)`,
      size: `${cell}px ${cell}px`,
    };
  });
}

// The snapshot fades to a color, then the color fades away over the new frame.
function dip(
  s: Snapshot,
  color: string,
  duration: number,
  ease: Ease | "auto",
  animations: Animation[],
) {
  const cover = s.doc.createElement("div");
  Object.assign(cover.style, { position: "absolute", inset: "0", background: color, opacity: "0" });
  s.host.append(cover);
  const timing: KeyframeAnimationOptions = {
    duration,
    fill: "forwards",
    easing: ease === "auto" ? "linear" : cssEase(ease),
  };
  animations.push(
    cover.animate(
      [
        { opacity: 0, easing: "ease-in" },
        { opacity: 1, offset: 0.45 },
        { opacity: 1, offset: 0.55, easing: "ease-out" },
        { opacity: 0 },
      ],
      timing,
    ),
    s.frame.animate(
      [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }],
      timing,
    ),
  );
}

/** The snapshot cut into `count` copies, each showing one strip, across x or y. */
function strips(s: Snapshot, count: number, across: "x" | "y") {
  const out: HTMLElement[] = [];
  for (let i = 0; i < count; i++) {
    const strip = s.doc.createElement("div");
    const from = (i / count) * 100;
    const to = 100 - ((i + 1) / count) * 100;
    Object.assign(strip.style, {
      position: "absolute",
      inset: "0",
      clipPath: across === "x" ? `inset(0 ${to}% 0 ${from}%)` : `inset(${from}% 0 ${to}% 0)`,
      transformOrigin:
        across === "x" ? `${(from + 100 - to) / 2}% 50%` : `50% ${(from + 100 - to) / 2}%`,
    });
    strip.append(i === count - 1 ? s.frame : (s.frame.cloneNode(true) as HTMLElement));
    out.push(strip);
  }
  s.host.append(...out);
  return out;
}

// Strips across the way things move fold shut one after another, starting from the side they leave.
function blinds(
  s: Snapshot,
  step: { x: number; y: number },
  duration: number,
  stagger: number,
  easing: string,
  animations: Animation[],
) {
  const count = 8;
  const across = step.x ? "x" : "y";
  const parts = strips(s, count, across);
  const gap = Math.min(stagger, (0.5 * duration) / (count - 1));
  const length = duration - gap * (count - 1);
  const backward = (step.x || step.y) > 0;
  parts.forEach((part, i) => {
    const rank = backward ? count - 1 - i : i;
    animations.push(
      part.animate(
        { scale: across === "x" ? ["1 1", "0 1"] : ["1 1", "1 0"], opacity: [1, 0.6] },
        { delay: rank * gap, duration: length, easing, fill: "both" },
      ),
    );
  });
}

// Two halves swing open toward the viewer, hinged on the outer edges.
function door(
  s: Snapshot,
  step: { x: number; y: number },
  duration: number,
  easing: string,
  animations: Animation[],
) {
  const across = step.x ? "x" : "y";
  s.host.style.perspective = `${Math.max(s.rect.width, s.rect.height) * 1.5}px`;
  const [first, second] = strips(s, 2, across);
  const spin = across === "x" ? "rotateY" : "rotateX";
  const swing = (el: HTMLElement, origin: string, angle: number) => {
    el.style.transformOrigin = origin;
    animations.push(
      el.animate(
        { transform: [`${spin}(0deg)`, `${spin}(${angle}deg)`], opacity: [1, 1, 0] },
        { duration, easing, fill: "forwards" },
      ),
    );
  };
  if (across === "x") {
    swing(first!, "0% 50%", -100);
    swing(second!, "100% 50%", 100);
  } else {
    swing(first!, "50% 0%", 100);
    swing(second!, "50% 100%", -100);
  }
}
