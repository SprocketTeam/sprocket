import { PopupPresentation } from "@sprocket/ui/lib/portal";
import { LOGO, PRODUCT } from "@sprocket/course";
import { ErrorDialog } from "./editor/shell/ErrorDialog.tsx";
import { closeError } from "./editor/shell/notifications.ts";
import { GitHubConfirm } from "./editor/sidebar/sourceControl/GitHub.tsx";
import { githubQuestion } from "./editor/sidebar/sourceControl/githubActions.ts";
import { closeProjectLink } from "./editor/projects/projectLink.ts";
import { BlocklyDialogs } from "@sprocket/ui/blockly";
import { DockviewReact, type DockviewApi, type DockviewTheme } from "dockview-react";
import {
  RiClapperboardLine,
  RiMoreLine,
  RiCloseLine,
  RiFullscreenLine,
  RiArrowLeftLine,
  RiArrowRightLine,
  RiSearchLine,
  RiLayoutLeftLine,
} from "@remixicon/react";
import { useNavigate } from "@tanstack/react-router";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Watermark } from "./editor/shell/Watermark.tsx";
import { PhoneSideBar } from "./editor/sidebar/PhoneSideBar.tsx";
import { trackDockFocus } from "./editor/shell/dockFocus.ts";
import { applyMotion } from "./motion.ts";
import { applyBlockTheme } from "./prefs.ts";
import { useColorScheme, useTheme } from "./theme.ts";
import { paletteCss } from "./blocks/palette.ts";
import { useSetting } from "./settings.ts";
import { Button } from "@sprocket/ui/chrome/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Shell } from "./editor/shell/Shell.tsx";
import { Menubar } from "./ui/menu.tsx";
import { MobileMenu } from "./desktop/MobileMenu.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import { TooltipProvider } from "@sprocket/ui/chrome/tooltip";
import {
  COMMANDS,
  allCommands,
  hotkeysOf,
  commandShortcut,
  openProjectRequest,
  clearTimelineRequest,
  newProjectRequest,
  renameProjectRequest,
  startOver,
  startOverRequest,
  keysOf,
  paletteRequest,
  type Command,
} from "./editor/shell/commands.ts";
import { useKeybindings } from "./settings/keybindings.ts";
import type { Keybindings } from "./settings/schema.ts";
import { SettingsTransferDialogs } from "./settings/SettingsTransferDialogs.tsx";
import { LinkDialog } from "./links/LinkDialog.tsx";
import { linkNotice } from "./links/press.ts";
import { BlockQuestionDialog } from "./editor/scene/BlockQuestionDialog.tsx";
import { dropBlockQuestions } from "./editor/scene/questions.ts";
import { ExtensionDialog } from "./extensions/ExtensionDialog.tsx";
import { ClearTimelineDialog } from "./editor/sidebar/ClearTimelineDialog.tsx";
import { WorkspacesDialog } from "./editor/shell/WorkspaceMenu.tsx";
import { useWorkspaceLocked } from "./editor/shell/workspaces.ts";
import { FindBar } from "./editor/canvas/FindBar.tsx";
import { WindowDrop } from "./editor/shell/WindowDrop.tsx";
import { CommandPalette } from "./editor/shell/CommandPalette.tsx";
import {
  canGoBack,
  canGoForward,
  goBack,
  goForward,
  useRecentPlaces,
} from "./editor/shell/places.ts";
import { PALETTE_FILES } from "./editor/shell/commandPalette.ts";
import { quickPicks, useQuickPicks } from "./editor/shell/quickPick.ts";
import { guardPopups } from "./editor/shell/popupGuard.ts";
import {
  attachBar,
  detachBar,
  keepBar,
  attachDock,
  detachDock,
  keepDock,
  opensFresh,
  type BarArea,
  layoutKey,
  workspaceViews,
  useWorkspaceViews,
  syncScriptTabs,
} from "./editor/shell/dock/dock.ts";
import {
  attachSidebar,
  closeSidebar,
  toggleSideView,
  overlaySidebar,
  resetSidebarSize,
  getPhoneSidebarWidth,
  sidebarDragged,
  sidebarResized,
  startSidebar,
  useSidebar,
  type SideView,
  type SidebarView,
} from "./editor/sidebar/sidebar.ts";
import { ExtensionsView } from "./editor/sidebar/ExtensionsView.tsx";
import { SearchView } from "./editor/sidebar/SearchView.tsx";
import { SectionToggles } from "./editor/sidebar/SideSections.tsx";
import { hiddenViews, sectionRegistry, setViewHidden } from "./editor/sidebar/sections.ts";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { SourceControlView } from "./editor/sidebar/sourceControl/SourceControlView.tsx";
import { FullscreenRunner } from "./editor/scene/FullscreenRunner.tsx";
import { NativeMenusProvider } from "./desktop/NativeMenus.tsx";
import { Boundary } from "./ui/Boundary.tsx";
import { withBoundary } from "./ui/withBoundary.tsx";
import { RecoveryDialog } from "./editor/projects/RecoveryDialog.tsx";
import { PlayChangesDialog } from "./editor/scene/PlayChangesDialog.tsx";
import { BUILT_IN_PARTS } from "./extensions/builtInParts.tsx";
import { checkRecovery } from "./editor/projects/recovery.ts";
import { ReportHost } from "./errors/ErrorFallback.tsx";
import { createNodeRequest } from "./editor/scene/createNodeDialog.ts";
import { addRequest, importRequest, installRequest } from "./extensions/requests.ts";
import {
  exportSettingsRequest,
  importSettingsRequest,
} from "./settings/settingsTransferDialogs.ts";
import { DiffPanel } from "./editor/panels/DiffPanel.tsx";
import { TimelineDiffPanel } from "./editor/panels/TimelineDiffPanel.tsx";
import { currentSurfaces } from "./editor/shell/surfaces.ts";
import { ExtensionPanel } from "./editor/panels/extensions/ExtensionPanel.tsx";
import { ExtensionView } from "./extensions/ExtensionView.tsx";
import { watchColorThemes } from "./extensions/themes.ts";
import { SettingsPanel } from "./editor/panels/settings/SettingsPanel.tsx";
import { EmptyPanel, NewTabAction } from "./editor/panels/EmptyPanel.tsx";
import { WelcomePanel } from "./editor/panels/WelcomePanel.tsx";
import { ExtensionDialogs } from "./extensions/ExtensionDialogs.tsx";
import { InspectorPanel } from "./editor/panels/inspector/InspectorPanel.tsx";
import { SignalsPanel } from "./editor/panels/SignalsPanel.tsx";
import { MixerPanel } from "./editor/panels/MixerPanel.tsx";
import { QuickLook } from "./editor/panels/QuickLook.tsx";
import { Debugger } from "./editor/panels/Debugger.tsx";
import { OutputPanel } from "./editor/panels/OutputPanel.tsx";
import { ProblemsPanel } from "./editor/panels/ProblemsPanel.tsx";
import { ReferencesPanel } from "./editor/panels/ReferencesPanel.tsx";
import { UndoHistoryPanel } from "./editor/panels/UndoHistoryPanel.tsx";
import { SceneTab, ViewPanel } from "./editor/panels/ViewPanel.tsx";
import { ScenePanel } from "./editor/panels/hierarchy/ScenePanel.tsx";
import { ScriptDialogs } from "./editor/canvas/ScriptDialogs.tsx";
import { ProjectDialogs } from "./editor/projects/ProjectDialogs.tsx";
import { useProjects } from "./editor/projects/projectDialogs.ts";
import { CreateNodeDialog } from "./editor/scene/CreateNodeDialog.tsx";
import { setStudioNavigator } from "./editor/projects/actions.ts";
import { ACADEMY_ID, setLinkNavigator } from "./extensions/owned.ts";
import { closeExtensionDialog } from "./extensions/dialogs.ts";
import { useExtensions } from "./extensions/installed.ts";
import { evaluateWhen, useContextVersion } from "./extensions/context.ts";
import { EXTENSION_ICONS } from "./extensions/icons.ts";
import { groupDragGhost } from "./editor/canvas/groupDragGhost.ts";
import { ScriptPanel } from "./editor/panels/ScriptPanel.tsx";
import { AssetsPanel } from "./editor/panels/assets/AssetsPanel.tsx";
import { PeekPanel } from "./editor/panels/PeekPanel.tsx";
import { EditorTab, ScriptTab } from "./editor/shell/ScriptTab.tsx";
import { DeleteFilesDialog } from "./editor/shell/DeleteFilesDialog.tsx";
import { UnusedBlocksDialog } from "./editor/canvas/UnusedBlocksDialog.tsx";
import { WebMenu } from "./desktop/WebMenubar.tsx";
import { useMobile, useCompact, isMobileViewport } from "./editor/shell/mobile.ts";
import { RunButton } from "./editor/shell/RunButton.tsx";
import { StatusBar } from "./editor/shell/StatusBar.tsx";
import { ToastStack } from "./editor/shell/ToastStack.tsx";
import { watchZenKeys, zen } from "./editor/shell/zen.ts";
import {
  BarWatermark,
  LayoutToggles,
  PanelActions,
  SecondarySideBarActions,
} from "./editor/shell/Bars.tsx";
import { bottomBar, rightBar } from "./editor/shell/bar.ts";
import { LeaveGuard } from "./editor/projects/LeaveGuard.tsx";
import { useNavKeyGuard } from "./editor/shell/navKeys.ts";
import { projectSceneWord } from "./project/appProject.ts";
import { projectUnsaved } from "./project/savedScripts.ts";
import { editedScene, store, useStudio } from "./project/store.ts";
import { runCurrentScene } from "./editor/scene/runner.ts";
import "./editor/scene/autoRun.ts";
import "./settings/projectSettings.ts";
import { useAltHeld } from "./ui/altHeld.ts";
import { Hint } from "./ui/Hint.tsx";
import { isDesktop, usesNativeMenubar } from "./desktop/platform.ts";
import { isTextField } from "./desktop/textFocus.ts";
import { useShortcuts, type Shortcut } from "./shortcuts.ts";
import { normalKeys } from "@sprocket/lang";
import { NativeMenubar } from "./desktop/NativeMenubar.tsx";
import { followDeepLinks } from "./desktop/deepLink.ts";
import { AboutDialog } from "./desktop/AboutDialog.tsx";
import { PreferencesMenu } from "./desktop/PreferencesMenu.tsx";
import { QuitDialog } from "./desktop/QuitDialog.tsx";
import { CloseTabDialog } from "./editor/shell/CloseTabDialog.tsx";
import { guardQuit } from "./desktop/quitDialog.ts";
import { UpdatesBanner } from "./devtools/UpdatesBanner.tsx";
import {
  floatLayerClass,
  inOwnWindow,
  inOwnWindows,
  liftFloats,
  noShiftFloat,
  POPOUT_URL,
} from "./editor/shell/windows.ts";
import { FloatClose } from "./editor/shell/dock/HeaderParts.tsx";
import { loadLater } from "./ui/loadLater.tsx";

