import type { RemixiconComponentType } from "@remixicon/react";
import { BUILT_IN_COMMANDS } from "../../extensions/builtInCommands.ts";
import { DEBUG_COMMANDS } from "../../extensions/devtools/commands.ts";
import { uploadSaved } from "../../cloud/publish.ts";
import { CANVAS_COMMANDS } from "../canvas/canvasCommands.ts";
import { GIT_COMMANDS } from "../sidebar/sourceControl/gitCommands.ts";
import { ANIMATION_COMMANDS } from "../panels/animation/animationCommands.ts";
import { SPRITE_COMMANDS } from "../panels/sprite/spriteCommands.ts";
import { NODE_COMMANDS } from "../scene/nodeCommands.ts";
import { FILE_COMMANDS } from "../projects/fileCommands.ts";
import { STUDIO_COMMANDS } from "./studioCommands.ts";
import { rememberCommand } from "./commandSearch.ts";
import {
  RiArrowLeftLine,
  RiArrowRightLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiErrorWarningLine,
  RiMapPinTimeLine,
  RiAlertLine,
  RiBrushLine,
  RiAspectRatioLine,
  RiFontSize2,
  RiZoomInLine,
  RiZoomOutLine,
  RiClapperboardLine,
  RiPaletteLine,
  RiComputerLine,
  RiDashboardLine,
  RiDeleteBin6Line,
  RiEditLine,
  RiFileAddLine,
  RiFolderOpenLine,
  RiSave3Line,
  RiFullscreenLine,
  RiGitBranchLine,
  RiAlignLeft,
  RiFindReplaceLine,
  RiLightbulbLine,
  RiSearchLine,
  RiLayoutColumnLine,
  RiLayoutBottomLine,
  RiLayoutLeftLine,
  RiBroadcastLine,
  RiLayoutRightLine,
  RiLayoutMasonryLine,
  RiNodeTree,
  RiPlayFill,
  RiPuzzle2Line,
  RiPuzzleLine,
  RiCodeLine,
  RiArrowLeftRightLine,
  RiRestartLine,
  RiResetLeftLine,
  RiHome4Line,
  RiEqualizer2Line,
  RiSettingsLine,
  RiSettings3Line,
  RiStopFill,
  RiTerminalBoxLine,
  RiFileSearchLine,
  RiCommandLine,
  RiDatabase2Line,
  RiFolder3Line,
  RiSoundModuleLine,
  RiSave3Fill,
  RiDownload2Line,
  RiExportLine,
  RiFileCodeLine,
  RiUpload2Line,
  RiUploadLine,
  RiKeyboardLine,
  RiAddLine,
  RiCloseLine,
  RiHistoryLine,
  RiCornerDownRightLine,
  RiArrowGoBackLine,
  RiArrowGoForwardLine,
  RiScissorsCutLine,
  RiFilmLine,
  RiFileCopyLine,
  RiFileCopy2Line,
  RiClipboardLine,
  RiDeleteBinLine,
  RiExternalLinkLine,
  RiFocus3Line,
  RiForbidLine,
  RiShapesLine,
  RiRefreshLine,
  RiContrast2Line,
} from "@remixicon/react";
import { commandAllowed, resolveKeybinding, type KeybindingPlatform } from "@sprocket/lang";
import { currentWorkspace } from "./workspaces.ts";
import { setMenuShortcuts } from "@sprocket/ui/blockly";
import { canEdit, runEdit } from "../../blocks/shortcuts.ts";
import {
  activeWorkspace,
  canEditVariable,
  editVariable,
  openAdd,
  openInsert,
} from "../../blocks/workspace.ts";
import { createVariable } from "../canvas/createVariable.ts";
import { disableTargets, toggleDisabled } from "../../blocks/disable.ts";
import { selectedBlocks } from "../../blocks/selection.ts";
import { showStatusNote } from "./statusNote.ts";
import { shownSceneId, store } from "../../project/store.ts";
import { notify } from "./notifications.ts";
import { allScripts, findFile } from "../../project/model.ts";
import { getTheme, setTheme } from "../../theme.ts";
import { openBlockStylePicker, openColorThemePicker } from "../../settings/themePicker.tsx";
import {
  activeScriptTab,
  settingsActive,
  selectionInScript,
  viewSelectionIn,
  applyPreset,
  openEmpty,
  canCycleTabs,
  closeActiveTab,
  closeFocusedPanel,
  cycleTab,
  openSettings,
  openScript,
  openTransition,
  openSlicer,
  openSpriteEditor,
  openWelcome,
  presentScene,
  resetLayout,
  showPanel,
  sideViewShown,
  transitionsActive,
} from "./dock/dock.ts";
import { filesShown, toggleFiles } from "../sidebar/filesSection.ts";
import { hasProblems, showProblems, stepProblem } from "./problems.ts";
import { applyAll as applyTransitions } from "../panels/transition/transitionDraft.ts";
import { closedKind, closedTabs, reopenClosedTab, reopenTab } from "./recentlyClosed.ts";
import {
  canGoBack,
  canGoForward,
  goBack,
  goForward,
  goToPlace,
  placeLabel,
  recentPlaces,
} from "./places.ts";
import { showQuickPick } from "./quickPick.ts";
// import { handIn } from "../projects/actions.ts";
import { openFile, save, saveFileNow, saveNow } from "../projects/actions.ts";
import { exportAsHtml, exportRequest } from "../projects/exportAction.ts";
import { createNodeRequest } from "../scene/createNodeDialog.ts";
import { frameNode } from "../scene/frame.ts";
import { inCodeEditor, SUGGEST_HOTKEYS, suggestHere } from "../scene/suggest.ts";
import { refresh, run, runCurrentScene, stop } from "../scene/runner.ts";
import { runsLive, previewTitle, projectSceneWord } from "../../project/appProject.ts";
import { toggleSidebar, toggleSideView } from "../sidebar/sidebar.ts";
import { bottomBar, rightBar } from "./bar.ts";
import { extensionCommands } from "../../extensions/contributions.ts";
import { browserHasFind, getSettingsFind, openFind, textFind } from "../canvas/find.ts";
import { textFormat } from "../scene/textFormat.ts";
import { getKeybindings, hotkeysFor } from "../../settings/keybindings.ts";
import { keysLabel } from "../../shortcuts.ts";
import { clearProjectValues, getProjectValues, getSetting, setSetting } from "../../settings.ts";
import { activeZoom } from "./zoomTargets.ts";
import type { Keybindings } from "../../settings/schema.ts";
import { settingsScope, showSettingsCategory } from "../../settings/category.ts";
import {
  exportSettingsRequest,
  importSettingsRequest,
} from "../../settings/settingsTransferDialogs.ts";
import { emit } from "../../listeners.ts";
import { createRequest as createValueRequest } from "../../extensions/requests.ts";
import { toJson } from "../../project/json.ts";
import { copyText } from "../../ui/copy.ts";
import {
  closeWindow,
  desktopKeys,
  desktopOs,
  isDesktop,
  toggleWindowFullscreen,
} from "../../desktop/platform.ts";
import { openInDesktopApp } from "../../desktop/deepLink.ts";
import { canRunTextCommand, runTextCommand } from "../../desktop/textFocus.ts";
import { allViews, BLOCKS, nextView, TYPESCRIPT } from "../panels/scriptView.ts";

