import {
  RiArrowDownLine,
  RiArrowGoForwardLine,
  RiArrowUpLine,
  RiBug2Line,
  RiMessage2Line,
  RiPauseLine,
  RiPlayLine,
  RiRecordCircleLine,
} from "@remixicon/react";
import {
  getPaused,
  pauseAll,
  resume,
  stepInto,
  stepOut,
  stepOver,
} from "../../editor/scene/debugger.ts";
import type { Command } from "../../editor/shell/commands.ts";
import { showPanel } from "../../editor/shell/dock/dock.ts";
import {
  editingCondition,
  editLog,
  onEditCondition,
  toggleBreakpoint,
} from "../../project/breakpoints.ts";
import { store } from "../../project/store.ts";

const stopRevealing = onEditCondition(() => {
  if (editingCondition()) showPanel("debugger");
});
import.meta.hot?.dispose(stopRevealing);

/** What the Devtools extension adds for debugging. */
export const DEBUG_COMMANDS: Command[] = [
  {
    id: "debug.continue",
    title: "Debug: Continue",
    group: "Run",
    icon: RiPlayLine,
    hotkeys: ["F8"],
    when: () => !!getPaused(),
    run: resume,
  },
  {
    id: "debug.stepOver",
    title: "Debug: Step Over",
    group: "Run",
    icon: RiArrowGoForwardLine,
    hotkeys: ["F10"],
    when: () => !!getPaused(),
    run: stepOver,
  },
  {
    id: "debug.stepInto",
    title: "Debug: Step Into",
    group: "Run",
    icon: RiArrowDownLine,
    hotkeys: ["F11"],
    when: () => !!getPaused(),
    run: stepInto,
  },
  {
    id: "debug.stepOut",
    title: "Debug: Step Out",
    group: "Run",
    icon: RiArrowUpLine,
    hotkeys: ["Shift+F11"],
    when: () => !!getPaused(),
    run: stepOut,
  },
  {
    id: "debug.pause",
    title: "Debug: Pause",
    group: "Run",
    icon: RiPauseLine,
    when: () => store.state.running && !getPaused(),
    run: pauseAll,
  },
  {
    id: "debug.toggleBreakpoint",
    title: "Debug: Toggle Breakpoint",
    group: "Run",
    icon: RiRecordCircleLine,
    hotkeys: ["F9"],
    when: () => !!store.state.selectedBlock,
    run: () => {
      const at = store.state.selectedBlock;
      if (at) toggleBreakpoint(at.scriptId, at.blockId);
    },
  },
  {
    id: "debug.logpoint",
    title: "Debug: Add or Edit Logpoint…",
    group: "Run",
    icon: RiMessage2Line,
    keywords: "print log without stopping",
    when: () => !!store.state.selectedBlock,
    disabledWhy: () => "No block selected",
    run: () => {
      const at = store.state.selectedBlock;
      if (at) editLog(at.scriptId, at.blockId);
    },
  },
  {
    id: "debug.show",
    title: "Debugger",
    group: "View",
    icon: RiBug2Line,
    run: () => showPanel("debugger"),
  },
];
