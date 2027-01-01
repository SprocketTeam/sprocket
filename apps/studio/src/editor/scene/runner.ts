// TODO(milestone 3): move into the sandboxed iframe described in DESIGN.md.

import { projectStorage } from "../projects/storage.ts";
import { beforeRun, keptKinds } from "../../extensions/variables.ts";
import {
  extensions,
  findBlock,
  plural,
  listenForKey,
  listenForKeyUp,
  type Runtime,
  type Value,
} from "@sprocket/lang";
import {
  allNodes,
  findScene,
  hasMadeScenes,
  mainFile,
  serverFiles,
  type Project,
  type PropValue,
} from "../../project/model.ts";
import { soundsUsed } from "../../project/sounds.ts";
import { AppSession } from "../../project/session.ts";
import { forgetFocus } from "./screen/focusTrail.ts";
import { WebAudio } from "../../project/audio.ts";
import { deniedFor } from "../../extensions/denied.ts";
import { setLocalMatch } from "../../networking/matchPlace.ts";
import { devLog } from "../../devtools/events.ts";
import { projectSceneWord, runsLive } from "../../project/appProject.ts";
import { shownSceneId, store } from "../../project/store.ts";
import { leaveGame, openScript, showGame, showPanel } from "../shell/dock/dock.ts";
import { notify, runIssue, type RunIssue } from "../shell/notifications.ts";
import { onWorkspaceChange } from "../shell/workspaces.ts";
import { currentSurfaces, focusApp, onSurfacesChange } from "../shell/surfaces.ts";
import { getSetting } from "../../settings.ts";
import { projectLink, urlParams } from "../../player/link.ts";
import { copyText } from "../../ui/copy.ts";
import { combinedViews, viewMode } from "./viewMode.ts";
import { afterPlay } from "./playChanges.ts";
import { holdRunAssets } from "./runAssets.ts";
import { beginTransition, cancelTransitions, watchPresses } from "./transition.ts";
import { cursorHidden, resetGameCursor, setGameCursor, setGameCursorImage } from "./cursor.ts";
import { setGameShake } from "./shake.ts";
import { changeQuestion, dropQuestions, gameQuestions, pressQuestion } from "./questions.ts";
import { isAskedId } from "../../project/question.ts";
import { ticksFor } from "../../project/runtimeSettings.ts";
import { frameCap } from "./frameCap.ts";
import { frameTimes } from "./frameTimes.ts";
import {
  clearHeldKeys,
  clearPressTimes,
  isKeyDown,
  keyPressTime,
  trackHeldKeys,
} from "./heldKeys.ts";
import { onBreakpointsChange } from "../../project/breakpoints.ts";
import {
  applyBreakpoints,
  attachSession,
  followWorkspace,
  getPaused,
  isPaused,
  onPausedChange,
  revealPaused,
  syncPaused,
} from "./debugger.ts";

// Play mode, as in Unity: Run starts it, and it lasts until Stop, however long scripts take.
let session: AppSession | null = null;
let playing = "";
let frame = 0;
let assets: ReturnType<typeof holdRunAssets> | undefined;
let listeners: (() => void)[] = [];

function locate(scriptId: string, nodeId: string) {
  const aliases = store.state.analyses[scriptId]?.aliases;
  return { scriptId, blockId: aliases?.get(nodeId) ?? nodeId };
}

export function showRunIssue(issue: RunIssue | null = runIssue.get()) {
  showPanel("output");
  const at = issue?.at;
  if (!at) return;
  openScript(at.scriptId);
  if (at.blockId) requestAnimationFrame(() => store.reveal(at.scriptId, at.blockId));
}

/** A match for this run, in this page. A player's page has only shared projects' matches. */
async function startMatch(project: Project) {
  const files = serverFiles(project);
  if (import.meta.env.SPROCKET_PLAYER) return undefined;
  if (!files.length) {
    store.log("Server", "No script runs on the server. Turn on Run on Server for one.", "error");
    return undefined;
  }
  const { localMatch } = await import("@sprocket/multiplayer/match");
  const made = localMatch(files, {
    print: (name, text) => store.log(`${name} (server)`, text, "log"),
    error: (name, message) => store.log(`${name} (server)`, message, "error"),
  });
  for (const problem of made.match.problems) store.log("Server", problem, "error");
  return made;
}

function report(issue: RunIssue) {
  notify({
    kind: "error",
    title: issue.kind === "check" ? "Can't run yet" : "Error while running",
    detail: issue.message,
    source: issue.source,
    actions: [{ label: "Show", run: () => showRunIssue(issue) }],
  });
}

