import { useState } from "react";
import { Input } from "@sprocket/ui/chrome/input";
import {
  locateNode,
  nameProblem,
  sceneNameProblem,
  type Scene,
  type SceneNode,
} from "../../../project/model.ts";
import { store } from "../../../project/store.ts";

export function NameInput({ id, node }: { id: string; node: SceneNode }) {
  const [problem, setProblem] = useState<string>();
  return (
    <div className="grid w-full gap-1">
      <Input
        id={id}
        defaultValue={node.name}
        placeholder={node.name}
        aria-invalid={!!problem}
        aria-describedby={problem ? `${id}-problem` : undefined}
        onChange={(e) =>
          setProblem(
            nameProblem(
              locateNode(store.state.project, node.id)?.scene.root ?? null,
              node.id,
              e.currentTarget.value,
            ),
          )
        }
        onBlur={(e) => {
          if (problem) {
            e.currentTarget.value = node.name;
            setProblem(undefined);
          } else store.renameNode(node.id, e.currentTarget.value);
        }}
        onKeyDown={(e) => e.key === "Enter" && !problem && e.currentTarget.blur()}
        className="w-full font-mono"
      />
      {problem && (
        <p id={`${id}-problem`} className="text-xs text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}

export function SceneNameInput({ id, scene }: { id: string; scene: Scene }) {
  const [problem, setProblem] = useState<string>();
  return (
    <div className="grid w-full gap-1">
      <Input
        id={id}
        defaultValue={scene.name}
        placeholder={scene.name}
        aria-invalid={!!problem}
        aria-describedby={problem ? `${id}-problem` : undefined}
        onChange={(e) =>
          setProblem(sceneNameProblem(store.state.project, scene.id, e.currentTarget.value))
        }
        onBlur={(e) => {
          if (problem) {
            e.currentTarget.value = scene.name;
            setProblem(undefined);
          } else store.renameScene(scene.id, e.currentTarget.value);
        }}
        onKeyDown={(e) => e.key === "Enter" && !problem && e.currentTarget.blur()}
        className="w-full font-mono"
      />
      {problem && (
        <p id={`${id}-problem`} className="text-xs text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
