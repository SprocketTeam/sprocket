import type { PropSpec, PropValue } from "./model.ts";

// Kept in `project.settings` only once someone sets them, like the app details.
export const RUNTIME_SETTINGS = [
  {
    name: "gameSpeed",
    kind: "number",
    default: 1,
    min: 0.1,
    max: 4,
    step: 0.1,
    section: "Advanced",
    doc: "How fast time passes while the project runs: 2 is twice as fast. Sounds keep their speed.",
  },
  {
    name: "ticksPerFrame",
    kind: "number",
    default: 1,
    min: 1,
    max: 8,
    step: 1,
    section: "Advanced",
    doc: "How many times scripts and physics run in each frame. More makes fast things collide more exactly, and loops go around more often.",
  },
] as const satisfies PropSpec[];

type RuntimeSetting = (typeof RUNTIME_SETTINGS)[number]["name"];

/** A project file can say anything, so its values are brought into range here. */
function valueOf(settings: Record<string, PropValue>, name: RuntimeSetting) {
  const spec = RUNTIME_SETTINGS.find((s) => s.name === name)!;
  const value = settings[name];
  if (typeof value !== "number" || !Number.isFinite(value)) return spec.default;
  return Math.min(spec.max, Math.max(spec.min, value));
}

/** The ticks to run for a frame that took `dt` seconds. Faster time runs more of them, so nothing skips through a wall. */
export function ticksFor(settings: Record<string, PropValue>, dt: number) {
  const speed = valueOf(settings, "gameSpeed");
  const count = Math.round(valueOf(settings, "ticksPerFrame")) * Math.ceil(speed);
  return { count, dt: (dt * speed) / count };
}
