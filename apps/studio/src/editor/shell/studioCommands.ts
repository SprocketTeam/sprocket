import { docsUrl } from "@sprocket/course";
import {
  RiAnchorLine,
  RiArrowGoBackLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiArrowRightUpBoxLine,
  RiBookOpenLine,
  RiCloseLine,
  RiContrastLine,
  RiDashboard3Line,
  RiEditLine,
  RiEraserLine,
  RiEyeLine,
  RiFeedbackLine,
  RiEyeOffLine,
  RiFocusMode,
  RiFunctionLine,
  RiFileCodeLine,
  RiHistoryLine,
  RiInformationLine,
  RiLayoutBottom2Line,
  RiLayoutColumnLine,
  RiLayoutLeft2Line,
  RiLayoutLine,
  RiLayoutTopLine,
  RiLink,
  RiListCheck2,
  RiListOrdered,
  RiLoginBoxLine,
  RiLogoutBoxRLine,
  RiFocus3Line,
  RiFlashlightLine,
  RiSpeedLine,
  RiCloudLine,
  RiUser3Line,
  RiVolumeMuteLine,
  RiVolumeUpLine,
} from "@remixicon/react";
import { getAccount, openAccountPage, signOut } from "../../account/client.ts";
import { signIn } from "../../account/signIn.ts";
import { openAbout } from "../../desktop/about.ts";
import { isDesktop } from "../../desktop/platform.ts";
import { importRequest } from "../../extensions/requests.ts";
import { openPage } from "../../github/client.ts";
import { setReduceMotion } from "../../motion.ts";
import { formatBus, projectBuses } from "../../project/buses.ts";
import { viewKind } from "../../project/liveChanges.ts";
import { store } from "../../project/store.ts";
import { getSetting, setSetting } from "../../settings.ts";
import { leaveToStudio } from "../projects/actions.ts";
import { isHighContrast, setHighContrast } from "../../theme.ts";
import {
  getAnchorPoints,
  getOverlay,
  setAnchorPoints,
  setOverlay,
  type AnchorPoints,
  type Overlay,
} from "../scene/sceneViews.ts";
import { appDevice, DEVICE_NAMES, DEVICES } from "../scene/devices.ts";
import { showHidden } from "../scene/viewZoom.ts";
import type { Command } from "./commands.ts";
import {
  canCloseTabs,
  canCycleTabs,
  canMoveTab,
  canMoveTabToGroup,
  closeTabs,
  moveTab,
  moveTabToGroup,
  showPanel,
  splitActiveTab,
} from "./dock/dock.ts";
import { sendFeedback } from "../../cloud/feedback.ts";
import { canGoToLine, goToLine, goToSymbol } from "./goTo.ts";
import { isMobileViewport } from "./mobile.ts";
import { canUseSymbol, findAllReferences, renameSymbol } from "./references.ts";
import { currentWorkspace, openWorkspaces, ownerName } from "./workspaces.ts";
import { setZen, zen } from "./zen.ts";

/** A Show or Hide command for something a scene view draws. */
const shown = (id: string, name: string, on: () => boolean, set: (on: boolean) => void) =>
  ({
    id: `scene.show.${id}`,
    get title() {
      return `${on() ? "Hide" : "Show"} ${name}`;
    },
    group: "Scene",
    get icon() {
      return on() ? RiEyeOffLine : RiEyeLine;
    },
    keywords: "toggle view overlay",
    run: () => set(!on()),
  }) satisfies Command;

const overlay = (name: Overlay, label: string) =>
  shown(
    name,
    label,
    () => getOverlay(name),
    (on) => setOverlay(name, on),
  );

const snapping = (id: string, name: string, setting: "scene.snapGrid" | "scene.snapNodes") =>
  ({
    id: `scene.snap.${id}`,
    get title() {
      return `Turn ${getSetting(setting) ? "Off" : "On"} ${name}`;
    },
    group: "Scene",
    icon: RiFocus3Line,
    keywords: "toggle align snapping",
    run: () => setSetting(setting, !getSetting(setting)),
  }) satisfies Command;

const ANCHORS: [AnchorPoints, string][] = [
  ["selected", "Show Anchor Point of Selected Node"],
  ["all", "Show All Anchor Points"],
  ["off", "Hide Anchor Points"],
];

