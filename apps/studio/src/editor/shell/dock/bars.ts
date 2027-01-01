import type { DockviewApi } from "dockview-react";
import { isMobileViewport } from "../mobile.ts";
import { bottomBar, rightBar, type BottomView, type RightView } from "../bar.ts";
import { activeWorkspace, updateActiveWorkspace } from "../workspaces.ts";
import {
  layoutKey,
  workspaceViews,
  ownedSidePanels,
  addSidePanel,
  plannedBarPanels,
  dockPanelAllowed,
} from "./views.ts";
import { findPanel } from "./lookup.ts";
import { guardCloses, oneOfEach } from "./patches.ts";
import { layoutSnapshot } from "./layout.ts";
import { TITLES } from "./panels.ts";
import { layoutKind } from "./tabs.ts";
import { acceptMoves, watchWindows } from "./moves.ts";
import { bars, state, type BarArea, HOME, BAR_STATE, isBarView } from "./state.ts";
import { choosePanel, panelChoice, panelShows } from "./panelChoices.ts";
import { recordStudioTabs, restoreStudioTabs } from "./studioTabs.ts";
import { store } from "../../../project/store.ts";

const hasLayout = (area: BarArea) => {
  try {
    return localStorage.getItem(layoutKey(area)) !== null;
  } catch {
    return false;
  }
};

export const barKey = (area: BarArea) => `${layoutKey(area)}:dock`;

/** A bar's views: its saved layout, else the views that live there by default. */
export function fillBar(area: BarArea, api: DockviewApi, json?: unknown) {
  state.filling++;
  try {
    fillBarInner(area, api, json);
  } finally {
    state.filling--;
  }
}

function fillBarInner(area: BarArea, api: DockviewApi, json?: unknown) {
  let saved = json;
  if (!saved)
    try {
      saved = JSON.parse(localStorage.getItem(barKey(area)) ?? "null");
    } catch {}
  api.clear();
  if (saved)
    try {
      api.fromJSON(saved as Parameters<DockviewApi["fromJSON"]>[0]);
    } catch {
      api.clear();
    }
  if (!saved || api.panels.length === 0) defaultBar(area, api);
  // Saved layouts keep the title they were saved with; Output is Console now.
  api.getPanel("output")?.api.setTitle(TITLES.output);
  if (saved && !json) followChoices(area, api);
  // A view the editor area already has doesn't also stay here.
  for (const panel of api.panels)
    if (state.dock?.getPanel(panel.id) || (area === "right" && bars.bottom?.getPanel(panel.id)))
      api.removePanel(panel);
  restoreStudioTabs(api);
  if (saved && !activeWorkspace())
    if (area === "right") addOwnedSides(api);
    else addOwnedBottom(api);
  for (const panel of api.panels.filter((p) => !dockPanelAllowed(p.id))) api.removePanel(panel);
}

const isGame = () => store.state.project.type === "game";

// A saved layout can hold a panel the person closed (an error opened Console again), or Assets
// from when a default opened it, in a project that isn't a game now.
function followChoices(area: BarArea, api: DockviewApi) {
  for (const panel of api.panels)
    if (isBarView(panel.id) && panelChoice(panel.id) === "closed") api.removePanel(panel);
  if (HOME.assets !== area) return;
  const assets = api.getPanel("assets");
  const shows = panelShows("assets", isGame() && workspaceViews().output);
  if (assets && !shows) api.removePanel(assets);
  else if (!shows || findPanel("assets") || plannedBarPanels(area)) return;
  else api.addPanel({ id: "assets", component: "assets", title: TITLES.assets, inactive: true });
}

function addOwnedSides(api: DockviewApi, area: BarArea = "right") {
  if (!state.ownedMode || isMobileViewport()) return;
  const isOwned = (id: string) => ownedSidePanels(area).some((side) => side.id === id);
  ownedSidePanels(area).forEach((side, i) => {
    if (findPanel(side.id)) return;
    // Under the Inspector, so a lesson and what it asks about both show.
    const mates = api.groups.find((group) => group.panels.some((p) => isOwned(p.id)));
    const above = api.groups.at(-1);
    addSidePanel(
      side,
      mates
        ? { referenceGroup: mates.id, direction: "within", index: i }
        : above && { referenceGroup: above.id, direction: "below" },
      i > 0,
      api,
      mates || !above ? undefined : Math.round((api.height || innerHeight) * 0.7),
    );
  });
}

