// @vitest-environment jsdom
import * as Blockly from "blockly/core";
import { b, types } from "@sprocket/lang";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  onTestFinished,
  test,
  vi,
} from "vite-plus/test";
import { setEditorHooks, styleShadow, styleVariable } from "../src/blocks/definitions.ts";
import { disableLabel, disableTargets, toggleDisabled } from "../src/blocks/disable.ts";
import {
  deleteSelection,
  doomed,
  enableMultiSelect,
  keepsSelection,
  restoreSelection,
  selectedBlocks,
  toggleSelected,
} from "../src/blocks/selection.ts";
import { programToState } from "../src/blocks/serialize.ts";
import {
  activeWorkspace,
  grouped,
  inject,
  insert,
  scriptOfWorkspace,
  refocus,
  setOpener,
} from "../src/blocks/workspace.ts";
import { setSetting } from "../src/settings.ts";
import type { MenuOption } from "../src/blocks/patch.ts";

// What Blockly draws with that jsdom doesn't have.
beforeAll(() => {
  const box = () => ({ x: 0, y: 0, width: 10, height: 10 });
  Object.assign(SVGElement.prototype, {
    getBBox: box,
    getComputedTextLength: () => 10,
    getScreenCTM: () => null,
  });
  class Context {
    font = "";
    measureText = (text: string) => ({ width: text.length * 6 });
  }
  vi.stubGlobal("CanvasRenderingContext2D", Context);
  HTMLCanvasElement.prototype.getContext = (() => new Context()) as never;
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {} }));
  document.elementFromPoint = () => null;
  Element.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
});

const first = b.let("a", b.num(1));
const second = b.let("b", b.num(2));
const program = b.program({ scripts: [b.onStart([first, second])] });
// Blockly sends events after a drawn frame, so count frames: a fixed time runs out on a busy computer.
const flush = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise((done) => requestAnimationFrame(done));
    await new Promise((done) => setTimeout(done));
  }
};

let open: (() => void)[] = [];
function canvas() {
  const host = document.createElement("div");
  document.body.append(host);
  const workspace = inject(host, { size: "compact", theme: "dark" });
  const stops = [enableMultiSelect(workspace, () => {}), setOpener(workspace, () => {})];
  Blockly.serialization.workspaces.load(programToState(program), workspace);
  open.push(() => {
    for (const stop of stops) stop();
    workspace.dispose();
    host.remove();
  });
  return workspace;
}
const block = (workspace: Blockly.WorkspaceSvg, id: string) => workspace.getBlockById(id)!;
const focus = (node: Blockly.IFocusableNode) => Blockly.getFocusManager().focusNode(node);
const ids = (workspace: Blockly.WorkspaceSvg) => selectedBlocks(workspace).map((s) => s.id);
const lit = (workspace: Blockly.WorkspaceSvg, id: string) =>
  block(workspace, id).getSvgRoot().classList.contains("blocklySelected");
const key = (workspace: Blockly.WorkspaceSvg, keyCode: number) => {
  const event = new KeyboardEvent("keydown", { keyCode, bubbles: true, cancelable: true });
  Blockly.ShortcutRegistry.registry.onKeyDown(workspace, event);
};

let input: HTMLInputElement;
beforeEach(() => {
  input = document.createElement("input");
  document.body.append(input);
});
afterEach(() => {
  for (const close of open) close();
  open = [];
  input.remove();
});

