import { RiArrowRightSLine } from "@remixicon/react";
import { useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { allNodes, findScene, showsSubscenes, subscenesOf } from "../../../project/model.ts";
import { projectSceneWord } from "../../../project/appProject.ts";
import { editedScene, store, useStudio } from "../../../project/store.ts";
import { openScene } from "../../scene/prefabMode.ts";
import { NodeIcon } from "../../scene/NodeIcon.tsx";

/** While editing a subscene: its scene's Subscenes node and the subscenes, to switch between them. */
export function SubsceneSwitcher() {
  const project = useStudio((s) => s.project);
  const current = useStudio(editedScene);
  const [open, setOpen] = useState(true);
  const picked = useStudio((s) =>
    s.inspecting === "scene" && s.inspectedScene !== s.sceneId ? s.inspectedScene : undefined,
  );
  const owner = current?.parent ? findScene(project, current.parent) : undefined;
  if (!current || !owner?.root) return null;
  const holder = allNodes(owner.root).find((n) => showsSubscenes(n.type)) ?? owner.root;
  const subscenes = subscenesOf(project, owner.id).filter((s) => s.root);
  const row =
    "flex h-6 w-full cursor-default items-center gap-1 pr-2 text-left text-[12px] outline-none hover:bg-accent/60 focus-visible:outline-solid focus-visible:outline-1 focus-visible:-outline-offset-1";
  return (
    <ul
      role="tree"
      aria-label={projectSceneWord(project, { plural: true, capital: true, sub: true })}
      className="mb-3 shrink-0"
    >
      <li role="treeitem" aria-level={1} aria-expanded={open} aria-selected={false}>
        <button
          type="button"
          className={row}
          style={{ paddingLeft: 4 }}
          onClick={() => store.editScene(current.id, true)}
          onDoubleClick={() => openScene(owner.id)}
        >
          <span
            aria-hidden
            className="flex size-4 items-center justify-center"
            onClick={(e) => {
              e.stopPropagation();
              setOpen((o) => !o);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <RiArrowRightSLine className={cn("size-3 transition-transform", open && "rotate-90")} />
          </span>
          <NodeIcon type={holder.type} />
          <span className="truncate">{holder.name}</span>
          <span className="ml-1.5 shrink-0 truncate text-[11px] text-muted-fg">{owner.name}</span>
        </button>
      </li>
      {open &&
        subscenes.map((scene) => (
          <li
            key={scene.id}
            role="treeitem"
            aria-level={2}
            aria-selected={scene.id === current.id || scene.id === picked}
          >
            <button
              type="button"
              className={cn(
                row,
                scene.id === current.id
                  ? "bg-active-row"
                  : scene.id === picked && "bg-accent text-accent-fg",
              )}
              style={{ paddingLeft: 4 + 14 }}
              onClick={() =>
                scene.id === current.id
                  ? store.editScene(current.id, true)
                  : store.inspectScene(scene.id)
              }
              onDoubleClick={() => openScene(scene.id)}
            >
              <span className="size-4" />
              <NodeIcon type={scene.root!.type} />
              <span className="truncate">{scene.name}</span>
            </button>
          </li>
        ))}
    </ul>
  );
}
