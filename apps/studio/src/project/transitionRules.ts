import { EASES, type Ease } from "@sprocket/lang";
import type { TransitionDirection } from "./model.ts";

// Advanced transitions (ADR 0040): what one named node does, kept as a line of text in the
// transition's `transitionNodes` list, like "Heading: morph Logo, delay 0.1, time 0.4, ease easeOut".

export type NodeEffect = "fade" | "slide" | "scale" | "clip" | "cut";
export type RuleAction = "morph" | NodeEffect | "stay";

export interface TransitionRule {
  name: string;
  action: RuleAction;
  /** For morph: the node on the other side it turns into; "" is the one with its own name. */
  target: string;
  /** For slide: the way it leaves; it comes in from the other side. */
  toward: TransitionDirection;
  /** Seconds after the change that it starts. */
  delay: number;
  /** Seconds it takes; null is the transition's time. */
  time: number | null;
  ease: Ease | "auto";
}

export const RULE_ACTIONS: { value: RuleAction; label: string; doc: string }[] = [
  {
    value: "morph",
    label: "Morph",
    doc: "Glides from its old place and size into a node on the other side: the one with its name, or one you pick.",
  },
  { value: "fade", label: "Fade", doc: "Fades out as it leaves and in as it arrives." },
  {
    value: "slide",
    label: "Slide",
    doc: "Slides off the screen as it leaves, and in from the other side as it arrives.",
  },
  { value: "scale", label: "Scale", doc: "Shrinks away as it leaves and grows in as it arrives." },
  {
    value: "clip",
    label: "Clip",
    doc: "A circle closes on it as it leaves and opens as it arrives.",
  },
  { value: "cut", label: "Cut", doc: "Shows or goes at once, after its delay." },
  {
    value: "stay",
    label: "Stay Put",
    doc: "Doesn't take part: it stays where it is and keeps running while the rest changes.",
  },
];

const ACTIONS = new Set<string>(RULE_ACTIONS.map((a) => a.value));
const TOWARD = new Set<string>(["left", "right", "up", "down"]);
const EASE_NAMES = new Set<string>(["auto", ...EASES.map((e) => e.value)]);

export const newRule = (name: string, action: RuleAction = "fade"): TransitionRule => ({
  name,
  action,
  target: "",
  toward: "left",
  delay: 0,
  time: null,
  ease: "auto",
});

export function parseRule(line: string): TransitionRule | null {
  const colon = line.indexOf(":");
  if (colon < 1) return null;
  const name = line.slice(0, colon).trim();
  const [head = "", ...options] = line
    .slice(colon + 1)
    .split(",")
    .map((s) => s.trim());
  const [action = "", ...rest] = head.split(/\s+/);
  if (!name || !ACTIONS.has(action)) return null;
  const rule = newRule(name, action as RuleAction);
  if (action === "morph") rule.target = rest.join(" ");
  if (action === "slide" && TOWARD.has(rest[0] ?? "")) rule.toward = rest[0] as TransitionDirection;
  for (const option of options) {
    const [key, value = ""] = option.split(/\s+/);
    const n = Number(value);
    if (key === "delay" && n >= 0) rule.delay = n;
    if (key === "time" && n > 0) rule.time = n;
    if (key === "ease" && EASE_NAMES.has(value)) rule.ease = value as Ease | "auto";
  }
  return rule;
}

export function formatRule(rule: TransitionRule): string {
  let head = rule.action as string;
  if (rule.action === "morph" && rule.target && rule.target !== rule.name)
    head += ` ${rule.target}`;
  if (rule.action === "slide") head += ` ${rule.toward}`;
  const options = [
    rule.delay > 0 && `delay ${round(rule.delay)}`,
    rule.time !== null && `time ${round(rule.time)}`,
    rule.ease !== "auto" && `ease ${rule.ease}`,
  ].filter(Boolean);
  return [`${rule.name}: ${head}`, ...options].join(", ");
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** The rules a `transitionNodes` value keeps, one per name (a later line wins). */
export function rulesOf(value: unknown): TransitionRule[] {
  if (!Array.isArray(value)) return [];
  const byName = new Map<string, TransitionRule>();
  for (const line of value) {
    const rule = typeof line === "string" ? parseRule(line) : null;
    if (rule) byName.set(rule.name, rule);
  }
  return [...byName.values()];
}

/** When a rule's node starts and stops moving, in seconds, given the transition's time. */
export const ruleSpan = (rule: TransitionRule, seconds: number) => ({
  start: rule.delay,
  end: rule.delay + (rule.action === "cut" ? 0 : (rule.time ?? seconds)),
});

/** How long the whole transition plays: its time, or longer if a node's span runs past it. */
export const transitionLength = (seconds: number, rules: TransitionRule[]) =>
  Math.max(seconds, ...rules.map((r) => ruleSpan(r, seconds).end));

export const saveRule = (rules: TransitionRule[], name: string, rule: TransitionRule | null) =>
  rule
    ? rules.some((r) => r.name === name)
      ? rules.map((r) => (r.name === name ? rule : r))
      : [...rules, rule]
    : rules.filter((r) => r.name !== name);
