import { plural } from "@sprocket/lang";
import { getSettings, setSettings } from "../settings.ts";
import {
  importWorkspaces,
  savedWorkspaces,
  type SavedWorkspace,
} from "../editor/shell/workspaces.ts";
import { getKeybindings, setKeybindings } from "./keybindings.ts";
import {
  checkKeybindings,
  checkSettingsSection,
  checkWorkspaces,
  createSettingsFile,
  LAYOUT_PREFIX,
  settingsIn,
  type Keybindings,
  type SectionId,
  type SettingsFile,
  type SettingValues,
  type WorkspacesSection,
} from "./schema.ts";

export interface ApplyResult {
  summary: string;
  /** Some of it is only picked up when the studio opens again. */
  reload?: boolean;
}

/** `check` is the only way into `apply`: it must rebuild the data from known, plain values (never code). */
export interface SettingsSection<T = unknown> {
  id: SectionId;
  label: string;
  description: string;
  read(): T | null;
  check(raw: unknown): T | null;
  describe(value: T): string;
  apply(value: T): ApplyResult;
}

const sections = new Map<string, SettingsSection>();
const order: string[] = ["general", "theme", "workspaces", "keybindings", "extensions"];

export function registerSettingsSection<T>(section: SettingsSection<T>) {
  sections.set(section.id, section as SettingsSection);
  return () => void sections.delete(section.id);
}

export function settingsSections(): SettingsSection[] {
  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  return [...sections.values()].sort((a, b) => rank(a.id) - rank(b.id));
}

function valuesSection(
  id: SectionId,
  label: string,
  description: string,
  describe: (value: Partial<SettingValues>) => string,
): SettingsSection<Partial<SettingValues>> {
  return {
    id,
    label,
    description,
    read: () =>
      Object.fromEntries(
        settingsIn(id).map((key) => [key, getSettings()[key]]),
      ) as Partial<SettingValues>,
    check: (raw) => checkSettingsSection(id, raw),
    describe,
    apply: (value) => {
      setSettings(value);
      return { summary: `${plural(Object.keys(value).length, "setting")} applied` };
    },
  };
}

registerSettingsSection(
  valuesSection("general", "General", "Editor, run and accessibility settings", (value) =>
    plural(Object.keys(value).length, "setting"),
  ),
);

const THEMES = { system: "System", light: "Light", dark: "Dark" };

const themeSection = valuesSection("theme", "Theme", "Color themes and block colors", (value) => {
  const custom =
    (value["appearance.customThemes"]?.length ?? 0) +
    (value["appearance.customBlockStyles"]?.length ?? 0);
  return [
    value["appearance.theme"] && `${THEMES[value["appearance.theme"]]} theme`,
    value["appearance.blockColors"] === "auto"
      ? "blocks follow the theme"
      : value["appearance.blockColors"] && `${value["appearance.blockColors"]} blocks`,
    custom > 0 && plural(custom, "custom theme"),
  ]
    .filter(Boolean)
    .join(", ");
});

// Custom themes are added to the ones already here, replacing any with the same id.
const mergeById = <T extends { id: string }>(here: T[], incoming: T[] | undefined) =>
  incoming && [...here.filter((t) => !incoming.some((i) => i.id === t.id)), ...incoming].slice(-50);

registerSettingsSection({
  ...themeSection,
  apply: (value) =>
    themeSection.apply({
      ...value,
      ...(value["appearance.customThemes"] && {
        "appearance.customThemes": mergeById(
          getSettings()["appearance.customThemes"],
          value["appearance.customThemes"],
        ),
      }),
      ...(value["appearance.customBlockStyles"] && {
        "appearance.customBlockStyles": mergeById(
          getSettings()["appearance.customBlockStyles"],
          value["appearance.customBlockStyles"],
        ),
      }),
    }),
});

function readLayouts() {
  const layouts: Record<string, unknown> = {};
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(LAYOUT_PREFIX)) continue;
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      if (value !== null) layouts[key] = value;
    } catch {
      // Unreadable layouts aren't worth exporting.
    }
  }
  return layouts;
}

registerSettingsSection<WorkspacesSection>({
  id: "workspaces",
  label: "Workspaces",
  description: "Saved workspaces and panel layouts",
  read: () =>
    checkWorkspaces({
      saved: savedWorkspaces(),
      layouts: readLayouts(),
    }),
  check: checkWorkspaces,
  describe: (value) =>
    [
      value.saved.length > 0 && plural(value.saved.length, "workspace"),
      Object.keys(value.layouts).length > 0 && plural(Object.keys(value.layouts).length, "layout"),
    ]
      .filter(Boolean)
      .join(", "),
  apply: (value) => {
    const parts: string[] = [];
    if (value.saved.length) {
      const { added, replaced, skipped } = importWorkspaces(value.saved as SavedWorkspace[]);
      if (added) parts.push(`${plural(added, "workspace")} added`);
      if (replaced) parts.push(`${replaced} replaced`);
      if (skipped) parts.push(`${skipped} skipped (reserved name)`);
    }
    const layouts = Object.entries(value.layouts);
    for (const [key, layout] of layouts) {
      try {
        localStorage.setItem(key, JSON.stringify(layout));
      } catch {
        // Out of space: the rest still apply.
      }
    }
    if (layouts.length) parts.push(`${plural(layouts.length, "layout")} restored`);
    return {
      summary: parts.join(", ") || "Nothing changed",
      reload: layouts.length > 0,
    };
  },
});

registerSettingsSection<Keybindings>({
  id: "keybindings",
  label: "Keybindings",
  description: "Keyboard shortcuts you changed",
  read: () => (Object.keys(getKeybindings()).length ? getKeybindings() : null),
  check: checkKeybindings,
  describe: (value) => plural(Object.keys(value).length, "shortcut"),
  apply: (value) => {
    setKeybindings({ ...getKeybindings(), ...value });
    return { summary: `${plural(Object.keys(value).length, "shortcut")} applied` };
  },
});

export function exportSettings(ids: readonly string[]): SettingsFile {
  const data: Record<string, unknown> = {};
  for (const id of ids) {
    const value = sections.get(id)?.read();
    if (value != null) data[id] = value;
  }
  return createSettingsFile(data);
}

export interface ImportEntry {
  section: SettingsSection;
  value: unknown;
  summary: string;
}

export interface ImportPlan {
  entries: ImportEntry[];
  skipped: string[];
}

export function planImport(file: SettingsFile): ImportPlan {
  const entries: ImportEntry[] = [];
  const skipped: string[] = [];
  for (const [id, raw] of Object.entries(file.sections)) {
    const section = sections.get(id);
    const value = section?.check(raw);
    if (!section || value == null) skipped.push(section?.label ?? id);
    else entries.push({ section, value, summary: section.describe(value) });
  }
  const rank = settingsSections().map((s) => s.id);
  entries.sort((a, b) => rank.indexOf(a.section.id) - rank.indexOf(b.section.id));
  return { entries, skipped };
}

export interface AppliedSection extends ApplyResult {
  label: string;
  failed?: boolean;
}

export function applyImport(plan: ImportPlan, ids: readonly string[]): AppliedSection[] {
  return plan.entries
    .filter((entry) => ids.includes(entry.section.id))
    .map(({ section, value }) => {
      try {
        return { label: section.label, ...section.apply(value) };
      } catch {
        return { label: section.label, summary: "Couldn't apply", failed: true };
      }
    });
}