const SlicerPanel = loadLater(() =>
  import("./editor/panels/slicer/SlicerPanel.tsx").then((m) => m.SlicerPanel),
);
const SpriteEditorPanel = loadLater(() =>
  import("./editor/panels/sprite/SpriteEditorPanel.tsx").then((m) => m.SpriteEditorPanel),
);
const AnimationPanel = loadLater(() =>
  import("./editor/panels/animation/AnimationPanel.tsx").then((m) => m.AnimationPanel),
);
const TransitionPanel = loadLater(() =>
  import("./editor/panels/transition/TransitionPanel.tsx").then((m) => m.TransitionPanel),
);

const dockThemes: Record<"light" | "dark", DockviewTheme> = {
  light: { name: "sprocket", className: "dockview-theme-sprocket", colorScheme: "light", gap: 0 },
  dark: { name: "sprocket", className: "dockview-theme-sprocket", colorScheme: "dark", gap: 0 },
};

const components = inOwnWindows({
  script: withBoundary("Script", ScriptPanel),
  scene: withBoundary("Scene", SceneTab),
  preview: withBoundary("Game", ViewPanel),
  inspector: withBoundary("Inspector", InspectorPanel),
  signals: withBoundary("Signals", SignalsPanel),
  output: withBoundary("Console", OutputPanel),
  problems: withBoundary("Problems", ProblemsPanel),
  references: withBoundary("References", ReferencesPanel),
  history: withBoundary("Undo History", UndoHistoryPanel),
  assets: withBoundary("Assets", AssetsPanel),
  peek: withBoundary("Preview", PeekPanel),
  mixer: withBoundary("Mixer", MixerPanel),
  animation: withBoundary("Animation", AnimationPanel),
  debugger: withBoundary("Debugger", Debugger),
  diff: withBoundary("Diff", DiffPanel),
  "timeline-diff": withBoundary("Compare", TimelineDiffPanel),
  slicer: withBoundary("Slicer", SlicerPanel),
  "sprite-editor": withBoundary("Sprite Editor", SpriteEditorPanel),
  transition: withBoundary("Transitions", TransitionPanel),
  extension: withBoundary("Extension", ExtensionPanel),
  "extension-view": withBoundary("Extension panel", ExtensionView),
  settings: withBoundary("Settings", SettingsPanel),
  welcome: withBoundary("Welcome", WelcomePanel),
  empty: withBoundary("Empty", EmptyPanel),
});

