import { setSetting, settingDefault, useSetting } from "../../../settings.ts";
import { setReduceMotion, useReduceMotion } from "../../../motion.ts";
import {
  setHighContrast,
  setThemeSetting,
  THEME_DEFAULTS,
  useHighContrast,
  useThemeSetting,
} from "../../../theme.ts";
import { CustomThemesControl } from "../../../settings/ThemeSection.tsx";
import { ThemeSettingControl } from "../../../settings/ThemeSettingControl.tsx";
import { AccentControl } from "../../../settings/AccentControl.tsx";
import { SnapStepControl } from "../../../settings/SnapStepControl.tsx";
import { checkboxesControl } from "../../../settings/CheckboxesControl.tsx";
import { SETTINGS as SETTING_DEFS } from "../../../settings/schema.ts";
import { flag, guarded, onlyBoolean, onlyString } from "./settingsHelpers.ts";
import { isDesktop } from "../../../desktop/platform.ts";
import { openBuiltIn } from "../../shell/workspaceMenu.ts";
import { currentWorkspace, useCurrentWorkspace } from "../../shell/workspaces.ts";
import { WorkspaceControl } from "./WorkspaceControl.tsx";
import type { Setting } from "./settingsTypes.ts";
import { SyncStatusControl } from "../../../account/SyncStatus.tsx";

