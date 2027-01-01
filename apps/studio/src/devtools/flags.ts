import { useSyncExternalStore } from "react";
import { SIDE_VIEWS, type SideView } from "@sprocket/lang";
import { emit } from "../listeners.ts";

// Switches for unfinished work and dev conveniences. A feature reads its flag with `devFlag` /
// `useDevFlag`; they're always off outside dev.
export const DEV_FLAGS = {
  keepWork: {
    title: "Keep work across reloads",
    description:
      "When a code change reloads the page, save the project, skip the leave prompt, and bring back undo history and the selection.",
    on: true,
  },
  workspaceViews: {
    title: "Override workspace views",
    description:
      "In an extension's workspace (like a lesson), use the switches in Workspace instead of the views it asks for.",
  },
} satisfies Record<string, { title: string; description: string; on?: boolean }>;

export type DevFlag = keyof typeof DEV_FLAGS;

export interface ViewOverrides {
  explorer: boolean;
  inspector: boolean;
  output: boolean;
  typescript: boolean;
  html: boolean;
  pageEditing: boolean;
  menubar: boolean;
  sideViews: SideView[];
}

interface DevState {
  flags: Partial<Record<DevFlag, boolean>>;
  workspaceViews: ViewOverrides;
}

const KEY = "sprocket:dev";
const listeners = new Set<() => void>();
let state: DevState = read();

function read(): DevState {
  const fallback: DevState = {
    flags: {},
    workspaceViews: {
      explorer: true,
      inspector: true,
      output: true,
      typescript: true,
      html: true,
      pageEditing: true,
      menubar: true,
      sideViews: [...SIDE_VIEWS],
    },
  };
  if (typeof localStorage === "undefined") return fallback;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<DevState> | null;
    return {
      ...fallback,
      ...raw,
      workspaceViews: { ...fallback.workspaceViews, ...raw?.workspaceViews },
    };
  } catch {
    return fallback;
  }
}

function write(next: DevState) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Dev convenience only.
  }
  emit(listeners);
}

export const flagOn = (flags: DevState["flags"], flag: DevFlag) =>
  flags[flag] ?? (DEV_FLAGS[flag] as { on?: boolean }).on === true;

export const devFlag = (flag: DevFlag) => import.meta.env.DEV && flagOn(state.flags, flag);

export const setDevFlag = (flag: DevFlag, on: boolean) =>
  write({ ...state, flags: { ...state.flags, [flag]: on } });

export const viewOverrides = (): ViewOverrides | null =>
  devFlag("workspaceViews") ? state.workspaceViews : null;

export const setViewOverride = (view: Exclude<keyof ViewOverrides, "sideViews">, on: boolean) =>
  write({ ...state, workspaceViews: { ...state.workspaceViews, [view]: on } });

export const setSideViewOverride = (view: SideView, on: boolean) => {
  const shown = state.workspaceViews.sideViews.filter((v) => v !== view);
  const sideViews = on ? SIDE_VIEWS.filter((v) => v === view || shown.includes(v)) : shown;
  write({ ...state, workspaceViews: { ...state.workspaceViews, sideViews } });
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useDevState(): DevState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}

export const useDevFlag = (flag: DevFlag) =>
  flagOn(useDevState().flags, flag) && import.meta.env.DEV;
