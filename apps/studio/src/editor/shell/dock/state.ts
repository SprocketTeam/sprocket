import type { DockviewApi } from "dockview-react";
import { isMobileViewport } from "../mobile.ts";
import { bottomBar, rightBar, type BottomView, type RightView } from "../bar.ts";

// The first four are where a project with no saved layout starts, by its kind.
export type LayoutPreset = "app" | "game" | "code" | "lesson" | "full" | "focused" | "mobile";
export type DockPanel = "scene" | "preview" | "peek" | BottomView | RightView;
export type BarName = "sidebar" | "bottom" | "right";
export const BAR_NAMES: BarName[] = ["sidebar", "bottom", "right"];
export type BarArea = "bottom" | "right";
// Where each bar view lives until it's dragged somewhere else.
export const HOME: Record<BottomView | RightView, BarArea> = {
  output: "bottom",
  problems: "bottom",
  references: "bottom",
  assets: "bottom",
  mixer: "bottom",
  animation: "bottom",
  debugger: "bottom",
  inspector: "right",
  signals: "right",
  history: "right",
};
export const BAR_STATE = { bottom: bottomBar, right: rightBar };
export const isBarView = (id: string): id is BottomView | RightView => id in HOME;

// Kept across hot updates: the dock is set up once, and an edit here mustn't lose it.
// The bars' own docks, so tabs move between them and the editor area like within one dock.
export const bars: Partial<Record<BarArea, DockviewApi>> = import.meta.hot?.data.bars ?? {};
export const state = {
  dock: (import.meta.hot?.data.dock ?? null) as DockviewApi | null,
  /** Whether what's laid out now is the phone layout, which the window can have outgrown. */
  phone: (import.meta.hot?.data.phone ?? isMobileViewport()) as boolean,
  ownedMode: (import.meta.hot?.data.ownedMode ?? false) as boolean,
  // Rebuilding a bar removes its tabs on the way; that mustn't close it.
  filling: 0,
  previewFor: null as string | null,
  // Like Unity, Run brings Game forward and Stop goes back to Scene when Run took its place.
  sceneBeforeRun: false,
  /** Another workspace is being laid out, so tabs that come forward on the way were not picked. */
  switching: false,
  // The Studio remounts for each workspace; the old dock's subscriptions would keep it alive.
  detach: undefined as (() => void) | undefined,
};
import.meta.hot?.dispose((data) => {
  data.bars = bars;
  data.dock = state.dock;
  data.ownedMode = state.ownedMode;
  data.phone = state.phone;
});