// An app going to another page doesn't move the page you're editing.
const editingApp = () =>
  runsLive(store.state.project) && combinedViews() && viewMode.get() === "edit";

function publish(followScene = !editingApp()) {
  if (session)
    store.setApp(
      session.live,
      session.clones,
      session.view,
      session.sceneId || null,
      session.tree,
      followScene,
    );
}

// Hats listen on the app's surfaces only, so learner keys never reach studio shortcuts.
function listen() {
  for (const stopListening of listeners) stopListening();
  listeners = [];
  const app = session;
  if (!app) return;
  watchPresses();
  // Scripts restart on edits and clones; each new one gets the breakpoints too.
  applyBreakpoints();
  const hats = app.runtimes.flatMap(({ node, runtime }) =>
    runtime.hats.flatMap((hat) => {
      const found = findBlock(hat.extension, hat.block);
      if (!found?.behavior.listen) return [];
      const denied = deniedFor(hat.extension, found.extension);
      if (denied) {
        store.log(node.name, denied, "error");
        return [];
      }
      return [
        {
          behavior: found.behavior,
          fields: hat.fields,
          fire: () => app.fire(runtime, hat.scriptId),
        },
      ];
    }),
  );
  listeners = [trackHeldKeys(currentSurfaces())];
  listeners.push(
    ...currentSurfaces().flatMap((target) => [
      ...hats.map(({ behavior, fields, fire }) => behavior.listen!(fields, fire, { target })),
      ...app.keys.map(({ key, up, fire }) =>
        (up ? listenForKeyUp : listenForKey)(key, fire, target),
      ),
    ]),
  );
}

if (typeof window !== "undefined") {
  // A dependency's hot update re-runs this module without calling dispose, so the previous copy's
  // run would keep going where nothing can reach it to stop it.
  import.meta.hot?.data.teardown?.();
  const unsubscribe = store.subscribe(() => {
    if (!session) return;
    if (store.state.workspace !== playing) stop();
    // Edits apply while playing (ADR 0008).
    else session.update(store.state.project);
  });
  const unwatch = onSurfacesChange(listen);
  const unwatchBreakpoints = onBreakpointsChange(applyBreakpoints);
  const unwatchPause = onPausedChange(showPause);
  const unwatchWorkspace = onWorkspaceChange(followWorkspace);
  const teardown = () => {
    unsubscribe();
    unwatch();
    unwatchBreakpoints();
    unwatchPause();
    unwatchWorkspace();
    end();
    audio.close();
  };
  if (import.meta.hot) {
    import.meta.hot.data.teardown = teardown;
    import.meta.hot.dispose(teardown);
  }
}

// One audio engine for every run, so sounds decoded once stay ready.
const audio = new WebAudio(() => store.state.workspace);

/** Decodes the sounds a project's nodes play, so the first play of each starts at once. */
export const prepareSounds = ({ scenes }: Project) =>
  audio.prepare(soundsUsed(scenes.flatMap((s) => allNodes(s.root))));

/** How loud each audio bus is right now, 0 to 1, for the Mixer's meters. */
export const busMeters = () => audio.levels();

export const run = () => start();

/** Starts an app over from scratch, from its main page. */
export const refresh = () => start();

// An app starts on its own: it doesn't take focus or bring its panel forward, and problems
// show in Output without a toast.
export const autoStart = () => start(undefined, false, true);

/** Runs the scene being edited in place of the main scene; `alone`, a subscene skips its parent scene. */
export function runCurrentScene(alone = false) {
  const scene = store.currentScene();
  if (scene) start(scene.id, alone === true);
}

// An app starts on its own often; it asks the extensions keeping its variables at most this often then.
const QUIET_ASK_EVERY = 10_000;
let lastAsk = 0;
let pulling = false;

/** With variables an extension keeps, like Cloud variables, Run waits for it first (ADR 0043). */
function start(sceneId?: string, alone = false, quiet = false) {
  const { project } = store.state;
  const due = !quiet || Date.now() - lastAsk > QUIET_ASK_EVERY;
  if (!pulling && due && keptKinds(project).size) {
    pulling = true;
    lastAsk = Date.now();
    void beforeRun(project).finally(() => {
      pulling = false;
      begin(sceneId, alone, quiet);
    });
    return;
  }
  if (!pulling) begin(sceneId, alone, quiet);
}

