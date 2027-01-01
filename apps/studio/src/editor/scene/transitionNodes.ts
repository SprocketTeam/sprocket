import type { Ease } from "@sprocket/lang";
import { ruleSpan, type TransitionRule } from "../../project/transitionRules.ts";
import {
  boxOf,
  EASE,
  EASE_IN,
  EASE_IN_OUT,
  frameOf,
  freeze,
  named,
  pose,
  shifted,
  still,
  type Box,
  type Playing,
  type Snapshot,
} from "./transition.ts";
import { cssEase, moveStep } from "./transitionTiming.ts";

// Advanced mode, modeled on the View Transitions API's groups: each node with its own part is
// lifted out of the frame into a layer over it, with an old copy (as it was) and a new copy (as it
// is now), and those two animate on their own while the rest follows the transition's kind. The
// live node stays hidden under its copies until its part is done. A node that stays put is cut out
// of the snapshot instead, so the live one shows through and keeps running.

/** The names that get a copy of their own, and the ones the kind's own animations leave alone. */
export function ruledNames(rules: TransitionRule[]) {
  const shown = new Set<string>();
  const skip = new Set<string>();
  for (const rule of rules) {
    skip.add(rule.name);
    if (rule.action === "stay") continue;
    shown.add(rule.name);
    if (rule.action === "morph" && rule.target) {
      shown.add(rule.target);
      skip.add(rule.target);
    }
  }
  return { shown, skip };
}

interface Context {
  seconds: number;
  within: string;
  direction: 1 | -1;
  layer: number;
  /** The live frame's slide, which a node that stays put undoes. */
  slide: KeyframeAnimationOptions | null;
  /** How far a slide moves on screen. */
  move: { x: number; y: number };
  playing: Playing;
  /** A Text node's lines take its part one after another. */
  textLines: boolean;
}

type Side = "out" | "in";

export function applyRules(
  s: Snapshot,
  stage: HTMLElement,
  scopes: HTMLElement[],
  rules: TransitionRule[],
  ctx: Context,
) {
  const { shown } = ruledNames(rules);
  const animations = ctx.playing.animations;
  const fresh = freeze(stage, ctx.within, ctx.layer, s.into);
  fresh.frame.style.visibility = "hidden";
  fresh.frame.style.background = "transparent";
  ctx.playing.hosts.push(fresh.outer);
  const before = named([s.ruled!.frame]);
  const after = named([fresh.frame]);
  for (const name of shown) for (const el of after.get(name) ?? []) el.style.visibility = "visible";
  const live = named(scopes);
  const done = { out: new Set<string>(), in: new Set<string>() };
  const ends = new Map<string, number>();
  const end = (name: string, at: number) => ends.set(name, Math.max(ends.get(name) ?? 0, at));
  const holes: Box[] = [];

  for (const rule of rules) {
    const span = ruleSpan(rule, ctx.seconds);
    const timing = (side: Side): KeyframeAnimationOptions => ({
      delay: span.start * 1000,
      duration: Math.max(1, (span.end - span.start) * 1000),
      easing: easing(rule.ease, rule.action === "morph" ? EASE : side === "in" ? EASE : EASE_IN),
      fill: "both",
    });
    if (rule.action === "stay") {
      for (const box of [s.old.get(rule.name), boxOf(live.get(rule.name) ?? [])])
        if (box) holes.push(box);
      if (ctx.slide)
        for (const el of live.get(rule.name) ?? []) {
          const { x, y } = frameOf(el).toLocal(ctx.move.x, ctx.move.y);
          animations.push(
            el.animate({ translate: [shifted(el, x, y), shifted(el, 0, 0)] }, ctx.slide),
          );
        }
      continue;
    }
    if (rule.action === "morph") {
      const target = rule.target || rule.name;
      const pairs: [string, string][] =
        target === rule.name
          ? [[target, target]]
          : [
              [rule.name, target],
              [target, rule.name],
            ];
      for (const [from, to] of pairs) {
        const olds = before.get(from);
        const news = after.get(to);
        if (!olds?.length || !news?.length || done.out.has(from) || done.in.has(to)) continue;
        morphPair(olds, news, timing("in"), animations);
        done.out.add(from);
        done.in.add(to);
        end(to, span.end);
      }
      continue;
    }
    const step = moveStep(rule.toward, ctx.direction);
    const move = { x: step.x * s.rect.width, y: step.y * s.rect.height };
    for (const side of ["out", "in"] as const) {
      const els = (side === "out" ? before : after).get(rule.name) ?? [];
      if (!els.length || done[side].has(rule.name)) continue;
      done[side].add(rule.name);
      if (side === "in") end(rule.name, span.end);
      const base =
        rule.action === "slide"
          ? { ...timing(side), easing: easing(rule.ease, EASE_IN_OUT) }
          : timing(side);
      for (const el of els) {
        const lines = ctx.textLines ? splitLines(el) : [];
        if (lines.length < 2) {
          animations.push(effect(el, rule.action, side, move, base));
          continue;
        }
        const time = Number(base.duration);
        const gap = Math.min(100, (0.4 * time) / (lines.length - 1));
        lines.forEach((line, i) =>
          animations.push(
            effect(line, rule.action, side, move, {
              ...base,
              delay: Number(base.delay ?? 0) + i * gap,
              duration: Math.max(1, time - gap * (lines.length - 1)),
            }),
          ),
        );
      }
    }
  }

  // A copy whose part had nothing to pair with (a morph with no match) fades over the base time.
  const plain = (side: Side): KeyframeAnimationOptions => ({
    duration: ctx.seconds * 1000,
    easing: side === "in" ? EASE : EASE_IN,
    fill: "both",
  });
  for (const name of shown) {
    for (const el of done.out.has(name) ? [] : (before.get(name) ?? []))
      animations.push(effect(el, "fade", "out", ctx.move, plain("out")));
    if (done.in.has(name) || !after.get(name)?.length) continue;
    for (const el of after.get(name)!)
      animations.push(effect(el, "fade", "in", ctx.move, plain("in")));
    end(name, ctx.seconds);
  }

  // The live node waits under its copy, then takes over where the copy lands.
  for (const [name, at] of ends) {
    const ms = Math.max(1, at * 1000);
    for (const el of live.get(name) ?? [])
      animations.push(el.animate({ opacity: [0, 0] }, { duration: ms }));
    for (const el of after.get(name) ?? [])
      animations.push(
        el.animate({ opacity: [0, 0] }, { delay: ms, duration: 1, fill: "forwards" }),
      );
  }

  if (holes.length) cutHoles(s.outer, holes);
}

