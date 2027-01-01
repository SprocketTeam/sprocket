export type { BarArea, DockPanel, LayoutPreset } from "./state.ts";
export {
  createDockKey,
  forgetProjectLayout,
  layoutKey,
  sidePanelId,
  sideViewShown,
  useWorkspaceViews,
  workspaceViews,
} from "./views.ts";
export { currentDock, dockApis, editorPosition, isEditorPanel } from "./lookup.ts";
export {
  activeScriptTab,
  openScript,
  pinScript,
  scriptPanelId,
  selectionInScript,
  syncScriptTabs,
  viewSelectionIn,
  scriptViewOf,
  showBlock,
} from "./scripts.ts";
export type { ScriptParams } from "./scripts.ts";
export {
  canCloseTabs,
  canCycleTabs,
  closeActiveTab,
  closeFocusedPanel,
  closeTabs,
  splitActiveTab,
  closeWelcome,
  cycleTab,
  openContributedPanel,
  openDiff,
  openEmpty,
  openExtension,
  openSettings,
  openSlicer,
  openSpriteEditor,
  openTimelineDiff,
  openTransition,
  openWelcome,
  settingsActive,
  transitionsActive,
} from "./tabs.ts";
export {
  activePanel,
  applyPreset,
  attachDock,
  detachDock,
  keepDock,
  changeWorkspace,
  followWorkspaceEdit,
  layoutSnapshot,
  opensFresh,
  presentScene,
  resetLayout,
  storedLayout,
} from "./layout.ts";
export {
  leaveGame,
  mergeViews,
  revealContributedPanel,
  revealInspector,
  revealScene,
  showGame,
  showPanel,
  splitViews,
} from "./panels.ts";
export { choosePanel } from "./panelChoices.ts";
export { floatTab } from "./moves.ts";
export { canMoveTab, canMoveTabToGroup, moveTab, moveTabToGroup } from "./moveTabs.ts";
export { attachBar, detachBar, keepBar } from "./bars.ts";