const tabComponents = inOwnWindows({ script: ScriptTab });
const DefaultTab = inOwnWindow(EditorTab);
const NewTab = inOwnWindow(NewTabAction);
const CloseFloat = inOwnWindow(FloatClose);
const barActions = {
  bottom: inOwnWindow(PanelActions),
  right: inOwnWindow(SecondarySideBarActions),
};

// How a coding agent drives the studio; see src/devtools/agent.ts.
if (import.meta.env.DEV && typeof window !== "undefined") void import("./devtools/agent.ts");

export function Studio() {
  const runnerOpen = useStudio((s) => s.runnerOpen);
  const scenes = useStudio((s) => s.project.scenes);
  const [palette, setPalette] = useState<{ query: string; id: number } | null>(null);
  const picking = useQuickPicks().length > 0;
  const closePalette = () => {
    setPalette(null);
    quickPicks.clear();
  };
  const openPalette = (query: string) => {
    quickPicks.clear();
    setPalette((current) =>
      current?.query === query ? null : { query, id: (current?.id ?? 0) + 1 },
    );
  };
  const commandCenter = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  useEffect(() => {
    setStudioNavigator(() => void navigate({ to: "/" }));
    setLinkNavigator(
      (extension, path) =>
        void (extension === ACADEMY_ID
          ? navigate({ to: "/lesson/$lessonId", params: { lessonId: path } })
          : navigate({ to: "/x/$extension/$", params: { extension, _splat: path } })),
    );
    return () => {
      setStudioNavigator(null);
      setLinkNavigator(null);
    };
  }, [navigate]);
  useEffect(() => followDeepLinks((href) => void navigate({ href })), [navigate]);

  useEffect(() => {
    syncScriptTabs();
  }, [scenes]);

  const blockTheme = useStudio((s) => s.blockTheme);
  const blockColors = useSetting("appearance.blockColors");
  const pageTheme = useTheme();
  useEffect(() => applyBlockTheme(blockColors, pageTheme), [blockColors, pageTheme, blockTheme]);
  useEffect(applyMotion, []);
  useEffect(guardPopups, []);
  useEffect(guardQuit, []);
  useEffect(trackDockFocus, []);
  useEffect(watchColorThemes, []);
  useEffect(() => {
    void checkRecovery();
    for (const { start } of BUILT_IN_PARTS) start?.();
  }, []);

  useEffect(watchZenKeys, []);
  // Phones have no shortcut to bring a bar back with.
  const phone = useMobile();
  const inZen = zen.useValue() && !phone;
  const titleBar = (useSetting("appearance.titleBar") && !inZen) || phone;
  const activityBar = (useSetting("appearance.activityBar") && !inZen) || phone;
  const statusBar = (useSetting("appearance.statusBar") && !inZen) || phone;

  const keybindings = useKeybindings();
  useExtensions();
  useShortcuts(commandShortcuts(keybindings));
  const paletteAsk = paletteRequest.useValue();
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- a request comes from outside React
    if (paletteAsk) openPalette(paletteAsk.query);
    // Only a new request opens it; openPalette itself changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paletteAsk]);
  useNavKeyGuard();

  return (
    <PopupPresentation.Provider value="auto">
      <TooltipProvider delay={300}>
        <NativeMenusProvider>
          <div className="flex h-dvh flex-col overflow-hidden">
            <style>{paletteCss()}</style>
            <Workbench
              title={
                <>
                  {/* Hidden, it keeps its place for the command palette and the dialogs it holds. */}
                  <div
                    inert={!titleBar}
                    className={cn("shrink-0", titleBar ? "h-10" : "h-0 overflow-hidden")}
                  >
                    <Boundary name="Title bar" noun="title bar" scope="inline" crashId="titlebar">
                      <TitleBar commandCenter={commandCenter} onOpenPalette={openPalette} />
                    </Boundary>
                  </div>
                  {/* The Mac window's buttons still sit in this corner. */}
                  {!titleBar && usesNativeMenubar() && (
                    <div data-tauri-drag-region className="h-7 shrink-0 border-b bg-card" />
                  )}
                  {import.meta.env.DEV && <UpdatesBanner />}
                </>
              }
              activity={
                activityBar && (
                  <div className="flex h-full w-11 border-r bg-card">
                    <Boundary
                      name="Activity bar"
                      noun="activity bar"
                      scope="rail"
                      crashId="activitybar"
                    >
                      <ActivityBar onOpenPalette={openPalette} />
                    </Boundary>
                  </div>
                )
              }
              status={
                <Boundary name="Status bar" noun="status bar" scope="inline" crashId="statusbar">
                  {statusBar ? <StatusBar /> : <ToastStack />}
                </Boundary>
              }
            />
            {(palette || picking) && (
              <Boundary
                name="Command palette"
                noun="command palette"
                scope="dialog"
                onDismiss={closePalette}
              >
                <CommandPalette
                  key={palette?.id ?? "pick"}
                  initialQuery={palette?.query ?? ""}
                  onClose={closePalette}
                  anchor={commandCenter}
                />
              </Boundary>
            )}
            <DialogBoundary name="Script dialog" onDismiss={() => store.openDialog(null)}>
              <ScriptDialogs />
              <QuickLook />
              <DeleteFilesDialog />
              <UnusedBlocksDialog />
            </DialogBoundary>
            <DialogBoundary
              name="Project dialog"
              onDismiss={() => {
                newProjectRequest.set(false);
                openProjectRequest.set(false);
                renameProjectRequest.set(false);
                closeProjectLink();
              }}
            >
              <ProjectDialogs />
            </DialogBoundary>
            <DialogBoundary name="Source Control dialog" onDismiss={() => githubQuestion.set(null)}>
              <GitHubConfirm />
            </DialogBoundary>
            <DialogBoundary name="Error dialog" onDismiss={closeError}>
              <ErrorDialog />
            </DialogBoundary>
            <DialogBoundary name="Create node dialog" onDismiss={() => createNodeRequest.set(null)}>
              <CreateNodeDialog />
            </DialogBoundary>
            <DialogBoundary name="Start over dialog" onDismiss={() => startOverRequest.set(false)}>
              <StartOverDialog />
            </DialogBoundary>
            <DialogBoundary
              name="Clear Timeline dialog"
              onDismiss={() => clearTimelineRequest.set(false)}
            >
              <ClearTimelineDialog />
            </DialogBoundary>
            <DialogBoundary
              name="Extension dialog"
              onDismiss={() => {
                addRequest.set(null);
                installRequest.set(null);
                importRequest.set(null);
              }}
            >
              <ExtensionDialogs />
            </DialogBoundary>
            <DialogBoundary
              name="Settings transfer dialog"
              onDismiss={() => {
                exportSettingsRequest.set(false);
                importSettingsRequest.set(false);
              }}
            >
              <SettingsTransferDialogs />
            </DialogBoundary>
            <WindowDrop />
            <DialogBoundary name="Extension dialog" onDismiss={() => closeExtensionDialog()}>
              <ExtensionDialog />
            </DialogBoundary>
            <DialogBoundary name="Question dialog" onDismiss={dropBlockQuestions}>
              <BlockQuestionDialog />
            </DialogBoundary>
            <DialogBoundary name="Link dialog" onDismiss={() => linkNotice.set(null)}>
              <LinkDialog />
            </DialogBoundary>
            <DialogBoundary name="Blockly dialog">
              <BlocklyDialogs />
              <LeaveGuard />
            </DialogBoundary>
            <DialogBoundary name="Recovery dialog">
              <RecoveryDialog />
            </DialogBoundary>
            <DialogBoundary name="Play changes dialog">
              <PlayChangesDialog />
            </DialogBoundary>
            {BUILT_IN_PARTS.map(
              ({ id, dialogs: Dialogs, dismiss }) =>
                Dialogs && (
                  <DialogBoundary key={id} name={`${id} dialogs`} onDismiss={dismiss}>
                    <Dialogs />
                  </DialogBoundary>
                ),
            )}
            <ReportHost />
            {runnerOpen && (
              <Boundary
                name="Fullscreen runner"
                noun="runner"
                scope="dialog"
                onDismiss={() => store.setRunnerOpen(false)}
              >
                <FullscreenRunner />
              </Boundary>
            )}
          </div>
        </NativeMenusProvider>
      </TooltipProvider>
    </PopupPresentation.Provider>
  );
}

