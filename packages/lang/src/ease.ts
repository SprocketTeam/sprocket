export type Ease =
  | "linear"
  | "easeIn"
  | "easeOut"
  | "easeInOut"
  | "backOut"
  | "bounceOut"
  | "elasticOut";

export const EASES: { value: Ease; label: string; doc: string }[] = [
  { value: "linear", label: "linear", doc: "The same speed all the way." },
  { value: "easeIn", label: "ease in", doc: "Starts slow and speeds up." },
  { value: "easeOut", label: "ease out", doc: "Starts fast and slows down to a stop." },
  { value: "easeInOut", label: "ease in and out", doc: "Starts and ends slow." },
  { value: "backOut", label: "back out", doc: "Goes a little past, then settles back." },
  { value: "bounceOut", label: "bounce out", doc: "Bounces as it lands." },
  { value: "elasticOut", label: "elastic out", doc: "Springs past and wobbles to a stop." },
];

export const isEase = (value: string): value is Ease => EASES.some((e) => e.value === value);

function bounceOut(t: number): number {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
}

/** How far along (0 to 1, or a little past for back and elastic) a tween is at time `t` (0 to 1). */
export function easeAt(ease: Ease, t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  switch (ease) {
    case "linear":
      return t;
    case "easeIn":
      return t * t * t;
    case "easeOut":
      return 1 - (1 - t) ** 3;
    case "easeInOut":
      return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    case "backOut": {
      const c = 1.70158;
      return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
    }
    case "bounceOut":
      return bounceOut(t);
    case "elasticOut":
      return 2 ** (-10 * t) * Math.sin(((t * 10 - 0.75) * 2 * Math.PI) / 3) + 1;
  }
}
