import { createRequest } from "../../extensions/requests.ts";
import { store, useStudio } from "../../project/store.ts";
import { choose, showsBy, useChoices } from "../shell/dock/choices.ts";
import { projectChoicesKey } from "../shell/dock/views.ts";

export const sectionRequest = createRequest<{ key: string; seq: number } | null>(null);
let seq = 0;

/** Opens a collapsed side bar section, if it is closed. */
export const expandSection = (group: string, id: string) =>
  sectionRequest.set({ key: `${group}/${id}`, seq: ++seq });

const HIDDEN_KEY = "sprocket:hidden-sections";

function load(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "{}");
  } catch {
    return {};
  }
}

/** Sections the user showed or hid, by `group/id`; the rest follow their default. */
export const sectionVisibility = createRequest<Record<string, boolean>>(load());

function setSectionHidden(group: string, id: string, hidden: boolean) {
  const next = { ...sectionVisibility.get(), [`${group}/${id}`]: hidden };
  sectionVisibility.set(next);
  try {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
  } catch {}
}

export interface SectionInfo {
  id: string;
  title: string;
  /** What menus call it, when its header shows something else. */
  menuTitle?: string;
  defaultHidden?: boolean;
  /** Each project remembers whether it shows, instead of one choice for all of them. */
  perProject?: boolean;
}

/** Whether a section is out of the side bar: the person's choice, else its default. */
export function useSectionHidden() {
  const everywhere = sectionVisibility.useValue();
  const here = useChoices(projectChoicesKey(useStudio((s) => s.workspace)));
  return (group: string, s: SectionInfo) =>
    s.perProject
      ? !showsBy(here, `${group}/${s.id}`, !s.defaultHidden)
      : (everywhere[`${group}/${s.id}`] ?? s.defaultHidden ?? false);
}

export function hideSection(group: string, s: SectionInfo, hidden: boolean) {
  if (!s.perProject) return setSectionHidden(group, s.id, hidden);
  const key = projectChoicesKey(store.state.workspace);
  choose(key, `${group}/${s.id}`, hidden ? "closed" : "opened");
}

/** What each mounted side view offers, so its title bar can list the sections too. */
export const sectionRegistry = createRequest<Record<string, SectionInfo[]>>({});

const VIEWS_KEY = "sprocket:hidden-side-views";

function loadViews(): string[] {
  try {
    return JSON.parse(localStorage.getItem(VIEWS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

/** Side views the user hid from the activity bar. */
export const hiddenViews = createRequest<string[]>(loadViews());

export function setViewHidden(view: string, hidden: boolean) {
  const rest = hiddenViews.get().filter((v) => v !== view);
  const next = hidden ? [...rest, view] : rest;
  hiddenViews.set(next);
  try {
    localStorage.setItem(VIEWS_KEY, JSON.stringify(next));
  } catch {}
}