function DialogBoundary({
  name,
  onDismiss,
  children,
}: {
  name: string;
  onDismiss?: () => void;
  children: React.ReactNode;
}) {
  return (
    <Boundary name={name} scope="dialog" onDismiss={onDismiss}>
      {children}
    </Boundary>
  );
}

function inRunningApp(target: EventTarget | null) {
  return (
    store.state.running &&
    target instanceof Node &&
    currentSurfaces().some((surface) => surface.contains(target))
  );
}

function commandShortcuts(keybindings: Keybindings): Shortcut[] {
  const byKey = new Map<string, Command[]>();
  for (const c of allCommands())
    for (const hotkey of hotkeysOf(c, keybindings)) {
      const keys = normalKeys(hotkey);
      byKey.set(keys, [...(byKey.get(keys) ?? []), c]);
    }
  return [...byKey].map(([keys, commands]) => {
    const applies = (event: KeyboardEvent) =>
      commands.find(
        (c) =>
          (!c.when || c.when()) &&
          !(c.notInApp && inRunningApp(event.target)) &&
          // Blocks stay selected while someone types in a panel.
          !(c.group === "Blocks" && isTextField(event.target as Element | null)),
      );
    return {
      keys,
      inDialogs: commands.some((c) => c.inDialogs),
      when: commands.every((c) => c.browserFallback) ? (event) => !!applies(event) : undefined,
      run: (event) => applies(event)?.run(),
    };
  });
}

