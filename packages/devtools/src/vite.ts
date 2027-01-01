import { relative } from "node:path";
import type { Plugin } from "vite-plus";
import { disposeReruns } from "./disposeReruns.ts";
import { linkedSourcemaps } from "./linkedSourcemaps.ts";
import { wipe } from "./wipe.ts";

/** What every app's dev server needs for hot updates and the devtools. Kept as one plugin list, so adding to it leaves the apps' configs alone. */
export const updates = (): Plugin[] => [pausable(), disposeReruns(), linkedSourcemaps(), wipe()];

// Dev only: the devtools can pause hot updates. Changed files are held back (the page keeps its
// code and state) until Resume, which reloads once. Config changes still restart the server.
function pausable(): Plugin {
  let paused = false;
  const changed = new Set<string>();
  return {
    name: "sprocket-updates",
    apply: "serve",
    configureServer(server) {
      const hot = server.environments.client.hot;
      const state = () => ({ paused, changed: [...changed] });
      hot.on("vite:client:connect", (_, client) => client.send("sprocket:updates", state()));
      hot.on("sprocket:pause-updates", ({ paused: next }) => {
        if (next === paused) return;
        paused = next;
        const reload = !paused && changed.size > 0;
        changed.clear();
        hot.send("sprocket:updates", state());
        if (reload) hot.send({ type: "full-reload" });
      });
    },
    hotUpdate: {
      // After every other plugin, so none can add a module back.
      order: "post",
      handler({ file }) {
        if (!paused) return;
        if (this.environment.name === "client") {
          const size = changed.size;
          changed.add(relative(this.environment.config.root, file));
          if (changed.size !== size)
            this.environment.hot.send("sprocket:updates", { paused, changed: [...changed] });
        }
        return [];
      },
    },
  };
}
