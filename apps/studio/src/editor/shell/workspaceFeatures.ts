import {
  isProjectExtension,
  panelAllowed,
  SIDE_VIEWS,
  STUDIO_PANELS,
  type Extension,
  type SettingOverride,
  type SideView,
  type WorkspaceFeatures,
} from "@sprocket/lang";
import type { SettingId } from "../../settings.ts";

/** The settings the dialog lets a workspace set, in its order. */
export const WORKSPACE_SETTINGS: SettingId[] = [
  "editor.splitViews",
  "files.newScripts",
  "blocks.showIcons",
  "canvas.backpack",
  "appearance.titleBar",
  "appearance.activityBar",
  "appearance.statusBar",
];

export interface PanelChoice {
  /** Its name in a workspace's features. */
  name: string;
  /** The extension that adds it. */
  extension?: string;
  title: string;
}

/** The parts of a workspace's features that the dialog edits. */
export interface FeatureChoices {
  keepOpenEditors: boolean;
  hiddenPanels: string[];
  sideViews: SideView[];
  settings: Record<string, SettingOverride>;
  /** The editor extensions that work in it; null for all of them. */
  extensions: string[] | null;
}

// Every workspace edits and plays, so Scene and Game aren't a choice.
export const PANEL_CHOICES = STUDIO_PANELS.filter((p) => p !== "scene" && p !== "game");

/** The panels that extensions open beside the studio's; one that waits for something, like a lesson, isn't listed. */
export const extensionPanels = (extensions: readonly Extension[]): PanelChoice[] =>
  extensions.flatMap((e) =>
    (e.contributes.panels ?? [])
      .filter((p) => !p.when && p.location !== "activity" && p.location !== "devtools")
      .map((p) => ({ name: `${e.id}/${p.id}`, extension: e.id, title: p.title })),
  );

/** The ones a workspace can turn off. What an extension adds to a project belongs to the project (ADR 0058). */
export const editorExtensions = (extensions: readonly Extension[]) =>
  extensions.filter((e) => !isProjectExtension(e));

export function choicesOf(
  features: WorkspaceFeatures,
  panels: readonly string[],
  extensions: readonly Extension[],
): FeatureChoices {
  const projectOnly = new Set(extensions.filter(isProjectExtension).map((e) => e.id));
  return {
    keepOpenEditors: features.keepOpenEditors === true,
    hiddenPanels: panels.filter((p) => !panelAllowed(features, p)),
    sideViews: features.views?.sideViews ?? [...SIDE_VIEWS],
    settings: features.settings ?? {},
    extensions: features.extensions?.filter((id) => !projectOnly.has(id)) ?? null,
  };
}

/** The features with what the dialog changed. Whatever it doesn't show, or doesn't know now, stays. */
export function withChoices(
  { panels, hidePanels, extensions: _e, keepOpenEditors: _k, ...rest }: WorkspaceFeatures,
  choices: FeatureChoices,
  known: readonly string[],
): WorkspaceFeatures {
  const hidden = new Set(choices.hiddenPanels);
  const others = (hidePanels ?? []).filter((p) => !known.includes(p));
  const hide = [...others, ...choices.hiddenPanels];
  const only = panels && [
    ...panels.filter((p) => !known.includes(p)),
    ...known.filter((p) => !hidden.has(p)),
  ];
  const allViews = SIDE_VIEWS.every((v) => choices.sideViews.includes(v));
  const { sideViews: _s, ...views } = rest.views ?? {};
  const out: WorkspaceFeatures = {
    ...rest,
    views: allViews ? views : { ...views, sideViews: choices.sideViews },
    settings: choices.settings,
    ...(choices.keepOpenEditors && { keepOpenEditors: true }),
    ...(only && { panels: only }),
    ...(hide.length && { hidePanels: hide }),
    ...(choices.extensions && { extensions: choices.extensions }),
  };
  if (!Object.keys(out.views!).length) delete out.views;
  if (!Object.keys(out.settings!).length) delete out.settings;
  return out;
}

/** The list after an extension is turned on or off; null when every installed one is on. */
export function toggleExtension(
  list: string[] | null,
  installed: readonly string[],
  id: string,
  on: boolean,
): string[] | null {
  const now = list ?? installed;
  const next = on ? [...new Set([...now, id])] : now.filter((e) => e !== id);
  return installed.every((e) => next.includes(e)) ? null : next;
}
