import { store } from "../project/store.ts";
import { onSaveProjectValues, setProjectValues } from "../settings.ts";

// The open project's settings, laid over yours while it's open. A lesson's project has none.

let seen: unknown;
function apply() {
  const next = store.state.owner ? undefined : store.state.project.studio;
  if (next === seen) return;
  seen = next;
  setProjectValues(next);
}

onSaveProjectValues((next) => store.setStudioSettings(next));

if (typeof window !== "undefined") {
  apply();
  // On its own line: in production, what is inside `hot?.dispose()` never runs.
  const stop = store.subscribe(apply);
  import.meta.hot?.dispose(stop);
}
