import { RiArrowLeftLine } from "@remixicon/react";
import { findScene, isPrefab, mainScene } from "../../../project/model.ts";
import { editedScene, useStudio } from "../../../project/store.ts";
import { leavePrefab, usePrefabTrail } from "../../scene/prefabMode.ts";

/** Over a prefab's nodes: back to the scene it was opened from, or the main one. */
export function PrefabBack() {
  const project = useStudio((s) => s.project);
  const current = useStudio(editedScene);
  const trail = usePrefabTrail();
  if (!current || !isPrefab(project, current)) return null;
  const from = trail.map((id) => findScene(project, id)).findLast(Boolean) ?? mainScene(project);
  if (!from || from.id === current.id) return null;
  return (
    <button
      type="button"
      className="mb-1 flex h-6 w-full shrink-0 cursor-default items-center gap-1 pr-2 pl-1 text-left text-[12px] text-muted-fg outline-none hover:bg-accent/60 hover:text-fg focus-visible:outline-solid focus-visible:outline-1 focus-visible:-outline-offset-1"
      onClick={() => leavePrefab()}
    >
      <span className="flex size-4 shrink-0 items-center justify-center">
        <RiArrowLeftLine className="size-3" aria-hidden />
      </span>
      <span className="truncate">Back to {from.name}</span>
    </button>
  );
}