export function openRecentlyClosed() {
  const items = closedTabs().map((entry) => ({
    id: entry.id,
    label: entry.title,
    detail: closedKind(entry),
    run: () => void reopenTab(entry),
  }));
  showQuickPick({
    title: "Recently Closed Tabs",
    placeholder: items.length ? "Select a tab to reopen" : "No recently closed tabs",
    items,
  });
}

export function openRecentPlaces() {
  const items = recentPlaces().map(({ place, at, current }) => ({
    id: String(at),
    ...placeLabel(place),
    checked: current,
    run: () => goToPlace(at),
  }));
  showQuickPick({
    title: "Recent Places",
    placeholder: items.length ? "Select a place to go back to" : "No recent places",
    items,
  });
}

export type CommandGroup =
  | "Run"
  | "View"
  | "Go"
  | "Layout"
  | "Theme"
  | "Blocks"
  | "File"
  | "Edit"
  | "Project"
  | "Scene"
  | "Extensions"
  | "Script"
  | "Node"
  | "Source Control"
  | "GitHub"
  | "Console"
  | "Tab"
  | "Account"
  | "Help"
  | "Developer";

/** A key, or one per platform like an extension's `keybinding`. */
export type CommandHotkey =
  | string
  | ({ default: string } & Partial<Record<KeybindingPlatform, string>>);

/**
 * Everything a person can do. Menus show a command with `CommandMenuItem`, and the menu bar with
 * `byId`, so the palette and Keyboard Shortcuts have it too.
 */
export interface Command {
  id: string;
  title: string;
  /** Its words in a menu, when the palette needs more (an extension's name). */
  menuTitle?: string;
  group: CommandGroup;
  /** Other words that find it in the palette. */
  keywords?: string;
  icon?: RemixiconComponentType;
  /** Red in menus. */
  destructive?: boolean;
  hotkeys?: CommandHotkey[];
  /** Shown in menus only: Blockly handles this key itself. */
  keys?: string;
  when?: () => boolean;
  /** While `when` doesn't hold: why. Menus and the palette then show it disabled instead of hiding it. */
  disabledWhy?: () => string | undefined;
  /** Its hotkeys do nothing while the running app has focus. */
  notInApp?: boolean;
  /** When it doesn't apply, its hotkeys go to the browser instead. */
  browserFallback?: boolean;
  /** Its shortcut works over an open dialog too. */
  inDialogs?: boolean;
  /** The palette shows that it's working until a promise from this settles. */
  run: () => unknown;
}

const ownerReason = () =>
  store.state.owner ? `${store.state.owner.title} sets the layout.` : undefined;

/** Why a command that doesn't apply now is disabled, if it says. */
export const whyNot = (c: Command) => (c.when && !c.when() ? c.disabledWhy?.() : undefined);

export const shortcut = (keys: string) => keysLabel(keys);

const findCommand = () => COMMANDS.find((c) => c.id === "editor.find")!;

/** Its own keys on this platform, before anyone rebinds them. */
export const defaultHotkeys = (command: Command): string[] =>
  (command.hotkeys ?? []).map((k) => resolveKeybinding(k));

// Components pass the bindings from useKeybindings so the compiler knows to recompute.
export const hotkeysOf = (command: Command, bindings: Keybindings = getKeybindings()) =>
  hotkeysFor(command.id, defaultHotkeys(command), bindings);