// A copy's Text, cut into one block per "\n" so each line can animate on its own.
function splitLines(el: HTMLElement): HTMLElement[] {
  const text = el.querySelector<HTMLElement>(":scope > div > span > [data-text]");
  const lines = (text?.textContent ?? "").split("\n");
  if (!text || lines.length < 2) return [];
  // The outline moves onto the letters, so each line takes its own along.
  const behind = text.parentElement?.querySelector<HTMLElement>(":scope > [data-outline]");
  if (behind) {
    text.style.textShadow = behind.style.textShadow;
    text.style.filter = behind.style.filter;
    behind.remove();
  }
  text.replaceChildren(
    ...lines.map((line) => {
      const row = el.ownerDocument.createElement("span");
      row.style.display = "block";
      row.textContent = line || "\u200b";
      return row;
    }),
  );
  return [...text.children] as HTMLElement[];
}

const easing = (ease: Ease | "auto", own: string) => (ease === "auto" ? own : cssEase(ease));

// Crossfades the two copies while the old one flies into the new one's box and the new one out of the old one's.
function morphPair(
  olds: HTMLElement[],
  news: HTMLElement[],
  timing: KeyframeAnimationOptions,
  animations: Animation[],
) {
  const from = boxOf(olds);
  const to = boxOf(news);
  if (!from || !to) return;
  for (const el of news)
    animations.push(
      el.animate(
        [
          { ...pose(el, to, from), opacity: 0 },
          { opacity: 1, offset: 0.35 },
          { ...still(el), opacity: 1 },
        ],
        timing,
      ),
    );
  for (const el of olds)
    animations.push(
      el.animate(
        [
          { ...still(el), opacity: 1 },
          { ...pose(el, from, to), opacity: 0 },
        ],
        timing,
      ),
    );
}

function effect(
  el: HTMLElement,
  action: TransitionRule["action"],
  side: Side,
  move: { x: number; y: number },
  timing: KeyframeAnimationOptions,
): Animation {
  const play = (frames: Keyframe[]) =>
    el.animate(side === "out" ? frames : [...frames].reverse(), timing);
  if (action === "slide") {
    const sign = side === "out" ? 1 : -1;
    const { x, y } = frameOf(el).toLocal(move.x * sign, move.y * sign);
    return play([{ translate: shifted(el, 0, 0) }, { translate: shifted(el, x, y) }]);
  }
  if (action === "scale") {
    const box = boxOf([el]);
    if (box && (box.w || box.h)) {
      const small = { ...box, w: box.w * 0.4, h: box.h * 0.4 };
      return play([
        { ...still(el), opacity: 1 },
        { ...pose(el, box, small), opacity: 0 },
      ]);
    }
  }
  if (action === "clip") {
    const r = el.getBoundingClientRect();
    if (r.width && r.height)
      return play([{ clipPath: "circle(72% at 50% 50%)" }, { clipPath: "circle(0% at 50% 50%)" }]);
  }
  if (action === "cut")
    return play([{ opacity: 1 }, { opacity: 1, offset: 0.999 }, { opacity: 0 }]);
  return play([{ opacity: 1 }, { opacity: 0 }]);
}

// Cuts each box out of the snapshot, so what's live under it shows through.
function cutHoles(outer: HTMLElement, holes: Box[]) {
  const r = outer.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const rects = holes
    .filter((b) => b.w > 0 && b.h > 0)
    .map((b) => {
      const x = b.x - b.w / 2 - r.left - 1;
      const y = b.y - b.h / 2 - r.top - 1;
      return `M${x} ${y}h${b.w + 2}v${b.h + 2}h${-(b.w + 2)}Z`;
    })
    .join("");
  if (!rects) return;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${r.width}" height="${r.height}"><path fill-rule="evenodd" d="M0 0H${r.width}V${r.height}H0Z${rects}"/></svg>`;
  const image = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  for (const [prop, value] of [
    ["mask-image", image],
    ["mask-size", "100% 100%"],
    ["mask-repeat", "no-repeat"],
  ]) {
    outer.style.setProperty(prop, value!);
    outer.style.setProperty(`-webkit-${prop}`, value!);
  }
}