function begin(sceneId?: string, alone = false, quiet = false) {
  const editing = quiet && { scene: shownSceneId(store.state), selected: store.state.selectedId };
  end();
  store.clearOutput();
  runIssue.set(null);
  const { project, workspace } = store.state;
  const empty = sceneId
    ? !findScene(project, sceneId)?.root
    : !mainFile(project) && !(hasMadeScenes(project) && project.scenes.some((s) => s.root));
  if (empty) {
    if (quiet) return;
    store.log(
      "System",
      `There's nothing to run yet. Open a project, or add a node to the ${projectSceneWord(project)}.`,
      "info",
    );
    return;
  }
  const app = new AppSession(project, {
    print: (node, scriptId, text) => store.log(node.name, text, "log", { scriptId, blockId: "" }),
    error: (node, scriptId, message, nodeId) => {
      const at = scriptId && nodeId ? locate(scriptId, nodeId) : undefined;
      store.log(node.name, message, "error", at);
      const current = runIssue.get();
      if (current) return runIssue.set({ ...current, more: current.more + 1 });
      const issue: RunIssue = { kind: "runtime", source: node.name, message, more: 0, at };
      runIssue.set(issue);
      report(issue);
    },
    info: (message) =>
      store.log(
        "System", // Sprocket System Message
        message,
        "info",
      ),
    storage: projectStorage,
    keyDown: isKeyDown,
    keyPressTime,
    changed: () => publish(),
    rewired: listen,
    spawned: applyBreakpoints,
    audio,
    transition: beginTransition,
    setCursorHidden: (hidden) => cursorHidden.set(hidden),
    setCursor: setGameCursor,
    setCursorImage: (image) => void setGameCursorImage(image),
    copyText,
    ...gameQuestions,
    shake: setGameShake,
    urlParams: projectLink()?.params ?? urlParams(new URLSearchParams()),
    projectLink: (values) => projectLink()?.to(values) ?? "",
    // A player's page has no debugger to go on from.
    ...(!import.meta.env.SPROCKET_PLAYER && { now: () => performance.now() }),
    get scriptTime() {
      return frameTimes.watched ? frameTimes.script : undefined;
    },
    unlimited: !getSetting("run.safetyLimits"),
  });
  if (!app.run(sceneId, alone)) {
    app.dispose();
    const problems = app.problems;
    store.log(
      "System", // Sprocket System Message
      `Failed to run project! Fix ${plural(problems.length, "problem")} first.`,
      "info",
    );
    for (const { node, script, diagnostic } of problems)
      store.log(node.name, diagnostic.message, "error", locate(script, diagnostic.nodeId));
    const first = problems[0];
    if (first) {
      const issue: RunIssue = {
        kind: "check",
        source: first.node.name,
        message: first.diagnostic.message,
        more: problems.length - 1,
        at: locate(first.script, first.diagnostic.nodeId),
      };
      runIssue.set(issue);
      if (!quiet) {
        report(issue);
        showPanel("output", "studio");
      }
    }
    return;
  }
  setLocalMatch(() => startMatch(project));
  frameTimes.clear();
  session = app;
  forgetFocus();
  void prepareSounds(project);
  assets = holdRunAssets(workspace, project);
  attachSession(app);
  playing = workspace;
  devLog("run", `Run ${project.name}`);
  store.setRunning(true);
  publish(quiet ? undefined : true);
  listen();
  // Starting on its own leaves the Scene panel on the page being edited.
  if (editing && store.state.playingScene !== editing.scene) {
    const mode = viewMode.get();
    store.editScene(editing.scene);
    if (editing.selected) store.select(editing.selected);
    viewMode.set(mode);
  }
  if (!quiet) {
    // A file has nothing to show, only what it prints.
    if (app.fileId) showPanel("output", "studio");
    else showGame(getSetting("run.openPreview"));
    focusApp();
    // A Game panel that was behind another tab shows (and takes keys) once it draws again.
    requestAnimationFrame(() => focusApp());
  }

  let last = performance.now();
  const due = frameCap();
  frame = requestAnimationFrame(function tick(now) {
    if (!due(now, Number(store.state.project.settings.maxFrameRate) || 0)) {
      if (session) frame = requestAnimationFrame(tick);
      return;
    }
    // Cap the step so a backgrounded tab doesn't fast-forward every wait at once.
    const gap = now - last;
    const dt = Math.min(gap / 1000, 0.1);
    last = now;
    if (!isPaused()) {
      const start = performance.now();
      const app = session;
      const ticks = ticksFor(store.state.project.settings, dt);
      for (let i = 0; i < ticks.count && session === app && !isPaused(); i++) app?.tick(ticks.dt);
      tickTime.ms = performance.now() - start;
      tickTime.ticks++;
      frameTimes.end(gap, tickTime.ms);
    }
    syncPaused();
    if (session) frame = requestAnimationFrame(tick);
  });
}