export const SETTINGS: Setting[] = [
  {
    id: "editor.workspace",
    category: "Editor",
    title: "Workspace",
    description: "Basic leaves out the Signals, Mixer, and Debugger panels.",
    // It isn't a stored setting, so there's nothing to reset.
    get default() {
      return currentWorkspace().key;
    },
    useValue: () => useCurrentWorkspace().key,
    set: onlyString((value) => openBuiltIn(value === "basic" ? "basic" : "advanced")),
    control: WorkspaceControl,
  },
  {
    id: "editor.inputButtons",
    category: "Editor",
    title: "Term Buttons on Operators",
    description:
      "Show + and − buttons on operators like + and “and” for adding and removing terms.",
    default: settingDefault("editor.inputButtons"),
    useValue: () => useSetting("editor.inputButtons"),
    set: flag("editor.inputButtons"),
  },
  {
    id: "blocks.showIcons",
    category: "Editor",
    title: "Show Icons on All Blocks",
    description:
      "Start every block with an icon for what it does, not only the blocks that have one.",
    default: settingDefault("blocks.showIcons"),
    useValue: () => useSetting("blocks.showIcons"),
    set: flag("blocks.showIcons"),
  },
  {
    id: "blocks.showValues",
    category: "Editor",
    title: "Show Value on Click",
    description: "Clicking a reporter block shows its value.",
    default: settingDefault("blocks.showValues"),
    useValue: () => useSetting("blocks.showValues"),
    set: flag("blocks.showValues"),
  },
  {
    id: "blocks.deleteValues",
    category: "Editor",
    title: "Delete Values with Their Block",
    description: "When it's off, the reporter blocks in a block you delete stay on the canvas.",
    default: settingDefault("blocks.deleteValues"),
    useValue: () => useSetting("blocks.deleteValues"),
    set: flag("blocks.deleteValues"),
  },
  {
    id: "blocks.suggested",
    category: "Editor",
    title: "Show Suggested Blocks",
    description: "The Suggested category at the top of the Add Block menu.",
    default: settingDefault("blocks.suggested"),
    useValue: () => useSetting("blocks.suggested"),
    set: flag("blocks.suggested"),
  },
  {
    id: "blocks.addButton",
    category: "Editor",
    title: "Add Block Button",
    description:
      "What the + button on the canvas does. Add Block never changes a script; Insert Block puts the block at the selection (or adds one when nothing is selected).",
    default: settingDefault("blocks.addButton"),
    choices: [
      { value: "add", label: "Add Block" },
      { value: "insert", label: "Insert Block" },
    ],
    useValue: () => useSetting("blocks.addButton"),
    set: guarded(SETTING_DEFS["blocks.addButton"].check, (v) => setSetting("blocks.addButton", v)),
  },
  {
    id: "blocks.clickMenu",
    category: "Editor",
    title: "Click to Open the Block Menu",
    description:
      "Hold this key and click a block to put a new block next to it, or click the canvas to add one there.",
    default: settingDefault("blocks.clickMenu"),
    choices: [
      { value: "mod", label: "Command-Click (Ctrl-Click)" },
      { value: "alt", label: "Option-Click (Alt-Click)" },
      { value: "shift", label: "Shift-Click" },
      { value: "off", label: "Off" },
    ],
    useValue: () => useSetting("blocks.clickMenu"),
    set: guarded(SETTING_DEFS["blocks.clickMenu"].check, (v) => setSetting("blocks.clickMenu", v)),
  },
  {
    id: "canvas.backpack",
    category: "Editor",
    title: "Show Backpack",
    description:
      "The backpack button on the canvas. When it's off, dragging a block shows only the delete area.",
    default: settingDefault("canvas.backpack"),
    useValue: () => useSetting("canvas.backpack"),
    set: flag("canvas.backpack"),
  },
  {
    id: "canvas.dropSide",
    category: "Editor",
    title: "Backpack and Delete Areas",
    description: "The side of the canvas they show on while you drag a block.",
    default: settingDefault("canvas.dropSide"),
    choices: [
      { value: "right", label: "Right" },
      { value: "left", label: "Left" },
    ],
    useValue: () => useSetting("canvas.dropSide"),
    set: guarded(SETTING_DEFS["canvas.dropSide"].check, (v) => setSetting("canvas.dropSide", v)),
  },
  {
    id: "canvas.minimap",
    category: "Editor",
    title: "Show Minimap",
    description:
      "A small overview of the whole script, in the corner of the block canvas and beside the code.",
    default: JSON.stringify(settingDefault("canvas.minimap")),
    useValue: () => JSON.stringify(useSetting("canvas.minimap")),
    set: onlyString((text) => {
      const value: unknown = JSON.parse(text);
      if (SETTING_DEFS["canvas.minimap"].check(value)) setSetting("canvas.minimap", value);
    }),
    control: checkboxesControl("canvas.minimap", [
      { key: "blocks", label: "Blocks" },
      { key: "code", label: "Code" },
    ]),
  },
  {
    id: "code.spaceBlocks",
    category: "Editor",
    title: "Space Out Code",
    description:
      "In code made from blocks, an empty line around each if, loop, and other block with code inside. Code you typed keeps your spacing.",
    default: settingDefault("code.spaceBlocks"),
    useValue: () => useSetting("code.spaceBlocks"),
    set: flag("code.spaceBlocks"),
  },
  {
    id: "code.shortIfs",
    category: "Editor",
    title: "Short If Statements",
    description:
      "In code made from blocks, how an if that does one thing looks. Code you typed keeps your style.",
    default: settingDefault("code.shortIfs"),
    choices: [
      { value: "braces", label: "Braces" },
      { value: "sameLine", label: "One Line" },
      { value: "nextLine", label: "Next Line, No Braces" },
      { value: "mixed", label: "One Line for Return, Next Line for the Rest" },
    ],
    useValue: () => useSetting("code.shortIfs"),
    set: guarded(SETTING_DEFS["code.shortIfs"].check, (v) => setSetting("code.shortIfs", v)),
  },
  {
    id: "code.semicolons",
    category: "Editor",
    title: "Semicolons in Code",
    description: "In code made from blocks. A script you typed without them stays without them.",
    default: settingDefault("code.semicolons"),
    useValue: () => useSetting("code.semicolons"),
    set: flag("code.semicolons"),
  },
  {
    id: "code.singleQuotes",
    category: "Editor",
    title: "Single Quotes in Code",
    description: "In code made from blocks. A script keeps the quotes you typed.",
    default: settingDefault("code.singleQuotes"),
    useValue: () => useSetting("code.singleQuotes"),
    set: flag("code.singleQuotes"),
  },
  {
    id: "scene.moveArrows",
    category: "Scene",
    title: "Show Move Arrows",
    description:
      "The red and green arrows and the yellow center square on the selected node in the scene. The arrows move it along one axis. Hold Shift while dragging to move along one axis anyway, and Option (Alt) to move in steps of 10.",
    default: settingDefault("scene.moveArrows"),
    useValue: () => useSetting("scene.moveArrows"),
    set: flag("scene.moveArrows"),
  },
  {
    id: "scene.cornersResize",
    category: "Scene",
    title: "Corners Resize Shapes",
    description:
      "Dragging a corner of a selected shape changes its width and height, and holding Shift scales it. Off swaps them: corners scale, and Shift resizes.",
    default: settingDefault("scene.cornersResize"),
    useValue: () => useSetting("scene.cornersResize"),
    set: flag("scene.cornersResize"),
  },
  {
    id: "scene.snapGrid",
    category: "Scene",
    title: "Snap to Grid",
    description:
      "Moving and resizing nodes in the scene goes in steps of the grid size. Hold Option (Alt) to turn snapping off for a drag.",
    default: settingDefault("scene.snapGrid"),
    useValue: () => useSetting("scene.snapGrid"),
    set: flag("scene.snapGrid"),
  },
  {
    id: "scene.snapStep",
    category: "Scene",
    title: "Grid Size",
    description:
      "How far apart the snapping steps are, in game pixels. Holding Command (Ctrl) while dragging moves by this much too.",
    default: String(settingDefault("scene.snapStep")),
    useValue: () => String(useSetting("scene.snapStep")),
    set: onlyString((text) => {
      const step = Number(text);
      if (SETTING_DEFS["scene.snapStep"].check(step)) setSetting("scene.snapStep", step);
    }),
    control: SnapStepControl,
  },
  {
    id: "scene.snapNodes",
    category: "Scene",
    title: "Snap to Nodes",
    description:
      "A node you move lines up with the edges and middles of the nodes around it. Hold Option (Alt) to turn snapping off for a drag.",
    default: settingDefault("scene.snapNodes"),
    useValue: () => useSetting("scene.snapNodes"),
    set: flag("scene.snapNodes"),
  },
  {
    id: "files.autoSave",
    category: "Files",
    title: "Auto Save",
    description:
      "When changes are written to the project's file. Applies to projects already saved to a file.",
    default: settingDefault("files.autoSave"),
    choices: [
      { value: "off", label: "Never" },
      { value: "delay", label: "After 1 second" },
      { value: "30s", label: "Every 30 seconds" },
      { value: "1m", label: "Every minute" },
      { value: "5m", label: "Every 5 minutes" },
    ],
    useValue: () => useSetting("files.autoSave"),
    set: guarded(SETTING_DEFS["files.autoSave"].check, (v) => setSetting("files.autoSave", v)),
  },
  {
    id: "files.unsaved",
    category: "Files",
    title: "Show as Unsaved",
    description:
      "Which changes to a script put a dot on its tab and ask to be saved. Moved blocks are kept either way.",
    default: settingDefault("files.unsaved"),
    choices: [
      { value: "code", label: "Code only" },
      { value: "positions", label: "Code and block positions" },
    ],
    useValue: () => useSetting("files.unsaved"),
    set: guarded(SETTING_DEFS["files.unsaved"].check, (v) => setSetting("files.unsaved", v)),
  },
  {
    id: "files.showHidden",
    category: "Files",
    title: "Show Hidden Files",
    description:
      "Shows the project's settings files in the Files tree: sprocket.json, which holds the project's settings, and bases, the scripts that run on every node of a type.",
    default: settingDefault("files.showHidden"),
    useValue: () => useSetting("files.showHidden"),
    set: flag("files.showHidden"),
  },
  {
    id: "files.showBackpack",
    category: "Files",
    title: "Show Backpack in Assets",
    description: "The Backpack folder at the top level of Assets.",
    default: settingDefault("files.showBackpack"),
    useValue: () => useSetting("files.showBackpack"),
    set: flag("files.showBackpack"),
  },
  {
    id: "explorer.lines",
    category: "Explorer",
    title: "Tree Lines",
    description: "The lines in the Explorer that show which rows are inside which.",
    default: settingDefault("explorer.lines"),
    choices: [
      { value: "selected", label: "For the selection" },
      { value: "all", label: "Always" },
      { value: "off", label: "Never" },
    ],
    useValue: () => useSetting("explorer.lines"),
    set: guarded(SETTING_DEFS["explorer.lines"].check, (v) => setSetting("explorer.lines", v)),
  },
  {
    id: "explorer.showClones",
    category: "Explorer",
    title: "Show Clones",
    description: "List the clones and spawned nodes a running project makes with the other nodes.",
    default: settingDefault("explorer.showClones"),
    useValue: () => useSetting("explorer.showClones"),
    set: flag("explorer.showClones"),
  },
  {
    id: "explorer.showLayers",
    category: "Explorer",
    title: "Show Layer Names",
    description: "The layer a node draws on, after its name.",
    default: settingDefault("explorer.showLayers"),
    useValue: () => useSetting("explorer.showLayers"),
    set: flag("explorer.showLayers"),
  },
  {
    id: "explorer.doubleClick",
    category: "Explorer",
    title: "Double-Click a Node",
    description:
      "Open shows a sprite's image, an animation, a prefab, or a subscene where it's edited, and renames a node that has nothing to open. Open Images In and Open Animations In say where those two open.",
    default: settingDefault("explorer.doubleClick"),
    choices: [
      { value: "open", label: "Open" },
      { value: "rename", label: "Rename" },
    ],
    useValue: () => useSetting("explorer.doubleClick"),
    set: guarded(SETTING_DEFS["explorer.doubleClick"].check, (v) =>
      setSetting("explorer.doubleClick", v),
    ),
  },
  {
    id: "editor.enterKey",
    category: "Explorer",
    title: "Enter Key",
    description:
      "What Enter does to the selected node or file. Automatic renames it on a Mac, and opens it on Windows and Linux. F2 always renames.",
    default: settingDefault("editor.enterKey"),
    choices: [
      { value: "auto", label: "Automatic" },
      { value: "rename", label: "Rename" },
      { value: "open", label: "Open" },
    ],
    useValue: () => useSetting("editor.enterKey"),
    set: guarded(SETTING_DEFS["editor.enterKey"].check, (v) => setSetting("editor.enterKey", v)),
  },
  {
    id: "files.newScripts",
    category: "Files",
    title: "New Scripts Open As",
    description:
      "What New Script makes: Blocks or Code (TypeScript). Either way, a script can be opened as the other later.",
    default: settingDefault("files.newScripts"),
    choices: [
      { value: "blocks", label: "Blocks" },
      { value: "code", label: "Code" },
    ],
    useValue: () => useSetting("files.newScripts"),
    set: guarded(SETTING_DEFS["files.newScripts"].check, (v) => setSetting("files.newScripts", v)),
  },
  {
    id: "files.openImages",
    category: "Files",
    title: "Open Images In",
    description: "Where an image, or a sprite with one, opens. Space previews a file either way.",
    default: settingDefault("files.openImages"),
    choices: [
      { value: "editor", label: "Sprite Editor" },
      { value: "preview", label: "Preview" },
    ],
    useValue: () => useSetting("files.openImages"),
    set: guarded(SETTING_DEFS["files.openImages"].check, (v) => setSetting("files.openImages", v)),
  },
  {
    id: "files.openAnimations",
    category: "Files",
    title: "Open Animations In",
    description: "Where a double-click on an Animation opens it.",
    default: settingDefault("files.openAnimations"),
    choices: [
      { value: "editor", label: "Animation" },
      { value: "preview", label: "Preview" },
    ],
    useValue: () => useSetting("files.openAnimations"),
    set: guarded(SETTING_DEFS["files.openAnimations"].check, (v) =>
      setSetting("files.openAnimations", v),
    ),
  },
  {
    id: "run.onStop",
    category: "Run",
    title: "When the Game Stops",
    description:
      "What happens to changes you made to the project while it was playing: always ask, keep them, or put everything back to how it was at Run. Apps run the whole time they're open, so they always keep them.",
    default: settingDefault("run.onStop"),
    choices: [
      { value: "ask", label: "Always ask" },
      { value: "keep", label: "Keep Changes" },
      { value: "discard", label: "Discard Changes" },
    ],
    useValue: () => useSetting("run.onStop"),
    set: guarded(SETTING_DEFS["run.onStop"].check, (v) => setSetting("run.onStop", v)),
  },
  {
    id: "run.openPreview",
    category: "Run",
    title: "Open Game on Run",
    description:
      "Run opens Game if it's closed. Apps start on their own and leave App where it is.",
    default: settingDefault("run.openPreview"),
    useValue: () => useSetting("run.openPreview"),
    set: flag("run.openPreview"),
  },
  {
    id: "run.showFps",
    category: "Run",
    title: "Show FPS",
    description:
      "While a game runs, show frames per second, the slowest frame and the slowest game step.",
    default: settingDefault("run.showFps"),
    useValue: () => useSetting("run.showFps"),
    set: flag("run.showFps"),
  },
  {
    id: "run.safetyLimits",
    category: "Run",
    title: "Stop Runaway Scripts",
    description:
      "Stop a script that runs 100,000 steps without pausing or nests 500 calls deep, allow at most 300 clones and 100 sounds, and pause when a frame takes seconds. Turned off, a loop that never pauses freezes Sprocket until you reload. Takes effect on the next Run.",
    default: settingDefault("run.safetyLimits"),
    useValue: () => useSetting("run.safetyLimits"),
    set: flag("run.safetyLimits"),
  },
  {
    id: "editor.confirmDelete",
    category: "Editor",
    title: "Confirm Before Deleting",
    description:
      "Ask before deleting scenes, files, and folders. Undo brings them back either way.",
    default: settingDefault("editor.confirmDelete"),
    useValue: () => useSetting("editor.confirmDelete"),
    set: flag("editor.confirmDelete"),
  },
  {
    id: "editor.showWelcome",
    category: "Editor",
    title: "Show Welcome",
    description: "Open the Welcome tab in a project with no scenes or files.",
    default: settingDefault("editor.showWelcome"),
    useValue: () => useSetting("editor.showWelcome"),
    set: flag("editor.showWelcome"),
  },
  {
    id: "editor.keepStudioTabs",
    category: "Editor",
    title: "Keep Studio Tabs Open",
    description:
      "Settings and extension tabs stay open when you open another project. Off, each project opens with only its own tabs.",
    default: settingDefault("editor.keepStudioTabs"),
    useValue: () => useSetting("editor.keepStudioTabs"),
    set: flag("editor.keepStudioTabs"),
  },
  {
    id: "editor.splitViews",
    category: "Editor",
    title: "Always Separate Scene and Game",
    description:
      "Edit in a Scene tab and play in a Game tab (App in an app), like Godot and Unity. Off, one view shows the published screen and edits when you pick a node. Its Split button separates them until you merge them.",
    default: settingDefault("editor.splitViews"),
    useValue: () => useSetting("editor.splitViews"),
    set: flag("editor.splitViews"),
  },
  {
    id: "scene.pickOpens",
    category: "Scene",
    title: "Picking a Node Opens",
    description: "What shows a node that you pick in the running app or game.",
    default: settingDefault("scene.pickOpens"),
    choices: [
      { value: "both", label: "Explorer and Inspector" },
      { value: "explorer", label: "Explorer" },
      { value: "inspector", label: "Inspector" },
      { value: "none", label: "Nothing" },
    ],
    useValue: () => useSetting("scene.pickOpens"),
    set: guarded(SETTING_DEFS["scene.pickOpens"].check, (v) => setSetting("scene.pickOpens", v)),
  },
  {
    id: "scene.showGrid",
    category: "Scene",
    title: "Show Grid",
    description: "The dotted grid behind the nodes while editing.",
    default: settingDefault("scene.showGrid"),
    useValue: () => useSetting("scene.showGrid"),
    set: flag("scene.showGrid"),
  },
  {
    id: "scene.opaqueHidden",
    category: "Scene",
    title: "Opaque Hidden Nodes",
    description:
      "Draw hidden nodes at full opacity while editing, with a small hidden marker in their corner. Off draws them faded.",
    default: settingDefault("scene.opaqueHidden"),
    useValue: () => useSetting("scene.opaqueHidden"),
    set: flag("scene.opaqueHidden"),
  },
  {
    id: "paint.showLayers",
    category: "Appearance",
    title: "Show Layers in the Sprite Editor",
    description: "The list of shapes and layers beside the picture in the Sprite Editor.",
    default: settingDefault("paint.showLayers"),
    useValue: () => useSetting("paint.showLayers"),
    set: flag("paint.showLayers"),
  },
  {
    id: "browser.preventShortcuts",
    category: "Editor",
    title: "Prevent Accidental Shortcuts",
    description:
      "Blocks shortcuts that leave your work by accident: Back and Forward, Reload (Command-R, Ctrl-R, F5), and in the desktop app Close Window (Command-W, Ctrl-W) when no tab is open. With unsaved changes, closing, quitting and reloading always ask first.",
    default: settingDefault("browser.preventShortcuts"),
    useValue: () => useSetting("browser.preventShortcuts"),
    set: flag("browser.preventShortcuts"),
  },
  ...(isDesktop()
    ? []
    : ([
        {
          id: "browser.preventZoom",
          category: "Editor",
          title: "Prevent Page Zoom on Mobile",
          description:
            "Which touches can't zoom the page on a phone or tablet. Input Focus is tapping into a field or opening a menu, and on Android it stops pinching too. The Scene panel and other canvases still zoom with a pinch.",
          default: JSON.stringify(settingDefault("browser.preventZoom")),
          useValue: () => JSON.stringify(useSetting("browser.preventZoom")),
          set: onlyString((text) => {
            const value: unknown = JSON.parse(text);
            if (SETTING_DEFS["browser.preventZoom"].check(value))
              setSetting("browser.preventZoom", value);
          }),
          control: checkboxesControl("browser.preventZoom", [
            { key: "doubleTap", label: "Double-Tap" },
            { key: "inputFocus", label: "Input Focus" },
            { key: "pinch", label: "Pinch" },
          ]),
        },
        {
          id: "browser.confirmClose",
          category: "Editor",
          title: "Ask Before Closing the Window",
          description:
            "While a project is open, your browser asks before closing or reloading its tab, so Command-W or Ctrl-W can't close it by accident. Close a tab in Sprocket with Option-W or Alt-W.",
          default: settingDefault("browser.confirmClose"),
          useValue: () => useSetting("browser.confirmClose"),
          set: flag("browser.confirmClose"),
        },
      ] satisfies Setting[])),
  {
    id: "notifications.popups",
    category: "Notifications",
    title: "Show Pop-ups",
    description:
      "New notifications pop up above the status bar for a few seconds before moving to the notification tray. Errors and ones with actions stay until you handle them.",
    default: settingDefault("notifications.popups"),
    useValue: () => useSetting("notifications.popups"),
    set: flag("notifications.popups"),
  },
  {
    id: "account.syncSettings",
    category: "Account",
    title: "Sync Settings",
    description:
      "While you're signed in, your settings, themes, and keyboard shortcuts follow your account to every device you sign in on.",
    default: settingDefault("account.syncSettings"),
    useValue: () => useSetting("account.syncSettings"),
    set: flag("account.syncSettings"),
    control: SyncStatusControl,
  },
  {
    id: "cloud.upload",
    category: "Account",
    title: "Upload Projects to Sprocket Cloud",
    description:
      "Automatically uploads a project each time you save it while you're signed in. Manually asks the first time you save a project. After you upload it, Save keeps the cloud copy up to date.",
    default: settingDefault("cloud.upload"),
    choices: [
      { value: "auto", label: "Automatically" },
      { value: "manual", label: "Manually" },
    ],
    useValue: () => useSetting("cloud.upload"),
    set: guarded(SETTING_DEFS["cloud.upload"].check, (v) => setSetting("cloud.upload", v)),
  },
  {
    id: "appearance.theme",
    category: "Appearance",
    title: "Theme",
    description:
      "Light or dark, the color theme for each, block colors, and whether the scene and image previews follow it.",
    default: JSON.stringify(THEME_DEFAULTS),
    useValue: () => JSON.stringify(useThemeSetting()),
    set: onlyString((text) => setThemeSetting(JSON.parse(text))),
    control: ThemeSettingControl,
  },
  {
    id: "appearance.accent",
    category: "Appearance",
    title: "Accent Color",
    description:
      "The color of main buttons, focus outlines, selections, and default icons. Multicolor uses each theme's own colors, and High Contrast themes keep theirs.",
    default: settingDefault("appearance.accent"),
    useValue: () => useSetting("appearance.accent"),
    set: guarded(SETTING_DEFS["appearance.accent"].check, (v) =>
      setSetting("appearance.accent", v),
    ),
    control: AccentControl,
  },
  {
    id: "appearance.customThemes",
    category: "Appearance",
    title: "Custom Themes",
    description:
      "Start from a color theme or block colors to change its colors. WARNING: currently this feature doesn't have the best UI. Sorry about that! It's on our to-do list.",
    default: "",
    useValue: () => "",
    set: () => {},
    control: CustomThemesControl,
  },
  {
    id: "appearance.titleBar",
    category: "Appearance",
    title: "Show Title Bar",
    description:
      "The menus, the command center, and the Run button. Commands and shortcuts work without it.",
    default: settingDefault("appearance.titleBar"),
    useValue: () => useSetting("appearance.titleBar"),
    set: flag("appearance.titleBar"),
  },
  {
    id: "appearance.activityBar",
    category: "Appearance",
    title: "Show Activity Bar",
    description:
      "The buttons that switch the side bar between Explorer, Search, and the other views.",
    default: settingDefault("appearance.activityBar"),
    useValue: () => useSetting("appearance.activityBar"),
    set: flag("appearance.activityBar"),
  },
  {
    id: "appearance.statusBar",
    category: "Appearance",
    title: "Show Status Bar",
    description: "Problems, the branch, and notifications, along the bottom.",
    default: settingDefault("appearance.statusBar"),
    useValue: () => useSetting("appearance.statusBar"),
    set: flag("appearance.statusBar"),
  },
  ...(isDesktop()
    ? ([
        {
          id: "appearance.uiScale",
          category: "Appearance",
          title: "Interface Size",
          description: "Zooms the whole studio.",
          default: settingDefault("appearance.uiScale"),
          choices: [
            { value: "90", label: "Small (90%)" },
            { value: "100", label: "Default (100%)" },
            { value: "110", label: "Large (110%)" },
            { value: "125", label: "Larger (125%)" },
            { value: "150", label: "Largest (150%)" },
          ],
          useValue: () => useSetting("appearance.uiScale"),
          set: guarded(SETTING_DEFS["appearance.uiScale"].check, (v) =>
            setSetting("appearance.uiScale", v),
          ),
        },
        {
          id: "desktop.nativeContextMenus",
          category: "Appearance",
          title: "Native Context Menus",
          description:
            "Right-click menus use your system's menus. Menus with rows that aren't plain items still use Sprocket's.",
          default: settingDefault("desktop.nativeContextMenus"),
          useValue: () => useSetting("desktop.nativeContextMenus"),
          set: flag("desktop.nativeContextMenus"),
        },
        {
          id: "desktop.nativeSelects",
          category: "Appearance",
          title: "Native Selects",
          description:
            "Dropdowns that pick one of a few options, like the ones in Settings, use your system's menus. Dropdowns with search stay as they are.",
          default: settingDefault("desktop.nativeSelects"),
          useValue: () => useSetting("desktop.nativeSelects"),
          set: flag("desktop.nativeSelects"),
        },
      ] satisfies Setting[])
    : []),
  {
    id: "accessibility.reduceMotion",
    category: "Accessibility",
    title: "Reduce motion",
    description: "Changes happen instantly, without fades or animations.",
    default: settingDefault("accessibility.reduceMotion"),
    useValue: useReduceMotion,
    set: onlyBoolean(setReduceMotion),
  },
  {
    id: "accessibility.forceMotion",
    category: "Accessibility",
    title: "Always animate",
    description:
      "Animates even when your device is set to reduce motion. Reduce motion above still turns animations off.",
    default: settingDefault("accessibility.forceMotion"),
    useValue: () => useSetting("accessibility.forceMotion"),
    set: flag("accessibility.forceMotion"),
  },
  {
    id: "accessibility.highContrast",
    category: "Accessibility",
    title: "High contrast",
    description:
      "Uses the High Contrast Light and High Contrast Dark themes, and draws blocks with strong edges and high-contrast text and fills.",
    default: false,
    useValue: useHighContrast,
    set: onlyBoolean(setHighContrast),
  },
  {
    id: "accessibility.instantHighlights",
    category: "Accessibility",
    title: "Instant highlights",
    description:
      "Hover, focus and pressed highlights show at once instead of transitioning in. Menus and panels still animate.",
    default: settingDefault("accessibility.instantHighlights"),
    useValue: () => useSetting("accessibility.instantHighlights"),
    set: flag("accessibility.instantHighlights"),
  },
  {
    id: "extensions.allowOutside",
    category: "Danger Zone",
    title: "Allow Outside Extensions",
    description:
      "Import extensions from any URL. Sprocket hasn't checked them, and anything you allow, they can misuse.",
    default: settingDefault("extensions.allowOutside"),
    confirm: {
      title: "Allow outside extensions?",
      description:
        "Sprocket hasn't checked extensions from other sites. Only import ones from people you trust.",
      action: "Allow",
    },
    useValue: () => useSetting("extensions.allowOutside"),
    set: flag("extensions.allowOutside"),
  },
];

export function matches(setting: Setting, query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text = [setting.id, setting.category, setting.title, setting.description]
    .join(" ")
    .toLowerCase();
  return words.every((word) => text.includes(word));
}
