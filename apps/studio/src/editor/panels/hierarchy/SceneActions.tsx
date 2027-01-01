import { RiAddLine, RiFunctionAddLine, RiSettingsLine } from "@remixicon/react";
import { ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
} from "@sprocket/ui/chrome/context-menu";
import { isPrefab } from "../../../project/model.ts";
import { projectSceneWord, projectPrefabWord } from "../../../project/appProject.ts";
import { editedScene, store, useStudio } from "../../../project/store.ts";
import { openSceneSettings, shortcut } from "../../shell/commands.ts";
import { createNodeRequest } from "../../scene/createNodeDialog.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { SceneMenuItems } from "../../scene/SceneMenu.tsx";
import { revealInAssets } from "../../scene/sceneMenu.ts";

export function SceneActions() {
  const selectedId = useStudio((s) => s.selectedId);
  const scene = useStudio((s) => {
    const at = editedScene(s);
    return at ? { id: at.id, prefab: isPrefab(s.project, at) } : null;
  }, sameScene);
  const word = useStudio((s) => projectSceneWord(s.project, { capital: true }));
  const prefabLabel = useStudio((s) => projectPrefabWord(s.project, { capital: true }));
  const label = `${scene?.prefab ? prefabLabel : word} settings`;
  return (
    <>
      <Hint
        label={
          <>
            Add a node...
            <span className="text-xs text-muted-fg">{shortcut("Mod+Alt+A")}</span>
          </>
        }
      >
        <ToolbarButton
          size="icon-xs"
          variant="ghost"
          aria-label="Add a node"
          onClick={() =>
            createNodeRequest.set({ kind: "add", parentId: null, afterId: selectedId || undefined })
          }
        >
          <RiAddLine />
        </ToolbarButton>
      </Hint>
      {scene && (
        <Hint label={label}>
          <ToolbarButton
            size="icon-xs"
            variant="ghost"
            aria-label={label}
            onClick={() => openSceneSettings(scene.id)}
          >
            <RiSettingsLine />
          </ToolbarButton>
        </Hint>
      )}
    </>
  );
}

const sameScene = (a: { id: string; prefab: boolean } | null, b: typeof a) =>
  a?.id === b?.id && a?.prefab === b?.prefab;

export function SceneHeaderMenu() {
  const scene = useStudio(editedScene);
  const selectedId = useStudio((s) => s.selectedId);
  const word = useStudio((s) => projectSceneWord(s.project, { capital: true }));
  if (!scene) return null;
  return (
    <>
      <ContextMenuItem
        onClick={() =>
          createNodeRequest.set({ kind: "add", parentId: null, afterId: selectedId || undefined })
        }
      >
        <RiAddLine /> Add Node…
        <ContextMenuShortcut>{shortcut("Mod+Alt+A")}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem onClick={() => store.addScene()}>
        <RiFunctionAddLine /> New {word}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <SceneMenuItems
        scene={scene}
        canOpen={false}
        onRename={() => revealInAssets(scene.id, true)}
      />
    </>
  );
}