// Like VS Code: the side bars and the panel close; the editor area in the middle is the dock.
function Workbench({
  title,
  activity: activityBar,
  status,
}: Record<"title" | "activity" | "status", ReactNode>) {
  const [start] = useState(() => {
    const phone = isMobileViewport();
    const views = workspaceViews();
    const fresh = opensFresh();
    return {
      left: startSidebar(
        layoutKey("sidebar"),
        !phone && views.explorer,
        fresh && views.explorer ? { open: true, view: "explorer" } : undefined,
      ),
      bottom: bottomBar.start(layoutKey("bottom"), !phone && views.output),
      right: rightBar.start(
        layoutKey("right"),
        !phone && views.inspector,
        fresh && views.inspector ? { open: true } : undefined,
      ),
    };
  });
  const sidebar = useSidebar();
  const { sideViews } = useWorkspaceViews();
  const locked = useWorkspaceLocked();
  const activity = useActivityPanels();
  const view: SidebarView =
    (sideViews as string[]).includes(sidebar.view) || activity.some((a) => a.key === sidebar.view)
      ? sidebar.view
      : "explorer";
  const { open } = sidebar;
  const [reserve, setReserve] = useState(0);
  const scheme = useColorScheme();
  const floatLayer = useRef<HTMLDivElement>(null);
  const attached = useRef<DockviewApi | null>(null);
  useEffect(() => {
    if (attached.current) keepDock(attached.current);
    // Read as it unmounts: the dock is ready only after this first ran.
    return () => {
      if (attached.current) detachDock(attached.current);
    };
  }, []);
  const phone = useMobile();
  useLayoutEffect(() => {
    if (!phone) return;
    attachSidebar(overlaySidebar);
    return () => attachSidebar(null);
  }, [phone]);
  const sideBar = <SideBar view={view} open={open} />;
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onPointerDownCapture={(e) => noShiftFloat(e.nativeEvent)}
    >
      <Shell
        hidden={{ activity: !activityBar }}
        reserve={phone && open ? reserve : 0}
        bars={{
          ...(!phone && {
            sidebar: {
              start: start.left,
              attach: attachSidebar,
              resized: sidebarResized,
              dragged: sidebarDragged,
              resetSize: resetSidebarSize,
            },
          }),
          bottom: { ...bottomBar, start: start.bottom },
          right: { ...rightBar, start: start.right },
        }}
        regions={{
          title,
          status,
          activity: activityBar,
          sidebar: !phone && (
            <Boundary name="Side bar" noun="side bar" crashId="sidebar">
              {sideBar}
            </Boundary>
          ),
          editor: (
            <Boundary name="Editor area" noun="editor area" crashId="workbench">
              <main data-editor-area className="relative size-full">
                <DockviewReact
                  disableTabsOverflowList
                  theme={dockThemes[scheme]}
                  components={components}
                  tabComponents={tabComponents}
                  watermarkComponent={Watermark}
                  defaultTabComponent={DefaultTab}
                  leftHeaderActionsComponent={NewTab}
                  prefixHeaderActionsComponent={CloseFloat}
                  floatingGroupDragHandle="tabbar"
                  createGroupDragGhostComponent={groupDragGhost}
                  disableDnd={locked}
                  popoutUrl={POPOUT_URL}
                  onReady={(e) => {
                    if (floatLayer.current) liftFloats(floatLayer.current);
                    attached.current = e.api;
                    attachDock(e.api);
                    // A phone side bar that covers the editor closes when it opens a tab; one beside it stays.
                    e.api.onDidActivePanelChange(() => {
                      if (isMobileViewport() && getPhoneSidebarWidth() >= 100)
                        overlaySidebar.collapse();
                    });
                  }}
                />
                <FindBar />
              </main>
            </Boundary>
          ),
          bottom: <BarDock area="bottom" />,
          right: <BarDock area="right" />,
        }}
      >
        {phone && (
          <PhoneSideBar open={open} besideActivityBar={!!activityBar} onReserve={setReserve}>
            {sideBar}
          </PhoneSideBar>
        )}
        <div ref={floatLayer} className={floatLayerClass(dockThemes[scheme].className!)} />
      </Shell>
    </div>
  );
}