function defaultBar(area: BarArea, api: DockviewApi) {
  api.clear();
  const planned = plannedBarPanels(area);
  if (planned) {
    for (const item of planned) {
      if (typeof item !== "string") addSidePanel(item, undefined, api.panels.length > 0, api);
      else if (!state.dock?.getPanel(item) && panelShows(item, true))
        api.addPanel({
          id: item,
          component: item,
          title: TITLES[item as BottomView | RightView],
          inactive: api.panels.length > 0,
        });
    }
    return;
  }
  const views = workspaceViews();
  const files = layoutKind() === "files";
  const shows: Record<BottomView | RightView, boolean> = {
    output: views.output,
    problems: views.output,
    references: false,
    assets: views.output && isGame(),
    mixer: false,
    animation: false,
    debugger: false,
    inspector: views.inspector && !files,
    signals: views.inspector && !files,
    history: false,
  };
  // A project of only files has no scene to inspect, so its Console takes the right.
  const home = (id: BottomView | RightView) =>
    files && (id === "output" || id === "problems") ? "right" : HOME[id];
  for (const id of Object.keys(HOME) as (BottomView | RightView)[]) {
    if (home(id) !== area || !dockPanelAllowed(id)) continue;
    if (!panelShows(id, shows[id]) || state.dock?.getPanel(id)) continue;
    api.addPanel({ id, component: id, title: TITLES[id], inactive: api.panels.length > 0 });
  }
  if (area === "right") addOwnedSides(api);
  if (area === "bottom") addOwnedBottom(api);
}

// After Output and Assets, so a lesson's Course tab sits beside them without taking over.
function addOwnedBottom(api: DockviewApi) {
  if (!state.ownedMode || isMobileViewport()) return;
  for (const panel of ownedSidePanels("bottom"))
    if (!findPanel(panel.id)) addSidePanel(panel, undefined, api.panels.length > 0, api);
}

/** The bar's dock is mounted again (Strict Mode remounts without a new onReady). */
export function keepBar(area: BarArea, api: DockviewApi) {
  bars[area] = api;
}

/** A bar that unmounted (the editor area remounting) mustn't be cleared or filled again. */
export function detachBar(area: BarArea, api: DockviewApi) {
  if (bars[area] === api) delete bars[area];
}

export function attachBar(area: BarArea, api: DockviewApi) {
  bars[area] = api;
  acceptMoves(api);
  watchWindows(api);
  oneOfEach(api);
  guardCloses(api);
  const custom = activeWorkspace()?.dock as { bars?: Record<string, unknown> } | undefined;
  // Saved before its bars were remembered apart from the project's.
  const was = custom?.bars?.[area];
  if (was && !hasLayout(area)) BAR_STATE[area].apply(was as never);
  fillBar(area, api, custom?.bars?.[`${area}Dock`]);
  const attachedTo = store.state.workspace;
  api.onDidMovePanel(({ panel }) => choosePanel(panel.id, "opened"));
  // Closing a bar's last tab closes the bar, as if toggled off.
  api.onDidRemovePanel(() => {
    if (!state.filling && api.panels.length === 0) BAR_STATE[area].close();
  });
  api.onDidLayoutChange(() => {
    if (store.state.workspace !== attachedTo || isMobileViewport() !== state.phone) return;
    recordStudioTabs();
    if (activeWorkspace()) return updateActiveWorkspace(layoutSnapshot());
    try {
      localStorage.setItem(barKey(area), JSON.stringify(api.toJSON()));
    } catch {
      // The layout is a convenience; losing it is fine.
    }
  });
}

/** Points the bars at the open workspace's own open and closed, and shows that. */
export function startBars() {
  const views = workspaceViews();
  const phone = isMobileViewport();
  bottomBar.start(layoutKey("bottom"), !phone && views.output);
  rightBar.start(layoutKey("right"), !phone && views.inspector);
  bottomBar.apply(bottomBar.saved());
  rightBar.apply(rightBar.saved());
}

export function resetBars() {
  for (const area of ["bottom", "right"] as const) {
    const api = bars[area];
    if (!api) continue;
    state.filling++;
    try {
      defaultBar(area, api);
    } finally {
      state.filling--;
    }
  }
}
