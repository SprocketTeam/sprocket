import { findBlock, type BlockIcon } from "@sprocket/lang";
import * as Blockly from "blockly/core";
import { kept } from "../hot.ts";
import { getSetting, onSettingsChange } from "../settings.ts";
import { FieldIcon } from "./icons.ts";
import { callCategory, type Category } from "./palette.ts";
import { HOLE, MISSING, PARAM, parseExtensionType } from "./serialize.ts";

const CATEGORY_ICONS: Record<Category, BlockIcon> = {
  event: "bolt",
  control: "repeat",
  looks: "eye",
  sound: "sound",
  operator: "calculator",
  variable: "tag",
  list: "list",
  function: "function",
  node: "node",
  extension: "puzzle",
  comment: "comment",
};

const TYPE_ICONS: Record<string, BlockIcon> = {
  [PARAM]: "tag",
  [MISSING.hat]: "warning",
  [MISSING.statement]: "warning",
  [MISSING.value]: "warning",
  sp_when_started: "flag",
  sp_when_key: "keyboard",
  sp_when_frame: "film",
  sp_when_subscene_starts: "pages",
  sp_when_cloned: "copy",
  sp_when_signal: "broadcast",
  sp_when_copy_signal: "broadcast",
  sp_set: "edit",
  sp_set_field: "edit",
  sp_set_index: "edit",
  sp_set_prop: "edit",
  sp_set_static: "edit",
  sp_tween: "speed",
  sp_tween_wait: "speed",
  sp_change_scene: "scene",
  sp_change_scene_with: "scene",
  sp_next_subscene: "next",
  sp_restart_subscene: "restart",
  sp_switch_subscene: "pages",
  sp_switch_subscene_with: "pages",
  sp_stop_sound: "mute",
  sp_spawn: "add",
  sp_spawn_in: "add",
  sp_clone: "copy",
  sp_delete_clone: "delete",
  sp_is_a: "question",
  sp_if: "branch",
  sp_conditional: "branch",
  sp_forever: "infinity",
  sp_break: "stop",
  sp_continue: "next",
  sp_return: "return",
  sp_boolean: "toggle",
  sp_record: "braces",
  sp_field: "tag",
  sp_class: "shapes",
  sp_class_field: "tag",
  sp_constructor: "hammer",
  sp_super: "hammer",
  sp_this: "focus",
  sp_parent: "focus",
  sp_new: "add",
};

// Built-in functions, by name, for call blocks.
const CALL_ICONS: Record<string, BlockIcon> = {
  print: "terminal",
  wait: "hourglass",
  toText: "text",
  toNumber: "hash",
  toBoolean: "toggle",
  random: "dice",
  keyDown: "keyboard",
  keyPressTime: "timer",
  screenWidth: "aspect",
  screenHeight: "aspect",
  hideCursor: "cursor",
  showCursor: "cursor",
  setCursor: "cursor",
  setCursorImage: "cursor",
  copyText: "clipboard",
  confirm: "question",
  ask: "text",
  linkValue: "link",
  projectLink: "link",
  linkWith: "link",
  hasUrlParam: "link",
  urlParamNames: "link",
  setUrlParam: "link",
  deleteUrlParam: "link",
  nextFrame: "film",
  clock: "timer",
  indexOf: "search",
  joinItems: "text",
  splitText: "text",
  upperCase: "text",
  lowerCase: "text",
  trimText: "text",
  sliceText: "text",
  replaceText: "text",
  sceneName: "scene",
  subsceneNumber: "pages",
  subsceneCount: "pages",
  subsceneName: "pages",
  pauseGame: "pause",
  resumeGame: "play",
  gamePaused: "pause",
  hitStop: "pause",
  soundTime: "timer",
  stopAllSounds: "mute",
  muteBus: "mute",
  busMuted: "mute",
  widthOf: "ruler",
  heightOf: "ruler",
  length: "ruler",
  push: "add",
  removeAt: "delete",
  contains: "search",
  storageGet: "database",
  storagePut: "database",
  storageDelete: "database",
  storageHas: "database",
  storageKeys: "database",
};

const CALLS = new Set(["sp_call", "sp_call_statement"]);

/** The icon a block starts with when Show Icons on All Blocks is on. Literals and slots have none. */
export function blockIcon(block: Blockly.Block): BlockIcon | undefined {
  if (block.isShadow() || block.type === HOLE) return undefined;
  const ext = parseExtensionType(block.type);
  if (ext) return findBlock(ext.extension, ext.block)?.block.icon ?? "puzzle";
  if (CALLS.has(block.type)) {
    const name: unknown = Reflect.get(block, "extra")?.name;
    if (typeof name === "string") return CALL_ICONS[name] ?? CATEGORY_ICONS[callCategory(name)];
  }
  const icon = TYPE_ICONS[block.type];
  if (icon) return icon;
  const style = block.getStyleName();
  if (style.endsWith("_literal") || style.endsWith("_slot")) return undefined;
  return CATEGORY_ICONS[style as Category] ?? "puzzle";
}

const starts = kept(import.meta.hot, "starts", () => new WeakSet<Blockly.Field>());

export const isStartIcon = (field: Blockly.Field) => starts.has(field);

/** Puts the block's icon first on it, or takes it away; the renderer calls this before measuring. */
export function syncBlockIcon(block: Blockly.BlockSvg) {
  const first = block.inputList[0];
  // Saved variables already start with their own icon.
  const icon =
    first && getSetting("blocks.showIcons") && !block.getField("SAVED")
      ? blockIcon(block)
      : undefined;
  let current = false;
  for (const input of block.inputList)
    for (const field of input.fieldRow.filter(isStartIcon)) {
      if (
        !current &&
        input === first &&
        first.fieldRow[0] === field &&
        field.getValue() === `icon:${icon}`
      ) {
        current = true;
        continue;
      }
      input.fieldRow.splice(input.fieldRow.indexOf(field), 1);
      field.dispose();
    }
  if (current || !icon || !first) return;
  const field = new FieldIcon(icon, 14, "");
  starts.add(field);
  field.setSourceBlock(block);
  first.fieldRow.unshift(field);
  field.init();
}

const state = kept(import.meta.hot, "state", () => ({ watching: false }));
let stop: (() => void) | undefined;

/** Draws every block again when the setting changes. */
export function watchBlockIcons() {
  state.watching = true;
  stop?.();
  let shown = getSetting("blocks.showIcons");
  stop = onSettingsChange(() => {
    if (shown === getSetting("blocks.showIcons")) return;
    shown = getSetting("blocks.showIcons");
    for (const workspace of Blockly.common.getAllWorkspaces())
      if (workspace instanceof Blockly.WorkspaceSvg)
        for (const block of workspace.getAllBlocks(false)) void block.queueRender();
  });
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => stop?.());
  if (state.watching) watchBlockIcons();
}
