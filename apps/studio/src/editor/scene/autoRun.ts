import { runsLive } from "../../project/appProject.ts";
import { store } from "../../project/store.ts";
import { autoStart } from "./runner.ts";

// An app runs as soon as it opens, like a dev server: edits apply live while it runs (ADR 0008),
// and when it isn't running (it couldn't start, or was stopped) the next edit starts it again.
const AFTER_EDIT_MS = 600;

let workspace: string | null = null;
let project = store.state.project;
let running = store.state.running;
// Stopped on purpose (Stop, the Debugger): it waits for the next edit or Reload.
let held = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function schedule(delay: number) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    const s = store.state;
    if (!s.running && !held && runsLive(s.project)) autoStart();
  }, delay);
}

function check() {
  const s = store.state;
  const wasRunning = running;
  running = s.running;
  if (s.workspace !== workspace) {
    workspace = s.workspace;
    project = s.project;
    held = false;
    schedule(0);
  } else if (s.project !== project) {
    project = s.project;
    held = false;
    if (!s.running) schedule(AFTER_EDIT_MS);
  } else if (wasRunning && !s.running) held = true;
}

if (typeof window !== "undefined") {
  const unsubscribe = store.subscribe(check);
  check();
  import.meta.hot?.dispose(() => {
    unsubscribe();
    clearTimeout(timer);
  });
}
