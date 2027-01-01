export interface UpdatesState {
  paused: boolean;
  changed: string[];
}

declare module "vite/types/customEvent.d.ts" {
  interface CustomEventMap {
    "sprocket:updates": UpdatesState;
    "sprocket:pause-updates": { paused: boolean };
  }
}

const listeners = new Set<() => void>();
let state: UpdatesState = { paused: false, changed: [] };

if (import.meta.hot) {
  import.meta.hot.on("sprocket:updates", (next) => {
    state = next;
    for (const listener of listeners) listener();
  });
  if (typeof document !== "undefined") {
    void import("./inspector.ts").then(({ raiseInspector }) => {
      import.meta.hot!.dispose(raiseInspector());
    });
    void import("./wrench.ts").then(({ showWrench }) => {
      import.meta.hot!.dispose(showWrench());
    });
  }
}

export const getUpdates = () => state;

export const setUpdatesPaused = (paused: boolean) =>
  import.meta.hot?.send("sprocket:pause-updates", { paused });

export const subscribeUpdates = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
