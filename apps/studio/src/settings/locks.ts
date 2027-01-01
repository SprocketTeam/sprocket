import type { SettingId, SettingValues } from "./schema.ts";
import { shownHighContrast } from "./shownTheme.ts";

export interface Lock<T> {
  value: T;
  /** Why it can't be changed, shown on the disabled control. */
  why: string;
}

/** What settings can't say: whether the system is in dark mode, for Auto. */
export interface LockEnv {
  systemDark: boolean;
}

type Locks = {
  [K in SettingId]?: (values: SettingValues, env: LockEnv) => Lock<SettingValues[K]> | undefined;
};

/** Settings that another one decides while it's set. Your own value comes back when it's lifted. */
export const LOCKS: Locks = {
  "accessibility.forceMotion": (v) =>
    v["accessibility.reduceMotion"] ? { value: false, why: "Reduce motion is on." } : undefined,
  "accessibility.instantHighlights": (v) =>
    v["accessibility.reduceMotion"] ? { value: true, why: "Reduce motion is on." } : undefined,
  // High Contrast themes keep their own colors, so an accent would change nothing but the Run button.
  "appearance.accent": (v, env) =>
    shownHighContrast(v, env.systemDark)
      ? { value: "multicolor", why: "High contrast is on." }
      : undefined,
};

export function applyLocks(values: SettingValues, env: LockEnv): SettingValues {
  let out = values;
  for (const id of Object.keys(LOCKS) as SettingId[]) {
    const lock = LOCKS[id]?.(values, env);
    if (lock && out[id] !== lock.value) out = { ...out, [id]: lock.value };
  }
  return out;
}
