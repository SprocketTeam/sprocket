import { useSyncExternalStore } from "react";
import { emit } from "../../listeners.ts";

export interface BarHandle {
  collapse(): void;
  expand(): void;
  resize(size: string): void;
  getSize(): { inPixels: number };
  /** Whether it shows now, for one that can be attached after the bar opened or closed. */
  isOpen?(): boolean;
}

export interface BarState<V extends string> {
  view: V;
  open: boolean;
  /** Width for a side bar, height for the bottom panel, in pixels. */
  width: number;
}

/** A closable bar around the editor area, like VS Code's side bars and panel. */
export function createBar<V extends string>(name: string, defaults: BarState<V>) {
  const hot = import.meta.hot?.data[`bar:${name}`] as
    | {
        panel: BarHandle | null;
        state: BarState<V>;
        storageKey: string | null;
        held: boolean | null;
      }
    | undefined;
  let panel: BarHandle | null = hot?.panel ?? null;
  let state: BarState<V> = hot?.state ?? defaults;
  let storageKey: string | null = hot?.storageKey ?? null;
  // While Zen Mode holds the bar closed: whether it was open, which is what gets saved.
  let held: boolean | null = hot?.held ?? null;
  import.meta.hot?.dispose((data) => {
    data[`bar:${name}`] = { panel, state, storageKey, held };
  });

  const listeners = new Set<() => void>();
  const asSaved = () => ({ ...state, open: held ?? state.open });
  const holdClosed = () => {
    held = state.open;
    state = { ...state, open: false };
  };
  const save = (patch: Partial<BarState<V>>) => {
    state = { ...state, ...patch };
    if (storageKey) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(asSaved()));
      } catch {
        // A convenience; losing it is fine.
      }
    }
  };
  const set = (patch: Partial<BarState<V>>) => {
    save(patch);
    emit(listeners);
  };

  function expand() {
    if (!panel) return;
    // Expanding reports a size of its own, so read the size before it does.
    const { width } = state;
    panel.expand();
    panel.resize(`${width}px`);
  }

  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };

  const bar = {
    /** `fresh` wins over what was saved: a project opening for the first time. */
    start: (key: string, open: boolean, fresh?: Partial<BarState<V>>): BarState<V> => {
      // Called while rendering, so nothing hears it yet.
      if (key === storageKey) {
        if (fresh) save(fresh);
        if (fresh && held !== null && state.open) holdClosed();
        return state;
      }
      const holding = held !== null;
      held = null;
      storageKey = key;
      let saved: Partial<BarState<V>> = {};
      try {
        saved = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<BarState<V>>;
      } catch {}
      state = { ...defaults, open, ...saved };
      if (fresh) save(fresh);
      if (holding) holdClosed();
      return state;
    },
    attach: (handle: BarHandle | null) => {
      panel = handle;
      if (!handle?.isOpen || handle.isOpen() === state.open) return;
      if (state.open) expand();
      else handle.collapse();
    },
    resized: (pixels: number) => {
      const open = pixels > 0;
      if (open !== state.open) set({ open });
    },
    // Only a finished drag sets the size: one that collapses passes through smaller sizes on the way.
    dragged: () => {
      const pixels = Math.round(panel?.getSize().inPixels ?? 0);
      if (pixels > 0 && pixels !== state.width) set({ width: pixels });
    },
    /** Opens on `view`, or closes when it's already showing. */
    toggleView: (view: V) => {
      if (state.open && state.view === view) panel?.collapse();
      else bar.show(view);
    },
    toggle: () => {
      if (state.open) panel?.collapse();
      else expand();
    },
    show: (view: V = state.view) => {
      set({ view });
      if (!state.open || !panel?.getSize().inPixels) expand();
    },
    close: () => {
      panel?.collapse();
    },
    setOpen: (open: boolean) => {
      set({ open });
      if (!panel) return;
      if (open) expand();
      else panel.collapse();
    },
    /** Closes it until `release`, without forgetting whether it was open. */
    hold: () => {
      if (held !== null) return;
      holdClosed();
      emit(listeners);
      panel?.collapse();
    },
    release: () => {
      const open = held;
      held = null;
      if (open !== null) bar.setOpen(open);
    },
    /** Its first size again. A closed bar opens with it. */
    resetSize: () => {
      set({ width: defaults.width });
      if (state.open) panel?.resize(`${defaults.width}px`);
    },
    reset: (open: boolean) => {
      if (held !== null) {
        held = open;
        return set({ width: defaults.width });
      }
      set({ width: defaults.width, open });
      if (!panel) return;
      if (open) expand();
      else panel.collapse();
    },
    get: (): BarState<V> => state,
    /** Its state without Zen Mode, for a saved layout. */
    saved: (): BarState<V> => asSaved(),
    apply: (next: BarState<V>) => {
      if (held !== null) {
        held = next.open;
        return set({ view: next.view, width: next.width });
      }
      set({ view: next.view, width: next.width, open: next.open });
      if (!panel) return;
      if (next.open) expand();
      else panel.collapse();
    },
    useBar: (): BarState<V> => useSyncExternalStore(subscribe, () => state),
  };
  return bar;
}

export type BottomView =
  | "output"
  | "problems"
  | "references"
  | "assets"
  | "mixer"
  | "animation"
  | "debugger";
export type RightView = "inspector" | "signals" | "history";

export const bottomBar = createBar<BottomView>("bottom", {
  view: "output",
  open: true,
  width: 190,
});

export const rightBar = createBar<RightView>("right", {
  view: "inspector",
  open: true,
  width: 320,
});
