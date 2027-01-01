import { inspectedScene, useStudio } from "../../../project/store.ts";
import { StandInInspector } from "./StandInInspector.tsx";
import { isStandIn } from "./standIn.ts";
import { MultiInspector } from "./MultiInspector.tsx";
import { applySelection, usePickedNodes } from "../../scene/nodeSelection.ts";
import { NodeInspector } from "./NodeInspector.tsx";
import { SceneInspector } from "./SceneInspector.tsx";
import { ProjectInspector } from "./ProjectInspector.tsx";
import { PickedSteps } from "./PickedSteps.tsx";
import { StyleInspector } from "./StyleInspector.tsx";
import type { SceneNode } from "../../../project/model.ts";
import { useState } from "react";

export function InspectorPanel() {
  const inspecting = useStudio((s) => s.inspecting);
  const scene = useStudio(inspectedScene);
  const selectedId = useStudio((s) => s.selectedId);
  const picked = usePickedNodes();
  return (
    <div data-inspector className="@container size-full">
      {inspecting === "project" ? (
        <ProjectInspector />
      ) : inspecting === "style" ? (
        <StyleInspector />
      ) : inspecting === "scene" && scene ? (
        <SceneInspector scene={scene} />
      ) : isStandIn(selectedId) ? (
        <StandInInspector id={selectedId} />
      ) : picked.length > 1 ? (
        <PickedInspector
          key={picked
            .map((n) => n.id)
            .toSorted()
            .join()}
          nodes={picked}
        />
      ) : (
        <NodeInspector />
      )}
    </div>
  );
}

/** Several nodes: what they share, or one of them, which then leads the selection in the Scene view too. */
function PickedInspector({ nodes }: { nodes: SceneNode[] }) {
  // The lead comes first in `nodes`, so the order they're gone through is kept from the start.
  const [order] = useState(() => nodes.map((n) => n.id));
  const [alone, setAlone] = useState(false);
  const inOrder = nodes.toSorted((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return (
    <div className="flex size-full flex-col">
      <PickedSteps
        nodes={inOrder}
        shown={alone ? nodes[0]!.id : null}
        onShow={(id) => {
          setAlone(id !== null);
          if (id) applySelection({ ids: new Set(order), lead: id });
        }}
      />
      <div className="min-h-0 flex-1">
        {alone ? <NodeInspector /> : <MultiInspector nodes={nodes} />}
      </div>
    </div>
  );
}
