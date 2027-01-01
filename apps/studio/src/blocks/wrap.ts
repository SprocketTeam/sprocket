import * as Blockly from "blockly/core";
import { kept, keptClass } from "../hot.ts";
import { internals, patchMethod } from "./patch.ts";
import { PARAM } from "./serialize.ts";

// Snapping and C-block wrapping as in scratch-blocks (core/connection.js, core/constants.js).

const { NEXT_STATEMENT, PREVIOUS_STATEMENT } = Blockly.ConnectionType;

function firstStatement(block: Blockly.Block) {
  for (const input of block.inputList)
    if (input.connection?.type === NEXT_STATEMENT) return input.connection;
  return null;
}

/** A C-block's empty mouth taking in a stack that's attached to something above it. */
function wrapsMidStack(mouth: Blockly.Connection, child: Blockly.Connection) {
  const block = mouth.getSourceBlock();
  return (
    mouth === firstStatement(block) &&
    child.type === PREVIOUS_STATEMENT &&
    !!child.targetConnection &&
    !!block.previousConnection &&
    !block.previousConnection.isConnected()
  );
}

const onlyParams = (c: Blockly.Connection) => c.getCheck()?.includes(PARAM) ?? false;

class Checker extends Blockly.ConnectionChecker {
  // A definition's parameter slots hold their parameters, which go nowhere else.
  override doTypeChecks(a: Blockly.Connection, b: Blockly.Connection) {
    if (onlyParams(a) !== onlyParams(b)) return false;
    return super.doTypeChecks(a, b);
  }

  override doDragChecks(
    a: Blockly.RenderedConnection,
    b: Blockly.RenderedConnection,
    distance: number,
  ): boolean {
    const block = a.getSourceBlock();
    const mouth = firstStatement(block);
    // An empty C-block dropped mid-stack wraps what's below rather than pushing it down.
    if (
      mouth &&
      !mouth.targetConnection &&
      a === block.previousConnection &&
      b.type === NEXT_STATEMENT &&
      b.targetBlock() &&
      !b.targetBlock()!.isInsertionMarker()
    )
      return false;
    return super.doDragChecks(a, b, distance);
  }

  protected override canConnectToPrevious_(a: Blockly.Connection, b: Blockly.Connection) {
    const block = a.getSourceBlock();
    const mouth = firstStatement(block);
    if (mouth && a !== mouth && a !== block.nextConnection) return false;
    if (a === mouth && block.previousConnection) {
      if (a.targetConnection || Blockly.common.draggingConnections.includes(b)) return false;
      return b.getSourceBlock().isMovable();
    }
    return super.canConnectToPrevious_(a, b);
  }
}

class Previewer extends Blockly.InsertionMarkerPreviewer {
  override hidePreview() {
    const { markerConn } = internals<{ markerConn: Blockly.RenderedConnection | null }>(this);
    const marker = markerConn?.getSourceBlock();
    const above = marker?.previousConnection?.targetConnection;
    const inner = markerConn?.targetBlock();
    // A marker wrapped mid-stack holds real blocks; hand them back before it's thrown away.
    if (markerConn && marker && above && inner && markerConn === firstStatement(marker)) {
      Blockly.Events.disable();
      try {
        markerConn.disconnect();
        marker.previousConnection!.disconnect();
        above.connect(inner.previousConnection!);
      } finally {
        Blockly.Events.enable();
      }
    }
    super.hidePreview();
  }
}

// Kept, so canvases made before a hot update check and preview with the new code.
const KeptChecker = keptClass(import.meta.hot, "Checker", Checker);
const KeptPreviewer = keptClass(import.meta.hot, "Previewer", Previewer);
const state = kept(import.meta.hot, "state", () => ({ installed: false }));

export function installWrapping() {
  if (state.installed) return;
  state.installed = true;
  Blockly.config.snapRadius = 48;
  Blockly.config.connectingSnapRadius = 68;
  Blockly.config.currentConnectionPreference = 20;
  const { registry } = Blockly;
  registry.register(registry.Type.CONNECTION_CHECKER, registry.DEFAULT, KeptChecker, true);
  registry.register(registry.Type.CONNECTION_PREVIEWER, registry.DEFAULT, KeptPreviewer, true);
  patchAll();
}

function patchAll() {
  // A marker that wraps mid-stack already has a parent, and moveBy would throw before the
  // previewer makes the marker visible, leaving the wrapped stack hidden inside it.
  patchMethod<Blockly.BlockSvg, Parameters<Blockly.BlockSvg["positionNearConnection"]>, void>(
    "wrap",
    Blockly.BlockSvg.prototype,
    "positionNearConnection",
    (positionNear) =>
      function (...args) {
        if (this.getParent()) return;
        positionNear.apply(this, args);
      },
  );

  patchMethod<Blockly.Connection, [Blockly.Connection], void>(
    "wrap",
    Blockly.Connection.prototype,
    "connect_",
    (connect) =>
      function (child) {
        const above = wrapsMidStack(this, child) ? child.targetConnection : null;
        connect.call(this, child);
        const prev = this.getSourceBlock().previousConnection;
        if (above && prev && !above.isConnected()) above.connect(prev);
      },
  );
}

if (import.meta.hot) {
  import.meta.hot.accept();
  if (state.installed) patchAll();
}
