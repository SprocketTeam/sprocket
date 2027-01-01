import { printExpression } from "@sprocket/lang";
import * as Blockly from "blockly/core";
import { readExpr, type BlockState } from "../../blocks/serialize.ts";
import { belongs, breakable, menuReasons, scriptOfWorkspace } from "../../blocks/workspace.ts";
import { showPanel } from "../../editor/shell/dock/dock.ts";
import { hasDebugger } from "../../editor/shell/workspaces.ts";
import {
  conditionOf,
  editCondition,
  editLog,
  getWatched,
  hasBreakpoint,
  logOf,
  setWatched,
  toggleBreakpoint,
} from "../../project/breakpoints.ts";
import { findScript, sceneInfo } from "../../project/model.ts";
import { store } from "../../project/store.ts";

// What the Devtools extension adds to a block's menu, in a workspace that has the Debugger.

const { registry, ScopeType } = Blockly.ContextMenuRegistry;

function watch(scriptId: string, block: Blockly.BlockSvg) {
  const { project, analyses } = store.state;
  const ref = findScript(project, scriptId);
  const analysis = analyses[scriptId];
  if (!ref || !analysis) return;
  const state = Blockly.serialization.blocks.save(block, { addNextBlocks: false })!;
  const text = printExpression(
    readExpr(state as BlockState),
    ref.script.program,
    analysis.checked.asyncFunctions,
    sceneInfo(project, ref.scene, ref.node),
    { className: ref.script.name },
  );
  setWatched([...getWatched(), { text, scriptId }]);
  showPanel("debugger");
}

const whyOff = (block: Blockly.Block) =>
  belongs(block) ? undefined : "This block never runs. Snap it under an event or a definition.";

const items: {
  id: string;
  text: string | ((scriptId: string, blockId: string) => string);
  run: (scriptId: string, block: Blockly.BlockSvg) => void;
}[] = [
  {
    id: "sprocket_breakpoint",
    text: (script, block) =>
      hasBreakpoint(script, block) ? "Remove Breakpoint" : "Add Breakpoint",
    run: (script, block) => toggleBreakpoint(script, block.id),
  },
  {
    id: "sprocket_breakpoint_condition",
    text: (script, block) =>
      !hasBreakpoint(script, block)
        ? "Add Conditional Breakpoint…"
        : conditionOf(script, block)
          ? "Edit Condition…"
          : "Add Condition…",
    run: (script, block) => editCondition(script, block.id),
  },
  {
    id: "sprocket_logpoint",
    text: (script, block) => (logOf(script, block) ? "Edit Logpoint…" : "Add Logpoint…"),
    run: (script, block) => editLog(script, block.id),
  },
  { id: "sprocket_watch", text: "Watch", run: watch },
];

function stateOf(id: string, block: Blockly.BlockSvg | undefined) {
  if (!block || !scriptOfWorkspace.has(block.workspace) || !hasDebugger()) return "hidden";
  if (id === "sprocket_watch")
    return block.outputConnection && !block.isShadow() && !block.isInFlyout ? "enabled" : "hidden";
  if (!breakable(block)) return "hidden";
  return belongs(block) ? "enabled" : "disabled";
}

function unregister() {
  for (const { id } of items) {
    if (registry.getItem(id)) registry.unregister(id);
    menuReasons.delete(id);
  }
}

unregister();
items.forEach(({ id, text, run }, i) => {
  registry.register({
    id,
    scopeType: ScopeType.BLOCK,
    weight: 42 + i,
    displayText: ({ block }) =>
      `Debug: ${typeof text === "string" ? text : text(scriptOfWorkspace.get(block!.workspace)!, block!.id)}`,
    preconditionFn: ({ block }) => stateOf(id, block),
    callback: ({ block }) => run(scriptOfWorkspace.get(block!.workspace)!, block!),
  });
  menuReasons.set(id, whyOff);
});

if (import.meta.hot) {
  import.meta.hot.accept();
  import.meta.hot.dispose(unregister);
}
