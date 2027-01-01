import { setSetting } from "../../../settings.ts";
import type { SettingId, SettingValues } from "../../../settings/schema.ts";

// Rows hand over a boolean or a string; each setting keeps only the kind it holds.
type BooleanSettingId = {
  [K in SettingId]: SettingValues[K] extends boolean ? K : never;
}[SettingId];
export const onlyBoolean = (apply: (value: boolean) => void) => (value: boolean | string) => {
  if (typeof value === "boolean") apply(value);
};
export const onlyString = (apply: (value: string) => void) => (value: boolean | string) => {
  if (typeof value === "string") apply(value);
};
export const flag = (id: BooleanSettingId) => onlyBoolean((value) => setSetting(id, value));
export const guarded =
  <T extends boolean | string>(check: (value: unknown) => value is T, apply: (value: T) => void) =>
  (value: boolean | string) => {
    if (check(value)) apply(value);
  };
