import {
  RiCheckboxMultipleLine,
  RiClipboardLine,
  RiDeleteBinLine,
  RiExpandWidthLine,
  RiFileCopy2Line,
  RiFileCopyLine,
  RiFlagLine,
  RiPlayLine,
  RiScissorsCutLine,
  RiSkipBackLine,
  RiSkipForwardLine,
  RiSpace,
} from "@remixicon/react";
import { store } from "../../../project/store.ts";
import type { Command } from "../../shell/commands.ts";
import { activeTimeline, timelineClipboard } from "./session.ts";

const shown = () => !!activeTimeline.get();
const picked = () => !!activeTimeline.get()?.hasPicked();
const nothingPicked = () => (shown() && !picked() ? "Nothing is selected." : undefined);

export const canPasteItems = () =>
  shown() && timelineClipboard.get()?.workspace === store.state.workspace;

// The timeline handles these keys itself, only while it's in use, so they're shown but not bound.
export const ANIMATION_COMMANDS = [
  {
    id: "animation.play",
    title: "Play or Pause Animation",
    group: "Edit",
    icon: RiPlayLine,
    keys: "Space",
    when: shown,
    run: () => activeTimeline.get()?.play(),
  },
  {
    id: "animation.toStart",
    title: "Go to Start of Animation",
    group: "Edit",
    icon: RiSkipBackLine,
    keys: "Home",
    when: shown,
    run: () => activeTimeline.get()?.toStart(),
  },
  {
    id: "animation.toEnd",
    title: "Go to End of Animation",
    group: "Edit",
    icon: RiSkipForwardLine,
    keys: "End",
    when: shown,
    run: () => activeTimeline.get()?.toEnd(),
  },
  {
    id: "animation.addEvent",
    title: "Add Animation Event",
    menuTitle: "Add Event",
    group: "Edit",
    icon: RiFlagLine,
    when: shown,
    run: () => activeTimeline.get()?.addEvent(),
  },
  {
    id: "animation.cut",
    title: "Cut Timeline Selection",
    menuTitle: "Cut",
    group: "Edit",
    icon: RiScissorsCutLine,
    keys: "Mod+X",
    when: picked,
    disabledWhy: nothingPicked,
    run: () => activeTimeline.get()?.cut(),
  },
  {
    id: "animation.copy",
    title: "Copy Timeline Selection",
    menuTitle: "Copy",
    group: "Edit",
    icon: RiFileCopyLine,
    keys: "Mod+C",
    when: picked,
    disabledWhy: nothingPicked,
    run: () => activeTimeline.get()?.copy(),
  },
  {
    id: "animation.paste",
    title: "Paste at Playhead",
    group: "Edit",
    icon: RiClipboardLine,
    keys: "Mod+V",
    when: canPasteItems,
    disabledWhy: () => (shown() ? "Nothing was copied from a timeline." : undefined),
    run: () => activeTimeline.get()?.paste(),
  },
  {
    id: "animation.duplicate",
    title: "Duplicate Timeline Selection",
    menuTitle: "Duplicate",
    group: "Edit",
    icon: RiFileCopy2Line,
    keys: "Mod+D",
    when: picked,
    disabledWhy: nothingPicked,
    run: () => activeTimeline.get()?.duplicate(),
  },
  {
    id: "animation.delete",
    title: "Delete Timeline Selection",
    menuTitle: "Delete",
    group: "Edit",
    icon: RiDeleteBinLine,
    keys: "Backspace",
    when: picked,
    disabledWhy: nothingPicked,
    run: () => activeTimeline.get()?.remove(),
  },
  {
    id: "animation.selectAll",
    title: "Select All on Timeline",
    menuTitle: "Select All",
    group: "Edit",
    icon: RiCheckboxMultipleLine,
    keys: "Mod+A",
    when: () => !!activeTimeline.get()?.hasItems(),
    run: () => activeTimeline.get()?.selectAll(),
  },
  {
    id: "animation.spaceEvenly",
    title: "Space Frames Evenly",
    group: "Edit",
    icon: RiSpace,
    when: () => (activeTimeline.get()?.frameCount() ?? 0) >= 2,
    run: () => activeTimeline.get()?.spaceEvenly(),
  },
  {
    id: "animation.zoomToFit",
    title: "Zoom Timeline to Fit",
    menuTitle: "Zoom to Fit",
    group: "View",
    icon: RiExpandWidthLine,
    keys: "Shift+1",
    when: shown,
    run: () => activeTimeline.get()?.zoomToFit(),
  },
] as const satisfies Command[];

export type AnimationCommandId = (typeof ANIMATION_COMMANDS)[number]["id"];