function end(): boolean {
  const app = session;
  if (!app) return false;
  session = null;
  setLocalMatch(undefined);
  cancelAnimationFrame(frame);
  try {
    cancelTransitions();
    resetGameCursor();
    dropQuestions();
    for (const stopListening of listeners) stopListening();
    listeners = [];
    clearHeldKeys();
    clearPressTimes();
    app.dispose();
    audio.rest();
    for (const extension of extensions()) extension.stopped?.();
  } finally {
    assets?.release();
    assets = undefined;
    attachSession(null);
    store.setRunning(false);
  }
  return true;
}

/** No `choice` is the Stop button: it follows the setting and can offer to remember. */
export function stop(choice?: "ask" | "keep" | "discard", then?: () => void) {
  runIssue.set(null);
  if (end()) {
    leaveGame();
    store.log(
      "Sprocket", // Sprocket System Message
      "Stopped.",
      "info",
    );
    devLog("stop", "Stopped");
    afterPlay(choice, then);
  } else {
    // A hot update can drop the session while the studio still shows it running.
    if (store.state.running) {
      devLog("stop", "No session to stop; clearing the running state");
      store.setRunning(false);
      leaveGame();
    }
    then?.();
  }
}

/** Stops the game, then runs `then` once what happens to its changes is settled. */
export const stopThen = (then: () => void) => stop(undefined, then);

export const currentSession = () => session;

/** How long the last frame's scripts and physics took, for the FPS meter. */
export const tickTime = { ms: 0, ticks: 0 };

// Opens the script where the app stopped and shows the Debugger.
function showPause() {
  const at = getPaused();
  if (!at) return;
  showPanel("debugger", "studio");
  openScript(at.scriptId);
  if (at.blockId) requestAnimationFrame(() => revealPaused(at.scriptId, at.blockId));
}

export function runningRuntime(scriptId: string): Runtime | undefined {
  return session?.readerOf(scriptId);
}

// A question's dialog isn't in the session, so its parts are handled here.
const inQuestion = (nodeId: string | undefined) => nodeId !== undefined && isAskedId(nodeId);

export function emitSignal(
  node: string,
  signal: string,
  args: Value[] = [],
  group = "",
  nodeId?: string,
) {
  if (!inQuestion(nodeId)) session?.emit(node, signal, args, group, nodeId);
}

export function pressButton(node: string, group = "", nodeId?: string) {
  if (nodeId !== undefined && isAskedId(nodeId)) pressQuestion(nodeId);
  else session?.press(node, group, nodeId);
}

export function focusControl(node: string, group: string, on: boolean, nodeId?: string) {
  if (!inQuestion(nodeId)) session?.focus(node, group, on, nodeId);
}

export function pressEnter(node: string, group = "", nodeId?: string) {
  if (!inQuestion(nodeId)) session?.enter(node, group, nodeId);
}

export function inputValue(
  node: string,
  prop: string,
  value: PropValue,
  signal = "changed",
  group = "",
  nodeId?: string,
) {
  if (nodeId !== undefined && isAskedId(nodeId)) changeQuestion(nodeId, prop, value);
  else session?.input(node, prop, value, signal, group, nodeId);
}

export function toggleItem(
  node: string,
  index: number,
  checked: boolean,
  group = "",
  nodeId?: string,
) {
  if (!inQuestion(nodeId)) session?.toggleItem(node, index, checked, group, nodeId);
}

export function leaveBox(node: string, group = "", nodeId?: string) {
  if (!inQuestion(nodeId)) session?.blur(node, group, nodeId);
}

export function setLiveProp(nodeId: string, prop: string, value: PropValue) {
  if (isAskedId(nodeId)) changeQuestion(nodeId, prop, value);
  else session?.setProp(nodeId, prop, value);
}

export function setLivePickable(nodeId: string, on: boolean) {
  if (!isAskedId(nodeId)) session?.setPickable(nodeId, on);
}

export function holdNode(liveId: string, held: boolean) {
  session?.hold(liveId, held);
}