const HIDEABLE = [
  ["titleBar", "Title Bar", RiLayoutTopLine],
  ["activityBar", "Activity Bar", RiLayoutLeft2Line],
  ["statusBar", "Status Bar", RiLayoutBottom2Line],
] as const;

const hideable = (
  id: string,
  name: string,
  icon: Command["icon"],
  setting: (typeof SHOWN)[number][0] | `appearance.${(typeof HIDEABLE)[number][0]}`,
): Command => ({
  id,
  get title() {
    return `${getSetting(setting) ? "Hide" : "Show"} ${name}`;
  },
  group: "Layout",
  icon,
  keywords: "toggle",
  run: () => setSetting(setting, !getSetting(setting)),
});

const muted = () => !!projectBuses(store.state.project.settings)[0]?.mute;

const SHOWN = [
  ["explorer.showClones", "Clones in Explorer"],
  ["explorer.showLayers", "Layer Names in Explorer"],
  ["files.showHidden", "Hidden Files"],
  ["files.showBackpack", "Backpack in Assets"],
] as const;

/** What the toolbars, tab menus, and account menu do. */
export const STUDIO_COMMANDS: Command[] = [
  ...SHOWN.map(([setting, name]) => ({
    ...hideable(setting, name, RiEyeLine, setting),
    group: "View" as const,
  })),
  shown(
    "grid",
    "Grid",
    () => getSetting("scene.showGrid"),
    (on) => setSetting("scene.showGrid", on),
  ),
  shown(
    "hidden",
    "Hidden Nodes",
    () => showHidden.get(),
    (on) => showHidden.set(on),
  ),
  shown(
    "arrows",
    "Move Arrows",
    () => getSetting("scene.moveArrows"),
    (on) => setSetting("scene.moveArrows", on),
  ),
  snapping("grid", "Snap to Grid", "scene.snapGrid"),
  snapping("nodes", "Snap to Nodes", "scene.snapNodes"),
  {
    ...shown(
      "live",
      "Live Changes",
      () => store.state.liveChanges[viewKind(store.state.project)],
      (on) => store.setLiveChanges(on),
    ),
    when: () => store.state.running,
  },
  overlay("gizmos", "Transform Handles"),
  overlay("camera", "Camera View and Limits"),
  overlay("colliders", "Collider Shapes"),
  overlay("frame", "Screen Frame"),
  overlay("focus", "Focus Outline"),
  ...ANCHORS.map(([value, title]): Command => ({
    id: `scene.anchors.${value}`,
    title,
    group: "Scene",
    icon: RiAnchorLine,
    when: () => getAnchorPoints() !== value,
    run: () => setAnchorPoints(value),
  })),
  {
    id: "scene.fps",
    get title() {
      return getSetting("run.showFps") ? "Hide FPS" : "Show FPS";
    },
    group: "Scene",
    icon: RiDashboard3Line,
    keywords: "frames performance speed",
    run: () => setSetting("run.showFps", !getSetting("run.showFps")),
  },
  ...DEVICE_NAMES.map((device): Command => ({
    id: `app.size.${device}`,
    title: `Screen Size: ${DEVICES[device].label}`,
    group: "Scene",
    icon: DEVICES[device].icon,
    keywords: "app view device preview responsive",
    when: () => store.state.project.type === "app" && appDevice.get() !== device,
    run: () => appDevice.set(device),
  })),
  {
    id: "scene.mute",
    get title() {
      return muted() ? "Unmute Master" : "Mute Master";
    },
    group: "Scene",
    get icon() {
      return muted() ? RiVolumeUpLine : RiVolumeMuteLine;
    },
    keywords: "sound audio volume",
    run: () => {
      const mute = !muted();
      store.setProjectSetting(
        "buses",
        projectBuses(store.state.project.settings).map((b, i) =>
          formatBus(i === 0 ? { ...b, mute } : b),
        ),
      );
    },
  },
  {
    id: "console.clear",
    title: "Clear Console",
    group: "Console",
    icon: RiEraserLine,
    keywords: "output log",
    when: () => store.state.output.length > 0,
    run: () => store.clearOutput(),
  },
  ...(
    [
      ["others", "Close Other Tabs"],
      ["right", "Close Tabs to the Right"],
      ["all", "Close All Tabs"],
    ] as const
  ).map(([which, title]): Command => ({
    id: `tab.close.${which}`,
    title,
    group: "Tab",
    icon: RiCloseLine,
    when: () => canCloseTabs(which),
    run: () => closeTabs(which),
  })),
  {
    id: "tab.splitRight",
    title: "Split Right",
    group: "Tab",
    icon: RiLayoutColumnLine,
    keywords: "side by side editor",
    when: () => canCycleTabs(),
    run: () => splitActiveTab(),
  },
  ...(
    [
      ["left", "Left", -1, RiArrowLeftSLine, "Control+Shift+PageUp", "Mod+Alt+Shift+ArrowLeft"],
      [
        "right",
        "Right",
        1,
        RiArrowRightSLine,
        "Control+Shift+PageDown",
        "Mod+Alt+Shift+ArrowRight",
      ],
    ] as const
  ).map(([id, side, by, icon, keys, mac]): Command => ({
    id: `tab.move.${id}`,
    title: `Move Tab ${side}`,
    group: "Tab",
    icon,
    keywords: "reorder drag",
    hotkeys: [{ default: keys, mac }],
    when: () => !currentWorkspace().locked && canMoveTab(by),
    run: () => moveTab(by),
  })),
  ...(
    [
      ["next", "Next", 1, "Control+Alt+Shift+PageDown", "Control+Mod+ArrowRight"],
      ["previous", "Previous", -1, "Control+Alt+Shift+PageUp", "Control+Mod+ArrowLeft"],
    ] as const
  ).map(([id, side, by, keys, mac]): Command => ({
    id: `tab.moveTo.${id}`,
    title: `Move Tab to ${side} Group`,
    group: "Tab",
    icon: RiLayoutColumnLine,
    keywords: "drag panel bar",
    hotkeys: [{ default: keys, mac }],
    when: () => !currentWorkspace().locked && canMoveTabToGroup(),
    run: () => moveTabToGroup(by),
  })),
  ...HIDEABLE.map(([setting, name, icon]) =>
    hideable(`view.${setting}`, name, icon, `appearance.${setting}`),
  ),
  {
    id: "view.zen",
    get title() {
      return zen.get() ? "Exit Zen Mode" : "Zen Mode";
    },
    group: "Layout",
    icon: RiFocusMode,
    keywords: "focus hide distraction free full screen",
    when: () => zen.get() || !isMobileViewport(),
    disabledWhy: () => "Not available on narrow screens",
    run: () => setZen(!zen.get()),
  },
  {
    id: "go.symbol",
    title: "Go to Symbol…",
    group: "Go",
    icon: RiFunctionLine,
    keywords: "function event variable class outline",
    hotkeys: ["Mod+Shift+O"],
    run: goToSymbol,
  },
  {
    id: "go.line",
    title: "Go to Line…",
    group: "Go",
    icon: RiListOrdered,
    keywords: "number",
    hotkeys: [{ default: "Alt+G", mac: "Control+G" }],
    when: canGoToLine,
    disabledWhy: () => "Open a script in Code first",
    run: goToLine,
  },
  {
    id: "go.references",
    title: "Find All References",
    group: "Go",
    icon: RiListCheck2,
    keywords: "uses usages where variable function node",
    hotkeys: ["Shift+F12"],
    when: canUseSymbol,
    disabledWhy: () => "No name or block selected",
    run: () => findAllReferences(),
  },
  {
    id: "edit.renameSymbol",
    title: "Rename Symbol…",
    group: "Edit",
    icon: RiEditLine,
    keywords: "variable function node everywhere refactor",
    hotkeys: ["F2"],
    when: canUseSymbol,
    disabledWhy: () => "No name or block selected",
    run: () => renameSymbol(),
  },
  {
    id: "panel.references",
    title: "References",
    group: "View",
    icon: RiListCheck2,
    run: () => showPanel("references"),
  },
  {
    id: "panel.history",
    title: "Undo History",
    group: "View",
    icon: RiHistoryLine,
    keywords: "redo steps changes",
    run: () => showPanel("history"),
  },
  {
    id: "workspace.save",
    title: "Save Current as Workspace…",
    group: "Layout",
    icon: RiLayoutLine,
    run: () => openWorkspaces({ select: "new", copyFrom: "current" }),
  },
  {
    id: "workspace.exit",
    get title() {
      return `Exit ${ownerName() ?? "Extension"}`;
    },
    group: "Layout",
    icon: RiArrowGoBackLine,
    keywords: "leave lesson academy learn studio back workspace",
    when: () => store.state.owner !== null,
    run: () => leaveToStudio(),
  },
  {
    id: "workspace.manage",
    title: "Manage Workspaces…",
    group: "Layout",
    icon: RiLayoutLine,
    keywords: "switch open",
    run: () => openWorkspaces({ select: "create" }),
  },
  {
    id: "theme.highContrast",
    get title() {
      return isHighContrast() ? "Turn Off High Contrast" : "Turn On High Contrast";
    },
    group: "Theme",
    icon: RiContrastLine,
    keywords: "accessibility",
    run: () => setHighContrast(!isHighContrast()),
  },
  {
    id: "theme.reduceMotion",
    get title() {
      return getSetting("accessibility.reduceMotion")
        ? "Turn Off Reduce Motion"
        : "Turn On Reduce Motion";
    },
    group: "Theme",
    icon: RiSpeedLine,
    keywords: "accessibility animation",
    run: () => setReduceMotion(!getSetting("accessibility.reduceMotion")),
  },
  {
    id: "theme.instantHighlights",
    get title() {
      return getSetting("accessibility.instantHighlights")
        ? "Turn Off Instant Highlights"
        : "Turn On Instant Highlights";
    },
    group: "Theme",
    icon: RiFlashlightLine,
    keywords: "accessibility animation hover",
    when: () => !getSetting("accessibility.reduceMotion"),
    disabledWhy: () => "Reduce motion is on.",
    run: () =>
      setSetting("accessibility.instantHighlights", !getSetting("accessibility.instantHighlights")),
  },
  {
    id: "ext.import",
    title: "Import Extension from File…",
    menuTitle: "Import Extension…",
    group: "Extensions",
    icon: RiFileCodeLine,
    keywords: "install add",
    run: () => importRequest.set("file"),
  },
  {
    id: "ext.importUrl",
    title: "Import Extension from URL…",
    group: "Extensions",
    icon: RiLink,
    keywords: "install add link",
    when: () => getSetting("extensions.allowOutside"),
    run: () => importRequest.set("url"),
  },
  {
    id: "ext.submit",
    title: "Submit an Extension…",
    group: "Extensions",
    icon: RiArrowRightUpBoxLine,
    keywords: "publish share review trusted host",
    run: () => void openAccountPage("/extensions/submit", undefined, { newTab: true }),
  },
  {
    id: "app.signIn",
    get title() {
      return isDesktop() ? "Sign In with Browser…" : "Sign In…";
    },
    group: "Account",
    icon: RiLoginBoxLine,
    keywords: "log in",
    when: () => getAccount() !== undefined && !getAccount()?.user,
    run: () => signIn(),
  },
  {
    id: "app.account",
    title: "Account",
    group: "Account",
    icon: RiUser3Line,
    keywords: "profile",
    when: () => !!getAccount()?.user,
    run: () => void openAccountPage("/dashboard/account", undefined, { newTab: true }),
  },
  {
    id: "app.cloud",
    title: "Manage Sprocket Cloud",
    group: "Account",
    icon: RiCloudLine,
    keywords: "storage usage projects",
    when: () => !!getAccount()?.user,
    run: () => void openAccountPage("/dashboard/cloud", undefined, { newTab: true }),
  },
  {
    id: "app.signOut",
    title: "Sign Out",
    group: "Account",
    icon: RiLogoutBoxRLine,
    keywords: "log out",
    when: () => !!getAccount()?.user,
    run: () => signOut(),
  },
  {
    id: "help.docs",
    title: "Documentation",
    group: "Help",
    icon: RiBookOpenLine,
    keywords: "docs manual guide",
    run: () => void openPage(docsUrl()).catch(() => {}),
  },
  {
    id: "help.feedback",
    title: "Send Feedback…",
    group: "Help",
    icon: RiFeedbackLine,
    keywords: "report problem bug issue idea suggest",
    hotkeys: ["Mod+Alt+Shift+F"],
    run: () => sendFeedback(),
  },
  {
    id: "app.about",
    title: "About Sprocket",
    group: "Help",
    icon: RiInformationLine,
    keywords: "version",
    run: () => openAbout(),
  },
];
