import { useSyncExternalStore } from "react";
import {
  getSettings,
  onSettingsChange,
  setForProject,
  setSettings,
  useProjectValues,
} from "../../../settings.ts";
import type { SettingsScope } from "../../../settings/category.ts";
import { DEFAULTS, isProjectSetting, SETTINGS } from "../../../settings/schema.ts";
import type { Setting } from "./settingsTypes.ts";

type Shown = boolean | string;

// A row holds a boolean or a string, and the grid size is a number.
const shownAs = (value: unknown): Shown => (typeof value === "boolean" ? value : String(value));

function readAs(id: keyof typeof SETTINGS, shown: Shown) {
  const { check } = SETTINGS[id] as { check: (value: unknown) => boolean };
  return [shown, Number(shown)].find(check);
}

/** One setting as a row in the User or Project tab shows and changes it. */
export function useScoped(setting: Setting, scope: SettingsScope) {
  const effective = setting.useValue();
  const project = useProjectValues();
  const yours = useSyncExternalStore(onSettingsChange, getSettings, () => DEFAULTS);
  const { id } = setting;
  const usual = {
    value: effective,
    set: setting.set,
    reset: () => setting.set(setting.default),
    modified: effective !== setting.default,
    inProject: false,
  };
  if (!isProjectSetting(id)) return usual;
  const inProject = Object.hasOwn(project, id);
  if (scope === "project")
    return {
      value: shownAs(inProject ? project[id] : yours[id]),
      set: (next: Shown) => setForProject(id, readAs(id, next) as never),
      reset: () => setForProject(id, undefined),
      modified: inProject,
      inProject,
    };
  if (!inProject) return usual;
  // The project's value is in charge, so this shows and changes yours underneath.
  const setYours = (next: Shown) => {
    const value = readAs(id, next);
    if (value !== undefined) setSettings({ [id]: value });
  };
  return {
    value: shownAs(yours[id]),
    set: setYours,
    reset: () => setYours(setting.default),
    modified: shownAs(yours[id]) !== setting.default,
    inProject,
  };
}