export const commandShortcut = (command: Command, bindings: Keybindings = getKeybindings()) => {
  const first = hotkeysOf(command, bindings)[0] ?? command.keys;
  return first && shortcut(first);
};

/** A built-in command's first key, as it's bound now. */
export const keysOf = (id: string, bindings: Keybindings = getKeybindings()) => {
  const command = COMMANDS.find((c) => c.id === id);
  return command ? commandShortcut(command, bindings) : undefined;
};

// Block and canvas menu items, by Blockly registry id, show the key of the command they match.
const MENU_COMMANDS: Record<string, string> = {
  blockDuplicate: "edit.duplicate",
  blockCopyToStorage: "edit.copy",
  blockDelete: "edit.delete",
  sprocket_breakpoint: "debug.toggleBreakpoint",
  sprocket_disable: "blocks.toggleDisabled",
  sprocket_run_block: "blocks.run",
  sprocket_edit_variable: "blocks.editVariable",
  sprocket_references: "go.references",
  sprocket_rename_symbol: "edit.renameSymbol",
  blockPasteFromStorage: "edit.paste",
  undoWorkspace: "edit.undo",
  redoWorkspace: "edit.redo",
};

setMenuShortcuts((id) => {
  const command = MENU_COMMANDS[id];
  return command ? keysOf(command) : undefined;
});

const blocksSelected = () => {
  const workspace = activeWorkspace();
  return workspace ? selectedBlocks(workspace) : [];
};

let paletteSeq = 0;
/** Asks the studio to open the palette in a mode: "" for files, ">" for commands. */
export const paletteRequest = createValueRequest<{ query: string; seq: number } | null>(null);
const openPaletteAt = (query: string) => paletteRequest.set({ query, seq: ++paletteSeq });

const INTERFACE_SIZES = ["90", "100", "110", "125", "150"] as const;

function stepInterfaceSize(dir: 1 | -1) {
  const at = INTERFACE_SIZES.indexOf(getSetting("appearance.uiScale"));
  const next = INTERFACE_SIZES[Math.min(INTERFACE_SIZES.length - 1, Math.max(0, at + dir))];
  if (next) setSetting("appearance.uiScale", next);
}

/** Uploads after a save that wasn't canceled. */
async function thenUpload(saving: () => Promise<void>) {
  const before = store.state.savedAt;
  await saving();
  if (store.state.savedAt !== before) uploadSaved();
}