describe("a selected block", () => {
  test("stays selected and lit while focus is in a panel", async () => {
    const workspace = canvas();
    focus(block(workspace, first.id));
    input.focus();
    await flush();
    expect(ids(workspace)).toEqual([first.id]);
    expect(lit(workspace, first.id)).toBe(true);
    expect(keepsSelection(workspace)).toBe(true);
    expect(activeWorkspace()).toBe(workspace);
    expect(disableTargets(selectedBlocks(workspace))).toHaveLength(1);
    // Focus itself is where the person put it, so its keys are too.
    expect(document.activeElement).toBe(input);
    expect(Blockly.getFocusManager().getFocusedNode()).toBeNull();
  });

  test("an event is turned off whole", () => {
    const workspace = canvas();
    const hat = block(workspace, first.id).getRootBlock();
    expect(hat.previousConnection).toBeNull();
    expect(disableTargets([hat])).toEqual([hat]);
  });

  test("gets focus back when the canvas does", async () => {
    const workspace = canvas();
    focus(block(workspace, first.id));
    input.focus();
    refocus(workspace);
    await flush();
    expect(Blockly.common.getSelected()).toBe(block(workspace, first.id));
    expect(ids(workspace)).toEqual([first.id]);
  });

  test("gives way to another one, and to Escape on the canvas", async () => {
    const workspace = canvas();
    focus(block(workspace, first.id));
    input.focus();
    focus(block(workspace, second.id));
    await flush();
    expect(ids(workspace)).toEqual([second.id]);
    expect(lit(workspace, first.id)).toBe(false);
    key(workspace, Blockly.utils.KeyCodes.ESC);
    await flush();
    expect(ids(workspace)).toEqual([]);
    expect(lit(workspace, second.id)).toBe(false);
  });

  test("outlasts the Escape that closes what's open", async () => {
    const workspace = canvas();
    focus(block(workspace, first.id));
    const visible = vi.spyOn(Blockly.WidgetDiv, "isVisible").mockReturnValue(true);
    key(workspace, Blockly.utils.KeyCodes.ESC);
    visible.mockRestore();
    expect(ids(workspace)).toEqual([first.id]);
  });

  test("a click on an empty spot deselects", async () => {
    const workspace = canvas();
    focus(block(workspace, first.id));
    input.focus();
    Blockly.Events.fire(
      new Blockly.Events.Click(null, workspace.id, Blockly.Events.ClickTarget.WORKSPACE),
    );
    await flush();
    expect(ids(workspace)).toEqual([]);
  });

  test("deleted from elsewhere, it says so", async () => {
    const workspace = canvas();
    const events: (string | null | undefined)[] = [];
    workspace.addChangeListener((e) => {
      if (e.type === Blockly.Events.SELECTED)
        events.push((e as Blockly.Events.Selected).newElementId);
    });
    focus(block(workspace, first.id));
    input.focus();
    await flush();
    block(workspace, first.id).dispose(true);
    await flush();
    expect(ids(workspace)).toEqual([]);
    expect(events.at(-1) ?? null).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  test("comes back after the canvas makes its blocks again, without taking focus", () => {
    const workspace = canvas();
    input.focus();
    restoreSelection(workspace, [first.id, "gone"]);
    expect(ids(workspace)).toEqual([first.id]);
    expect(document.activeElement).toBe(input);
  });
});

test("several blocks stay selected too, and Delete on the canvas takes them all", async () => {
  const workspace = canvas();
  focus(block(workspace, first.id));
  toggleSelected(block(workspace, second.id));
  input.focus();
  await flush();
  expect(ids(workspace).toSorted()).toEqual([first.id, second.id].toSorted());
  expect(lit(workspace, first.id) && lit(workspace, second.id)).toBe(true);
  refocus(workspace);
  key(workspace, Blockly.utils.KeyCodes.DELETE);
  expect(workspace.getBlockById(first.id)).toBeNull();
  expect(workspace.getBlockById(second.id)).toBeNull();
});

test("each canvas keeps its own, and commands go to the last one used", async () => {
  const one = canvas();
  const two = canvas();
  focus(block(one, first.id));
  focus(block(two, second.id));
  input.focus();
  await flush();
  expect(ids(one)).toEqual([first.id]);
  expect(ids(two)).toEqual([second.id]);
  expect(activeWorkspace()).toBe(two);
});

describe("inserting", () => {
  const state = () => {
    const manager = Blockly.getFocusManager();
    return {
      group: Blockly.Events.getGroup(),
      recordUndo: Blockly.Events.getRecordUndo(),
      enabled: Blockly.Events.isEnabled(),
      ephemeral: manager.ephemeralFocusTaken(),
    };
  };
  const at = new Blockly.utils.Coordinate(500, 500);
  const bad = { type: "sp_binary", inputs: { LEFT: { block: { type: "sp_let" } } } };

  test("a block that can't be made leaves the canvas as it was, and the next one works", async () => {
    const workspace = canvas();
    await flush();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const before = { ...state(), blocks: workspace.getAllBlocks(false).length };
    expect(insert(workspace, { kind: "top", at }, bad)).toBeNull();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
    expect({ ...state(), blocks: workspace.getAllBlocks(false).length }).toEqual(before);
    expect(workspace.isDragging()).toBe(false);
    expect(workspace.getGesture(new PointerEvent("pointermove"))).toBeNull();

    const seen = vi.fn();
    workspace.addChangeListener((e) => void (e.type === Blockly.Events.BLOCK_CREATE && seen()));
    expect(insert(workspace, { kind: "top", at }, { type: "sp_break" })).not.toBeNull();
    await flush();
    expect(seen).toHaveBeenCalledOnce();
    expect(Blockly.Events.getGroup()).toBe("");
  });

  test("a failed replacement keeps the old block", () => {
    const workspace = canvas();
    const holder = insert(
      workspace,
      { kind: "top", at },
      {
        type: "sp_unary",
        inputs: { OPERAND: { block: { type: "sp_var", id: "old", fields: { NAME: "a" } } } },
      },
    )!;
    const connection = holder.getInput("OPERAND")!.connection!;
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(insert(workspace, { kind: "connection", connection, replace: true }, bad)).toBeNull();
    expect(connection.targetBlock()?.id).toBe("old");
  });
});

test("Insert Block comes first in a variable's menu, in a group of its own", () => {
  const workspace = canvas();
  const item = (id: string) => ({ id, text: id, enabled: true }) as unknown as MenuOption;
  const options = () => [
    item("blockDuplicate"),
    { id: "sprocket_menu_structure", separator: true } as unknown as MenuOption,
    item("sprocket_add_below"),
    item("sprocket_disable"),
  ];
  const menu = (on: Blockly.Block) =>
    grouped(options(), on)!.map((o) =>
      "separator" in o && o.separator ? "-" : (o as { id: string }).id,
    );
  expect(menu(block(workspace, first.id))).toEqual([
    "sprocket_add_below",
    "-",
    "blockDuplicate",
    "-",
    "sprocket_disable",
  ]);
  const hat = workspace.getTopBlocks(true)[0]!;
  expect(menu(hat)[0]).toBe("blockDuplicate");
});

describe("a block made in the middle of a stack", () => {
  const stack = (workspace: Blockly.WorkspaceSvg) => {
    const names: string[] = [];
    for (let at = workspace.getTopBlocks(false)[0]!.getNextBlock(); at; at = at.getNextBlock())
      names.push(String(at.getFieldValue("NAME")));
    return names;
  };

  test("undoes and redoes without the blocks below it", async () => {
    const workspace = canvas();
    await flush();
    workspace.clearUndo();
    const connection = block(workspace, first.id).nextConnection!;
    const made = insert(
      workspace,
      { kind: "connection", connection },
      { type: "sp_let", id: "new", fields: { NAME: "new" }, extraState: {} },
      { focus: false },
    );
    await flush();
    expect(made?.id).toBe("new");
    expect(stack(workspace)).toEqual(["a", "new", "b"]);
    workspace.undo(false);
    await flush();
    expect(stack(workspace)).toEqual(["a", "b"]);
    workspace.undo(true);
    await flush();
    expect(stack(workspace)).toEqual(["a", "new", "b"]);
    expect(workspace.getTopBlocks(false)).toHaveLength(1);
  });

  test("shows as saved only while something saves it", async () => {
    const workspace = canvas();
    const use = insert(
      workspace,
      { kind: "top", at: new Blockly.utils.Coordinate(300, 0) },
      { type: "sp_var", fields: { NAME: "best" } },
      { focus: false },
    )!;
    setEditorHooks(workspace, {
      fillSlot: () => {},
      openDropdown: () => {},
      program: () => program,
      scene: () => ({ nodes: {} }),
    });
    const made = insert(
      workspace,
      { kind: "top", at: new Blockly.utils.Coordinate(300, 200) },
      { type: "sp_global", fields: { NAME: "best" }, extraState: { saved: true } },
      { focus: false },
    )!;
    styleVariable(use);
    expect(use.getField("SAVED")).not.toBeNull();
    made.dispose(false);
    styleVariable(use);
    expect(use.getField("SAVED")).toBeNull();
  });
});

vi.stubGlobal("matchMedia", () => new EventTarget());
await import("../src/extensions/devtools/blockMenu.ts");

test("a block's menu has editing first, then its symbol and code, then structure", () => {
  const items = Blockly.ContextMenuRegistry.registry;
  const weight = (id: string) => items.getItem(id)!.weight;
  canvas();
  const order = [
    "blockDuplicate",
    "blockComment",
    "blockDelete",
    "sprocket_menu_symbol",
    "sprocket_edit_variable",
    "sprocket_rename_symbol",
    "sprocket_references",
    "sprocket_view_in",
    "sprocket_menu_structure",
    "sprocket_add_below",
    "sprocket_menu_debug",
    "sprocket_breakpoint",
  ];
  expect(order.toSorted((a, b) => weight(a) - weight(b))).toEqual(order);
});

test("the Devtools extension adds debugging to a block's menu", () => {
  const workspace = canvas();
  scriptOfWorkspace.set(workspace, "script");
  const text = (id: string) => {
    const item = Blockly.ContextMenuRegistry.registry.getItem(id)!;
    const show = item.displayText as (scope: { block: Blockly.BlockSvg }) => string;
    return show({ block: block(workspace, first.id) });
  };
  expect(text("sprocket_breakpoint")).toBe("Debug: Add Breakpoint");
  expect(text("sprocket_breakpoint_condition")).toBe("Debug: Add Conditional Breakpoint…");
  expect(text("sprocket_logpoint")).toBe("Debug: Add Logpoint…");
  expect(text("sprocket_watch")).toBe("Debug: Watch");
});

test("a parameter keeps its block's color when slots are restyled", () => {
  const workspace = canvas();
  const state = programToState(
    b.program({ functions: [b.fn("put", { amount: types.number }, types.void, [])] }),
  );
  Blockly.serialization.workspaces.load(state, workspace);
  const [param] = workspace.getBlocksByType("sp_param", false) as Blockly.BlockSvg[];
  styleShadow(param!);
  expect(param!.getStyleName()).toBe("function");
});

test("enabling a block in a disabled event enables the event, and leaves the others off", () => {
  const workspace = canvas();
  const hat = block(workspace, first.id).getRootBlock() as Blockly.BlockSvg;
  const off = () =>
    [hat, block(workspace, first.id), block(workspace, second.id)].map((each) => !each.isEnabled());
  toggleDisabled([hat]);
  expect(off()).toEqual([true, false, false]);
  expect(disableLabel([block(workspace, second.id)])).toBe("Enable Block");
  toggleDisabled([block(workspace, second.id)]);
  expect(off()).toEqual([false, true, false]);
});

describe("deleting", () => {
  const typed = b.let("a", b.op(b.num(1), "*", b.op(b.num(2), "+", b.num(3))));
  const nested = b.program({ scripts: [b.onStart([typed, b.let("c", b.num(4))])] });
  const load = () => {
    const workspace = canvas();
    workspace.clear();
    Blockly.serialization.workspaces.load(programToState(nested), workspace);
    return workspace;
  };
  const inside = (workspace: Blockly.WorkspaceSvg) =>
    block(workspace, typed.id).getInputTargetBlock("VALUE") as Blockly.BlockSvg;

  test("leaves a block taken out of the selection", async () => {
    const workspace = load();
    const value = inside(workspace);
    for (const picked of [block(workspace, typed.id), value]) toggleSelected(picked);
    toggleSelected(value);
    expect(doomed(new Set([block(workspace, typed.id)]))).toBe(1);
    deleteSelection(workspace);
    await flush();
    expect(workspace.getBlockById(typed.id)).toBeNull();
    expect(value.isDisposed()).toBe(false);
    expect(value.getParent()).toBeNull();
  });

  test("one block takes its values along, unless the setting says not to", async () => {
    const all = load();
    deleteSelection(all, new Set([block(all, typed.id)]));
    await flush();
    expect(all.getBlocksByType("sp_binary", false)).toHaveLength(0);
    setSetting("blocks.deleteValues", false);
    onTestFinished(() => setSetting("blocks.deleteValues", true));
    const kept = load();
    deleteSelection(kept, new Set([block(kept, typed.id)]));
    await flush();
    expect(kept.getBlocksByType("sp_binary", false)).toHaveLength(2);
    expect(kept.getBlockById(typed.id)).toBeNull();
  });
});