/** A bar's own dock: its tabs reorder, split, and move to and from the editor area. */
function BarDock({ area }: { area: BarArea }) {
  const scheme = useColorScheme();
  const locked = useWorkspaceLocked();
  const attached = useRef<DockviewApi | null>(null);
  useEffect(() => {
    // Strict Mode runs this twice on one mount, and dockview's onReady fires only once.
    if (attached.current) keepBar(area, attached.current);
    return () => {
      if (attached.current) detachBar(area, attached.current);
    };
  }, [area]);
  return (
    <div className="size-full bg-card">
      <DockviewReact
        disableTabsOverflowList
        theme={dockThemes[scheme]}
        components={components}
        tabComponents={tabComponents}
        defaultTabComponent={DefaultTab}
        watermarkComponent={BarWatermark}
        rightHeaderActionsComponent={barActions[area]}
        disableFloatingGroups
        disableDnd={locked}
        createGroupDragGhostComponent={groupDragGhost}
        onReady={(e) => {
          attached.current = e.api;
          attachBar(area, e.api);
        }}
      />
    </div>
  );
}

const SIDE_VIEWS: Record<
  SideView,
  { title: string; Content: React.ComponentType<{ active: boolean }> }
> = {
  explorer: { title: "Explorer", Content: withBoundary("Explorer", ScenePanel) },
  search: { title: "Search", Content: withBoundary("Search", SearchView) },
  scm: { title: "Source Control", Content: withBoundary("Source Control", SourceControlView) },
  extensions: { title: "Extensions", Content: withBoundary("Extensions", ExtensionsView) },
};