export const COMMANDS: Command[] = [
  {
    id: "palette.files",
    title: "Go to Anything…",
    keywords: "file scene script node asset",
    group: "Go",
    icon: RiFileSearchLine,
    hotkeys: ["Mod+P"],
    run: () => openPaletteAt(""),
  },
  {
    id: "palette.commands",
    title: "Command Palette",
    group: "View",
    icon: RiCommandLine,
    hotkeys: ["Mod+Shift+P", "Mod+K"],
    run: () => openPaletteAt(">"),
  },
  // Off a canvas these do nothing; the page itself never zooms (Interface Size zooms the desktop app).
  {
    id: "view.zoomIn",
    title: "Zoom In",
    group: "View",
    icon: RiZoomInLine,
    hotkeys: ["Mod+="],
    when: () => !!activeZoom(),
    run: () => activeZoom()?.zoom(1),
  },
  {
    id: "view.zoomOut",
    title: "Zoom Out",
    group: "View",
    icon: RiZoomOutLine,
    hotkeys: ["Mod+-"],
    when: () => !!activeZoom(),
    run: () => activeZoom()?.zoom(-1),
  },
  {
    id: "view.resetZoom",
    title: "Reset Zoom",
    group: "View",
    icon: RiAspectRatioLine,
    hotkeys: ["Mod+0"],
    when: () => !!activeZoom(),
    run: () => activeZoom()?.reset(),
  },
  // Browsers keep these keys for their own zoom.
  ...(isDesktop()
    ? ([
        {
          id: "view.interfaceBigger",
          title: "Increase Interface Size",
          group: "View",
          icon: RiFontSize2,
          hotkeys: ["Mod+Shift+="],
          inDialogs: true,
          when: () => getSetting("appearance.uiScale") !== INTERFACE_SIZES.at(-1),
          run: () => stepInterfaceSize(1),
        },
        {
          id: "view.interfaceSmaller",
          title: "Decrease Interface Size",
          group: "View",
          icon: RiFontSize2,
          hotkeys: ["Mod+Shift+-"],
          inDialogs: true,
          when: () => getSetting("appearance.uiScale") !== INTERFACE_SIZES[0],
          run: () => stepInterfaceSize(-1),
        },
        {
          id: "view.interfaceReset",
          title: "Reset Interface Size",
          group: "View",
          icon: RiFontSize2,
          hotkeys: ["Mod+Shift+0"],
          inDialogs: true,
          when: () => getSetting("appearance.uiScale") !== "100",
          run: () => setSetting("appearance.uiScale", "100"),
        },
      ] satisfies Command[])
    : []),
  {
    id: "run",
    // An app runs on its own, so Run starts it over instead.
    get title() {
      return runsLive(store.state.project) ? "Reload" : "Run";
    },
    group: "Run",
    get icon() {
      return runsLive(store.state.project) ? RiRefreshLine : RiPlayFill;
    },
    hotkeys: ["F5", "Mod+Enter"],
    when: () => runsLive(store.state.project) || !store.state.running,
    run: () => (runsLive(store.state.project) ? refresh() : run()),
  },
  {
    id: "run.scene",
    get title() {
      return `Run Current ${projectSceneWord(store.state.project, { capital: true })}`;
    },
    group: "Run",
    icon: RiClapperboardLine,
    hotkeys: ["F6"],
    when: () => !!store.currentScene(),
    run: runCurrentScene,
  },
  {
    id: "stop",
    title: "Stop",
    group: "Run",
    icon: RiStopFill,
    hotkeys: ["Shift+F5", "Mod+Enter"],
    when: () => store.state.running,
    // From the palette it always asks; the Stop button and its keys follow the setting.
    run: () => stop(inPalette ? "ask" : undefined),
  },
  {
    id: "stop.keep",
    title: "Stop and Save Changes",
    group: "Run",
    icon: RiStopFill,
    when: () => store.state.running && !runsLive(store.state.project),
    run: () => stop("keep"),
  },
  {
    id: "stop.discard",
    title: "Stop Without Saving",
    group: "Run",
    icon: RiStopFill,
    when: () => store.state.running && !runsLive(store.state.project),
    run: () => stop("discard"),
  },
  // Before the commands that share F8 and F11, which they take while the project is paused.
  ...DEBUG_COMMANDS,
  {
    id: "problem.next",
    title: "Next Problem",
    group: "Go",
    icon: RiErrorWarningLine,
    hotkeys: ["F8"],
    when: hasProblems,
    run: () => stepProblem(1),
  },
  {
    id: "problem.previous",
    title: "Previous Problem",
    group: "Go",
    icon: RiErrorWarningLine,
    hotkeys: ["Shift+F8"],
    when: hasProblems,
    run: () => stepProblem(-1),
  },
  {
    id: "view.fullscreen",
    title: "Toggle Full Screen",
    group: "View",
    icon: RiFullscreenLine,
    hotkeys: ["F11"],
    when: () => isDesktop() && desktopOs() !== "mac",
    run: () => void toggleWindowFullscreen(),
  },
  {
    id: "fullscreen",
    title: "Fullscreen",
    group: "Run",
    icon: RiFullscreenLine,
    run: () => store.setRunnerOpen(true),
  },
  {
    id: "panel.explorer",
    title: "Explorer",
    group: "View",
    icon: RiNodeTree,
    hotkeys: ["Mod+Shift+E"],
    when: () => sideViewShown("explorer"),
    run: () => toggleSideView("explorer"),
  },
  {
    id: "explorer.files",
    get title() {
      return filesShown() ? "Hide Project Files" : "Show Project Files";
    },
    group: "View",
    icon: RiFolder3Line,
    when: () => sideViewShown("explorer"),
    run: toggleFiles,
  },
  {
    id: "sidebar.toggle",
    title: "Toggle Primary Side Bar",
    group: "View",
    icon: RiLayoutLeftLine,
    hotkeys: ["Mod+B"],
    run: toggleSidebar,
  },
  {
    id: "panel.toggle",
    title: "Toggle Panel",
    group: "View",
    icon: RiLayoutBottomLine,
    hotkeys: ["Mod+J"],
    run: bottomBar.toggle,
  },
  {
    id: "secondarySidebar.toggle",
    title: "Toggle Secondary Side Bar",
    group: "View",
    icon: RiLayoutRightLine,
    hotkeys: ["Mod+Alt+B"],
    run: rightBar.toggle,
  },
  {
    id: "editor.find",
    title: "Find",
    group: "Edit",
    icon: RiSearchLine,
    hotkeys: ["Mod+F"],
    when: () => {
      if (settingsActive()) {
        const find = getSettingsFind();
        if (!find) return false;
        // Once its search is focused, Mod+F goes on to the browser's Find.
        const handsOff =
          browserHasFind() && hotkeysOf(findCommand()).includes("Mod+F") && find.focused();
        return !handsOff;
      }
      const tab = activeScriptTab();
      return !!tab && (tab.view === BLOCKS || !!textFind(tab.scriptId));
    },
    browserFallback: true,
    run: () => {
      if (settingsActive()) return getSettingsFind()?.focus();
      const tab = activeScriptTab();
      if (!tab) return;
      if (tab.view === BLOCKS) openFind();
      else textFind(tab.scriptId)?.();
    },
  },
  {
    id: "editor.replace",
    title: "Replace",
    group: "Edit",
    icon: RiFindReplaceLine,
    hotkeys: ["Mod+Alt+F"],
    when: () => {
      const tab = activeScriptTab();
      return !!tab && tab.view !== BLOCKS && !!textFind(tab.scriptId);
    },
    run: () => openFind(true),
  },
  {
    id: "editor.format",
    title: "Format Document",
    group: "Edit",
    icon: RiAlignLeft,
    hotkeys: ["Alt+Shift+F"],
    when: () => {
      const tab = activeScriptTab();
      return !!tab && tab.view !== BLOCKS && !!textFormat(tab.scriptId);
    },
    run: () => {
      const tab = activeScriptTab();
      if (tab) textFormat(tab.scriptId)?.();
    },
  },
  {
    id: "editor.suggest",
    title: "Trigger Suggest",
    group: "Edit",
    icon: RiLightbulbLine,
    hotkeys: SUGGEST_HOTKEYS,
    when: () => !!suggestHere(),
    run: () => suggestHere()?.(),
  },
  {
    id: "panel.search",
    title: "Search",
    group: "View",
    icon: RiSearchLine,
    hotkeys: ["Mod+Shift+F"],
    when: () => sideViewShown("search"),
    run: () => toggleSideView("search"),
  },
  {
    id: "panel.scm",
    title: "Source Control",
    group: "View",
    icon: RiGitBranchLine,
    hotkeys: ["Mod+Shift+G"],
    when: () => sideViewShown("scm"),
    run: () => toggleSideView("scm"),
  },
  {
    id: "panel.extensions",
    title: "Extensions",
    group: "View",
    icon: RiPuzzle2Line,
    hotkeys: ["Mod+Shift+X"],
    when: () => sideViewShown("extensions"),
    run: () => toggleSideView("extensions"),
  },
  {
    id: "panel.scene",
    get title() {
      return projectSceneWord(store.state.project, { capital: true });
    },
    group: "View",
    icon: RiShapesLine,
    run: () => showPanel("scene"),
  },
  {
    id: "panel.preview",
    get title() {
      return previewTitle(store.state.project);
    },
    group: "View",
    icon: RiComputerLine,
    run: () => showPanel("preview"),
  },
  {
    id: "panel.inspector",
    title: "Inspector",
    group: "View",
    icon: RiEqualizer2Line,
    run: () => showPanel("inspector"),
  },
  {
    id: "panel.signals",
    title: "Signals",
    group: "View",
    icon: RiBroadcastLine,
    run: () => showPanel("signals"),
  },
  {
    id: "panel.transitions",
    title: "Transitions",
    group: "View",
    icon: RiContrast2Line,
    run: openTransition,
  },
  {
    id: "panel.slicer",
    title: "Slicer",
    group: "View",
    icon: RiScissorsCutLine,
    run: () => openSlicer(),
  },
  {
    id: "panel.spriteEditor",
    title: "Sprite Editor",
    group: "View",
    icon: RiBrushLine,
    run: () => openSpriteEditor(),
  },
  {
    id: "panel.output",
    title: "Console",
    group: "View",
    icon: RiTerminalBoxLine,
    run: () => showPanel("output"),
  },
  {
    id: "panel.problems",
    title: "Problems",
    group: "View",
    icon: RiAlertLine,
    run: () => showProblems(),
  },
  {
    id: "panel.savedData",
    title: "Saved Data",
    group: "View",
    icon: RiDatabase2Line,
    run: () => {
      showPanel("debugger");
    },
  },
  {
    id: "panel.animation",
    title: "Animation",
    group: "View",
    icon: RiFilmLine,
    run: () => showPanel("animation"),
  },
  {
    id: "panel.mixer",
    title: "Mixer",
    group: "View",
    icon: RiSoundModuleLine,
    run: () => showPanel("mixer"),
  },
  {
    id: "panel.assets",
    title: "Assets",
    group: "View",
    icon: RiFolder3Line,
    run: () => showPanel("assets"),
  },
  {
    id: "script.view.next",
    title: "Switch Script View",
    group: "View",
    icon: RiArrowLeftRightLine,
    hotkeys: ["Mod+Shift+V"],
    when: () => (activeScriptTab()?.switchViews.length ?? 0) > 1,
    run: () => {
      const tab = activeScriptTab();
      if (tab) tab.show(nextView(tab.view, tab.switchViews));
    },
  },
  ...(["blocks", "code"] as const).map((kind) => ({
    id: `script.convert.${kind}`,
    title: `Open Script as ${kind === "code" ? "Code" : "Blocks"}`,
    group: "View" as const,
    icon: kind === "code" ? RiCodeLine : RiPuzzleLine,
    when: () => {
      const tab = activeScriptTab();
      const file = tab && findFile(store.state.project, tab.scriptId);
      return !!file && !!file.code !== (kind === "code");
    },
    run: () => {
      const tab = activeScriptTab();
      if (!tab) return;
      const problem = kind === "blocks" ? store.blocksProblem(tab.scriptId) : undefined;
      if (problem)
        return notify({ title: "Can't open as Blocks", detail: problem, kind: "warning" });
      store.convertScript(tab.scriptId, kind);
      tab.show(kind === "code" ? TYPESCRIPT : BLOCKS);
    },
  })),
  ...allViews(true).map(({ id, name }) => ({
    id: `script.view.${id}`,
    title: `Show ${name}`,
    group: "View" as const,
    icon: id === BLOCKS ? RiPuzzleLine : RiCodeLine,
    when: () => {
      const tab = activeScriptTab();
      return !!tab && tab.view !== id && tab.views.some((v) => v.id === id);
    },
    run: () => activeScriptTab()?.show(id),
  })),
  ...allViews(true).map(({ id, name }) => ({
    id: `script.viewSelection.${id}`,
    title: `View Selection in ${name}`,
    group: "View" as const,
    icon: id === BLOCKS ? RiPuzzleLine : RiCodeLine,
    when: () => {
      const tab = activeScriptTab();
      return (
        !!tab && tab.view !== id && tab.views.some((v) => v.id === id) && !!selectionInScript(tab)
      );
    },
    run: () => viewSelectionIn(id),
  })),
  {
    id: "layout.focused",
    title: "Focused Layout",
    group: "Layout",
    icon: RiLayoutColumnLine,
    when: () => store.state.owner === null,
    disabledWhy: ownerReason,
    run: () => applyPreset("focused"),
  },
  {
    id: "layout.full",
    title: "Full Layout",
    group: "Layout",
    icon: RiDashboardLine,
    when: () => store.state.owner === null,
    disabledWhy: ownerReason,
    run: () => applyPreset("full"),
  },
  {
    id: "settings.open",
    title: "Settings",
    group: "View",
    icon: RiSettings3Line,
    hotkeys: ["Mod+,"],
    run: openSettings,
  },
  {
    id: "settings.project",
    title: "Settings for This Project",
    group: "View",
    icon: RiSettings3Line,
    keywords: "workspace override",
    when: () => !store.state.owner,
    disabledWhy: ownerReason,
    run: () => {
      openSettings();
      settingsScope.set("project");
    },
  },
  {
    id: "settings.clearProject",
    title: "Clear Settings for This Project",
    group: "View",
    icon: RiResetLeftLine,
    keywords: "workspace override reset",
    when: () => Object.keys(getProjectValues()).length > 0,
    disabledWhy: () => "This project has no settings of its own.",
    run: clearProjectValues,
  },
  {
    id: "settings.keybindings",
    title: "Keyboard Shortcuts",
    group: "View",
    icon: RiKeyboardLine,
    run: () => {
      openSettings();
      showSettingsCategory("Keyboard Shortcuts");
    },
  },
  {
    id: "settings.export",
    title: "Export Settings…",
    group: "View",
    icon: RiDownload2Line,
    run: () => exportSettingsRequest.set(true),
  },
  {
    id: "settings.import",
    title: "Import Settings…",
    group: "View",
    icon: RiUpload2Line,
    run: () => importSettingsRequest.set(true),
  },
  {
    id: "welcome.open",
    title: "Welcome",
    group: "View",
    icon: RiHome4Line,
    when: () => store.state.owner === null,
    run: openWelcome,
  },
  {
    id: "empty.new",
    title: "New Tab",
    group: "View",
    icon: RiAddLine,
    hotkeys: desktopKeys(["Mod+T"], ["Alt+T"]),
    run: () => openEmpty(),
  },
  {
    id: "tab.close",
    title: "Close Tab",
    group: "View",
    icon: RiCloseLine,
    hotkeys: desktopKeys(["Mod+W"], ["Alt+W"]),
    run: () => {
      const closed = closeActiveTab();
      if (closed === "stays")
        return showStatusNote(
          `Panels stay open. ${keysOf("tab.closePanel") ?? "Close Panel Tab"} closes one`,
        );
      if (closed || !isDesktop()) return;
      if (getSetting("browser.preventShortcuts")) showStatusNote("Close Window prevented");
      else void closeWindow();
    },
  },
  {
    id: "tab.closePanel",
    title: "Close Panel Tab",
    group: "View",
    icon: RiCloseLine,
    keywords: "protected hide",
    hotkeys: ["Alt+Shift+T"],
    run: () => closeFocusedPanel(),
  },
  {
    id: "tab.reopen",
    title: "Reopen Closed Tab",
    group: "View",
    icon: RiHistoryLine,
    hotkeys: desktopKeys(["Mod+Shift+T"], ["Alt+Shift+R"]),
    when: () => closedTabs().length > 0,
    run: () => {
      if (!reopenClosedTab()) showStatusNote("No recently closed tabs");
    },
  },
  {
    id: "nav.back",
    title: "Back",
    group: "Go",
    icon: RiArrowLeftLine,
    // VS Code's keys; the browser's own Back keys stay prevented in navKeys.
    hotkeys: [{ default: "Alt+ArrowLeft", mac: "Control+-" }],
    when: () => canGoBack(),
    run: () => void goBack(),
  },
  {
    id: "nav.forward",
    title: "Forward",
    group: "Go",
    icon: RiArrowRightLine,
    hotkeys: [{ default: "Alt+ArrowRight", mac: "Control+Shift+-" }],
    when: () => canGoForward(),
    run: () => void goForward(),
  },
  {
    id: "nav.recent",
    title: "Recent Places…",
    group: "Go",
    icon: RiMapPinTimeLine,
    run: openRecentPlaces,
  },
  {
    id: "tab.next",
    title: "Next Tab",
    group: "Go",
    icon: RiArrowRightSLine,
    hotkeys: [{ default: "Control+PageDown", mac: "Mod+Alt+ArrowRight" }],
    when: canCycleTabs,
    run: () => cycleTab(1),
  },
  {
    id: "tab.previous",
    title: "Previous Tab",
    group: "Go",
    icon: RiArrowLeftSLine,
    hotkeys: [{ default: "Control+PageUp", mac: "Mod+Alt+ArrowLeft" }],
    when: canCycleTabs,
    run: () => cycleTab(-1),
  },
  {
    id: "tab.recent",
    title: "Recently Closed Tabs…",
    group: "View",
    icon: RiHistoryLine,
    run: openRecentlyClosed,
  },
  {
    id: "layout.reset",
    title: "Reset Layout",
    group: "Layout",
    icon: RiLayoutMasonryLine,
    run: resetLayout,
  },
  ...(["light", "dark", "system"] as const).map((value) => ({
    id: `theme.${value}`,
    title:
      value === "system"
        ? "Theme: Auto (match my computer)"
        : `Theme: ${value === "light" ? "Light" : "Dark"}`,
    group: "Theme" as const,
    when: () => getTheme() !== value,
    run: () => setTheme(value),
  })),
  {
    id: "theme.pick",
    title: "Color Theme…",
    group: "Theme",
    icon: RiPaletteLine,
    run: () => openColorThemePicker(),
  },
  {
    id: "theme.pickBlocks",
    title: "Block Colors…",
    group: "Theme",
    icon: RiPaletteLine,
    run: openBlockStylePicker,
  },
  {
    id: "blocks.add",
    title: "Add Block…",
    group: "Blocks",
    icon: RiAddLine,
    hotkeys: ["Shift+A"],
    when: () => activeWorkspace() !== null,
    run: () => {
      const workspace = activeWorkspace();
      if (workspace) openAdd(workspace);
    },
  },
  {
    id: "blocks.insert",
    title: "Insert Block…",
    group: "Blocks",
    icon: RiCornerDownRightLine,
    hotkeys: ["/", "Control+Space"],
    // A canvas still counts as active beside a focused code view, where ⌃Space is Trigger Suggest.
    when: () => activeWorkspace() !== null && !inCodeEditor(),
    run: () => {
      const workspace = activeWorkspace();
      if (workspace && !openInsert(workspace))
        showStatusNote("Insert Block: select a block or an empty slot first");
    },
  },
  {
    id: "blocks.createVariable",
    title: "Create Variable",
    group: "Blocks",
    keywords: "new make let",
    icon: RiEqualizer2Line,
    when: () => !!activeScriptTab(),
    run: () => {
      const tab = activeScriptTab();
      if (tab) createVariable(tab.scriptId);
    },
  },
  {
    id: "blocks.editVariable",
    title: "Edit Variable…",
    group: "Blocks",
    keywords: "rename type value",
    icon: RiEqualizer2Line,
    when: () => {
      const picked = blocksSelected();
      return !inCodeEditor() && picked.length === 1 && canEditVariable(picked[0]);
    },
    run: () => {
      const [block] = blocksSelected();
      if (block) editVariable(block);
    },
  },
  {
    id: "blocks.toggleDisabled",
    title: "Toggle Block",
    group: "Blocks",
    keywords: "comment out skip turn off",
    icon: RiForbidLine,
    hotkeys: ["Mod+/"],
    // In a code view these keys comment lines out, which its own keymap does.
    when: () => !inCodeEditor() && disableTargets(blocksSelected()).length > 0,
    run: () => toggleDisabled(blocksSelected()),
  },
  {
    id: "blocks.auto",
    title: "Blocks Follow the Theme",
    group: "Blocks",
    when: () => getSetting("appearance.blockColors") !== "auto",
    run: () => store.setBlockTheme("auto"),
  },
  {
    id: "blocks.dark",
    title: "Dark Blocks",
    group: "Blocks",
    when: () => getSetting("appearance.blockColors") !== "dark",
    run: () => store.setBlockTheme("dark"),
  },
  {
    id: "blocks.colorful",
    title: "Colorful Blocks",
    group: "Blocks",
    when: () => getSetting("appearance.blockColors") !== "colorful",
    run: () => store.setBlockTheme("colorful"),
  },
  {
    id: "scene.frameSelected",
    title: "Frame Selected",
    group: "Scene",
    icon: RiFocus3Line,
    keys: "F",
    when: () => !!store.state.selectedId,
    run: () => frameNode(store.state.selectedId),
  },
  {
    id: "scene.addNode",
    title: "Add Node…",
    group: "Scene",
    icon: RiNodeTree,
    hotkeys: ["Mod+Alt+A"],
    run: () =>
      createNodeRequest.set({
        kind: "add",
        parentId: null,
        afterId: store.state.selectedId || undefined,
      }),
  },
  ...(
    [
      ["undo", "Undo", RiArrowGoBackLine, "Mod+Z"],
      ["redo", "Redo", RiArrowGoForwardLine, "Mod+Shift+Z"],
      ["cut", "Cut", RiScissorsCutLine, "Mod+X"],
      ["copy", "Copy", RiFileCopyLine, "Mod+C"],
      ["paste", "Paste", RiClipboardLine, "Mod+V"],
      ["duplicate", "Duplicate", RiFileCopy2Line, "Mod+D"],
      ["delete", "Delete", RiDeleteBinLine, "Delete"],
    ] as const
  ).map(([action, title, icon, keys]) => ({
    id: `edit.${action}`,
    title,
    group: "Edit" as const,
    icon,
    keys,
    when: () => canEdit(action) || canRunTextCommand(),
    run: () => {
      if (runTextCommand(action)) return;
      // The Mac app's menu runs these whatever has the focus.
      if (canRunTextCommand() && (action === "duplicate" || action === "delete")) return;
      if (!runEdit(action) && action !== "undo" && action !== "redo")
        showStatusNote(`${title}: select a block first`);
    },
  })),
  {
    id: "file.new",
    title: "New Project…",
    group: "File",
    icon: RiFileAddLine,
    hotkeys: desktopKeys(["Mod+N"], ["Mod+Alt+N"]),
    run: () => newProjectRequest.set(true),
  },
  {
    id: "window.close",
    title: "Close Window",
    group: "File",
    icon: RiCloseLine,
    hotkeys: ["Mod+Shift+W"],
    when: isDesktop,
    run: () => void closeWindow(),
  },
  {
    id: "file.open",
    title: "Open…",
    group: "File",
    icon: RiFolderOpenLine,
    hotkeys: ["Mod+O"],
    run: () => openProjectRequest.set(true),
  },
  {
    id: "file.openFile",
    title: "Open File…",
    icon: RiUploadLine,
    group: "File",
    run: () => void openFile(),
  },
  {
    id: "desktop.open",
    title: "Open in Desktop App",
    group: "File",
    icon: RiExternalLinkLine,
    when: () => !isDesktop(),
    run: openInDesktopApp,
  },
  {
    id: "file.save",
    title: "Save",
    group: "File",
    icon: RiSave3Line,
    hotkeys: ["Mod+S"],
    notInApp: true,
    run: () => {
      const tab = activeScriptTab();
      if (transitionsActive()) applyTransitions();
      void thenUpload(() => (tab ? saveFileNow(tab.scriptId) : saveNow()));
    },
  },
  {
    id: "developer.inspect",
    title: "Open Web Inspector",
    group: "Developer",
    when: isDesktop,
    run: () => void import("@tauri-apps/api/core").then(({ invoke }) => invoke("open_devtools")),
  },
  ...BUILT_IN_COMMANDS,
  {
    id: "file.saveProject",
    title: "Save Project",
    group: "File",
    icon: RiSave3Fill,
    hotkeys: ["Mod+Shift+S"],
    run: () => thenUpload(() => save()),
  },
  {
    id: "file.saveAs",
    title: "Save As…",
    group: "File",
    icon: RiSave3Fill,
    run: () => void save({ as: true }),
  },
  {
    id: "file.export",
    title: "Export…",
    group: "File",
    icon: RiExportLine,
    run: () => exportRequest.set(true),
  },
  {
    id: "file.exportHtml",
    title: "Export as HTML…",
    group: "File",
    icon: RiFileCodeLine,
    run: () => void exportAsHtml(),
  },
  {
    id: "file.copyJson",
    title: "Copy Project as JSON",
    group: "File",
    icon: RiClipboardLine,
    run: () => {
      // Its id finds the owner's cloud data.
      const { id: _, signIn: __, ...project } = store.state.project;
      void copyText(toJson(project, 2));
    },
  },
  // Hidden until teachers and assignments exist, with its line in `menuModel.ts`.
  // {
  //   id: "file.handIn",
  //   title: "Turn In…",
  //   group: "File",
  //   icon: RiInboxArchiveLine,
  //   run: () => void handIn(),
  // },
  {
    id: "file.rename",
    title: "Rename Project…",
    group: "File",
    icon: RiEditLine,
    when: () => store.state.owner === null,
    run: () => renameProjectRequest.set(true),
  },
  {
    id: "scene.settings",
    get title() {
      return `${projectSceneWord(store.state.project, { capital: true })} Settings`;
    },
    group: "Project",
    icon: RiSettingsLine,
    run: () => openSceneSettings(),
  },
  {
    id: "project.settings",
    title: "Project Settings",
    group: "Project",
    icon: RiSettingsLine,
    run: () => openProjectSettings(),
  },
  {
    id: "project.reset",
    title: "Start Over…",
    group: "Project",
    icon: RiRestartLine,
    run: () => startOverRequest.set(true),
  },
  {
    id: "timeline.clear",
    title: "Clear Timeline…",
    group: "Project",
    icon: RiDeleteBin6Line,
    when: () => store.state.timeline.length > 0,
    run: () => clearTimelineRequest.set(true),
  },
  ...FILE_COMMANDS,
  ...NODE_COMMANDS,
  ...ANIMATION_COMMANDS,
  ...SPRITE_COMMANDS,
  ...GIT_COMMANDS,
  ...CANVAS_COMMANDS,
  ...STUDIO_COMMANDS,
];

/** Every command the open workspace doesn't hide. */
export function allCommands(): Command[] {
  const { features } = currentWorkspace();
  return [...COMMANDS, ...extensionCommands()].filter((c) => commandAllowed(features, c.id));
}

let inPalette = false;

/** Runs a command picked in the palette, which some commands treat differently from their keys. */
export function runFromPalette(command: Command) {
  rememberCommand(command.id);
  inPalette = true;
  try {
    return command.run();
  } finally {
    inPalette = false;
  }
}

export function runCommand(id: string) {
  allCommands()
    .find((c) => c.id === id)
    ?.run();
}

function createRequest() {
  let open = false;
  const listeners = new Set<() => void>();
  return {
    get: () => open,
    set: (next: boolean) => {
      open = next;
      emit(listeners);
    },
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

export const startOverRequest = createRequest();

export const newProjectRequest = createRequest();

export const openProjectRequest = createRequest();

/** Where to save a project (ADR 0106): one from a list, or the open one. */

export const renameProjectRequest = createRequest();

export const clearTimelineRequest = createRequest();

export function openSceneSettings(sceneId = shownSceneId(store.state)) {
  store.editScene(sceneId, true);
  showPanel("inspector");
}

export function openProjectSettings() {
  store.inspectProject();
  showPanel("inspector");
}

export function startOver() {
  stop();
  store.startOver();
  // A starter's scripts can have new ids, which closes their tabs.
  const first = allScripts(store.state.project)[0];
  if (first) openScript(first.script.id);
  presentScene();
}