function SideBarTitle({ view, title }: { view: SidebarView; title: string }) {
  const sections = sectionRegistry.useValue()[view] ?? [];
  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={<div className="flex h-8 shrink-0 items-center justify-between pr-1 pl-3" />}
      >
        <h2 className="text-[11px] font-semibold tracking-wide text-muted-fg uppercase">{title}</h2>
        <div className="flex shrink-0 items-center">
          {sections.length > 1 && (
            <DropdownMenu>
              <Hint label="Sections">
                <DropdownMenuTrigger
                  render={<Button variant="ghost" size="icon-xs" aria-label="Sections" />}
                >
                  <RiMoreLine />
                </DropdownMenuTrigger>
              </Hint>
              <DropdownMenuContent align="end" className="min-w-40">
                <SectionToggles group={view} sections={sections} Item={DropdownMenuCheckboxItem} />
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <IconButton label="Close" size="icon-xs" onClick={closeSidebar}>
            <RiCloseLine />
          </IconButton>
        </div>
      </ContextMenuTrigger>
      {sections.length > 1 && (
        <ContextMenuContent>
          <SectionToggles group={view} sections={sections} />
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}

/** Extension panels that live in the left side bar, shown while their `when` holds. */
function useActivityPanels() {
  useContextVersion();
  return useExtensions().flatMap((ext) =>
    (ext.contributes.panels ?? [])
      .filter((p) => p.location === "activity" && evaluateWhen(ext.id, p.when))
      .map((panel) => ({ key: `ext:${ext.id}:${panel.id}` as const, ext: ext.id, panel })),
  );
}

function SideBar({ view, open }: { view: SidebarView; open: boolean }) {
  const activity = useActivityPanels();
  return (
    <>
      {activity.map(({ key, ext, panel }) => (
        <aside
          key={key}
          aria-label={panel.title}
          hidden={key !== view}
          data-side-bar
          className="relative flex size-full min-w-0 flex-col"
        >
          <SideBarTitle view={key} title={panel.title} />
          <div className="min-h-0 flex-1">
            <ExtensionView
              {...({ params: { extension: ext, panel: panel.id } } as React.ComponentProps<
                typeof ExtensionView
              >)}
            />
          </div>
        </aside>
      ))}
      {(Object.keys(SIDE_VIEWS) as SideView[]).map((key) => {
        const { title, Content } = SIDE_VIEWS[key];
        return (
          <aside
            key={key}
            aria-label={title}
            hidden={key !== view}
            data-side-bar
            className="relative flex size-full min-w-0 flex-col"
          >
            <SideBarTitle view={key} title={title} />
            <div className="min-h-0 flex-1">
              <Content active={open && key === view} />
            </div>
          </aside>
        );
      })}
    </>
  );
}

function TitleBar({
  commandCenter,
  onOpenPalette,
}: {
  commandCenter: React.Ref<HTMLButtonElement>;
  onOpenPalette: (query: string) => void;
}) {
  const owner = useStudio((s) => s.owner);
  const projectName = useStudio((s) => s.project.name);
  const name = owner?.title || projectName;
  const { menubar } = useWorkspaceViews();
  const workspace = useStudio((s) => s.workspace);
  const counts = useSetting("files.unsaved");
  const unsaved = projectUnsaved(
    useProjects().find((p) => p.id === workspace),
    counts,
  );
  const mobile = useMobile();
  const compact = useCompact();
  const bindings = useKeybindings();
  const hasScene = useStudio((s) => !!editedScene(s));
  const subscene = useStudio((s) => !!editedScene(s)?.parent);
  const sceneWord = useStudio((s) => projectSceneWord(s.project));
  const alt = useAltHeld();
  const desktop = isDesktop();
  const menuList = (
    <>
      <WebMenu onOpenPalette={onOpenPalette} />
    </>
  );
  // On macOS the window's traffic lights sit over this bar, which also drags the window.
  const overlay = usesNativeMenubar();
  const dialogs = (
    <>
      <WorkspacesDialog />
      <AboutDialog />
      <QuitDialog />
      <CloseTabDialog />
    </>
  );
  const runScene = (
    <IconButton
      variant="secondary"
      label={`Run ${alt && subscene ? `isolated sub${sceneWord}` : `current ${sceneWord}`} (${keysOf("run.scene", bindings)})`}
      disabledWhy={hasScene ? undefined : `Open a ${sceneWord} first.`}
      onClick={(e) => runCurrentScene(e.altKey)}
    >
      <RiClapperboardLine />
    </IconButton>
  );
  if (mobile && !overlay)
    return (
      <header className="grid h-10 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-1 border-b bg-card px-1.5">
        <div className="flex h-full min-w-0 items-center gap-0.5">
          {!menubar && !desktop ? (
            <SprocketLogo className="mx-1.5" />
          ) : (
            <MobileMenu onOpenPalette={onOpenPalette} />
          )}
          <IconButton
            ref={commandCenter}
            label="Search"
            size="icon"
            onClick={() => onOpenPalette(PALETTE_FILES)}
          >
            <RiSearchLine />
          </IconButton>
          {dialogs}
        </div>
        <div className="flex items-center gap-1">
          <RunButton />
          {runScene}
        </div>
        <div className="flex h-full items-center justify-end">
          <LayoutToggles />
          <IconButton label="Fullscreen project" onClick={() => store.setRunnerOpen(true)}>
            <RiFullscreenLine />
          </IconButton>
        </div>
      </header>
    );
  return (
    <header
      data-tauri-drag-region={desktop || undefined}
      className={cn(
        "grid h-10 shrink-0 items-center gap-2 border-b bg-card px-2",
        overlay && "pl-20",
        compact ? "grid-cols-[1fr_auto_auto]" : "grid-cols-[1fr_minmax(0,28rem)_1fr]",
      )}
    >
      <div data-tauri-drag-region={desktop || undefined} className="flex h-full items-center gap-1">
        {overlay ? (
          <>
            <NativeMenubar onOpenPalette={onOpenPalette} />
          </>
        ) : !menubar && !desktop ? (
          <span className="px-1.5 font-heading text-sm font-semibold tracking-tight">
            {PRODUCT}
          </span>
        ) : mobile ? (
          <MobileMenu onOpenPalette={onOpenPalette} />
        ) : (
          <>
            {!desktop && (
              <span className="px-1.5 font-heading text-sm font-semibold tracking-tight">
                {PRODUCT}
              </span>
            )}
            <Menubar className="h-7 border-none bg-transparent p-0 shadow-none">{menuList}</Menubar>
          </>
        )}
        {dialogs}
      </div>
      <div className="relative flex min-w-0 items-center gap-0.5">
        {compact ? (
          <PlaceButtons />
        ) : (
          <div className="absolute right-full mr-1 flex items-center gap-0.5">
            <PlaceButtons />
          </div>
        )}
        {compact ? (
          <IconButton
            ref={commandCenter}
            label="Search"
            size="icon"
            onClick={() => onOpenPalette(PALETTE_FILES)}
          >
            <RiSearchLine />
          </IconButton>
        ) : (
          <Button
            ref={commandCenter}
            variant="outline"
            size="sm"
            onClick={() => onOpenPalette(PALETTE_FILES)}
            className="w-full justify-start gap-2 bg-background/60 px-2.5 font-normal text-muted-fg"
          >
            <RiSearchLine className="size-3.5" />
            <span className="flex min-w-0 items-center gap-1">
              <span className={cn("truncate", unsaved && "pr-0.5 italic")}>{name}</span>
              {unsaved && (
                <Hint label="Not saved to its file">
                  <span
                    role="img"
                    aria-label="Not saved to its file"
                    className="size-1.5 shrink-0 rounded-full bg-fg/60"
                  />
                </Hint>
              )}
            </span>
            <span className="text-2xs ml-auto">{keysOf("palette.files", bindings)}</span>
          </Button>
        )}
      </div>
      <div
        data-tauri-drag-region={desktop || undefined}
        className="flex h-full items-center justify-end gap-1"
      >
        <LayoutToggles />
        <RunButton />
        {runScene}
        <IconButton label="Fullscreen project" onClick={() => store.setRunnerOpen(true)}>
          <RiFullscreenLine />
        </IconButton>
      </div>
    </header>
  );
}

function PlaceButtons() {
  const trail = useRecentPlaces();
  const back = canGoBack(trail);
  const forward = canGoForward(trail);
  const bindings = useKeybindings();
  const label = (title: string, id: string) => {
    const keys = keysOf(id, bindings);
    return keys ? `${title} (${keys})` : title;
  };
  return (
    <>
      <IconButton
        label={label("Go Back", "nav.back")}
        disabledWhy={!back ? "Nothing to go back to" : undefined}
        onClick={goBack}
      >
        <RiArrowLeftLine />
      </IconButton>
      <IconButton
        label={label("Go Forward", "nav.forward")}
        disabledWhy={!forward ? "Nothing to go forward to" : undefined}
        onClick={goForward}
      >
        <RiArrowRightLine />
      </IconButton>
    </>
  );
}

function SprocketLogo({ className }: { className?: string }) {
  return <img src={LOGO} alt={PRODUCT} className={cn("size-5", className)} />;
}

function StartOverDialog() {
  const open = useSyncExternalStore(startOverRequest.subscribe, startOverRequest.get);
  const owner = useStudio((s) => s.owner);
  return (
    <AlertDialog open={open} onOpenChange={startOverRequest.set}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Start over?</AlertDialogTitle>
          <AlertDialogDescription>
            {owner
              ? `This puts ${owner.title} back the way it started. Your changes in it are lost.`
              : "Your project will be reset. Everything in it is lost."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              startOver();
              startOverRequest.set(false);
            }}
          >
            Start over
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const SIDE_VIEW_COMMANDS: Record<SideView, string> = {
  explorer: "panel.explorer",
  search: "panel.search",
  scm: "panel.scm",
  extensions: "panel.extensions",
};

function ActivityBar({ onOpenPalette }: { onOpenPalette: (query: string) => void }) {
  const bindings = useKeybindings();
  const sidebar = useSidebar();
  const { sideViews } = useWorkspaceViews();
  const hidden = hiddenViews.useValue();
  const all = sideViews.flatMap((view) => {
    const command = COMMANDS.find((c) => c.id === SIDE_VIEW_COMMANDS[view]);
    return command ? [{ view, command }] : [];
  });
  const contributed = useActivityPanels();
  const items = [
    ...all.map(({ view, command: c }) => ({
      key: view as string,
      title: c.title,
      label: `${c.title} (${commandShortcut(c, bindings)})`,
      Icon: c.icon,
      run: c.run,
      active: sidebar.open && sidebar.view === view,
    })),
    ...contributed.map(({ key, panel }) => ({
      key: key as string,
      title: panel.title,
      label: panel.title,
      Icon: panel.icon ? EXTENSION_ICONS[panel.icon] : RiLayoutLeftLine,
      run: () => toggleSideView(key),
      active: sidebar.open && sidebar.view === key,
    })),
  ];
  const locked = useWorkspaceLocked();
  // A workspace that sets its own views wins; hiding can never empty the bar.
  const unhidden = items.filter((i) => !hidden.includes(i.key));
  const views = locked || unhidden.length === 0 ? items : unhidden;
  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <nav
            aria-label="Side bar views"
            className="flex w-full flex-col items-center gap-1 py-1.5"
          />
        }
      >
        {views.map(({ key, label, Icon, run, active }) => (
          <IconButton
            key={key}
            label={label}
            side="right"
            size="icon"
            aria-pressed={active}
            onClick={run}
            className={cn(
              "relative text-muted-fg",
              active &&
                "text-fg before:absolute before:inset-y-1.5 before:-left-1.5 before:w-0.5 before:rounded-full before:bg-fg",
            )}
          >
            {Icon && <Icon className="size-4.5!" />}
          </IconButton>
        ))}
        <div className="mt-auto flex flex-col items-center gap-1">
          {BUILT_IN_PARTS.map(({ id, activityBar: Part }) => Part && <Part key={id} />)}
          <PreferencesMenu onOpenPalette={onOpenPalette} />
        </div>
      </ContextMenuTrigger>
      {!locked && (
        <ContextMenuContent>
          {items.map(({ key, title }) => {
            const shown = !hidden.includes(key);
            return (
              <ContextMenuCheckboxItem
                key={key}
                checked={shown}
                disabledWhy={shown && views.length === 1 ? "One has to stay" : undefined}
                onCheckedChange={(on) => setViewHidden(key, !on)}
              >
                {title}
              </ContextMenuCheckboxItem>
            );
          })}
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}

function IconButton({
  label,
  side,
  size = "icon-sm",
  children,
  ...props
}: React.ComponentProps<typeof Button> & { label: string; side?: "top" | "right" }) {
  return (
    <Button
      size={size}
      variant="ghost"
      aria-label={label}
      tooltip={label}
      tooltipSide={side}
      {...props}
    >
      {children}
    </Button>
  );
}
