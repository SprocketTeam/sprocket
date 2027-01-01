import {
  RiAddLine,
  RiArrowDownLine,
  RiArrowUpLine,
  RiArtboardLine,
  RiBox3Line,
  RiBriefcase4Line,
  RiDeleteBinLine,
  RiEditLine,
  RiFileAddLine,
  RiFileCodeLine,
  RiPaintBrushLine,
  RiFileCopyLine,
  RiFolderAddLine,
  RiFolderOpenLine,
  RiFunctionAddLine,
  RiHome4Line,
  RiImageAddLine,
  RiLinkM,
  RiSettingsLine,
  RiStackLine,
} from "@remixicon/react";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
} from "@sprocket/ui/chrome/context-menu";
import { Button } from "@sprocket/ui/chrome/button";
import { ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { pickImages } from "../projects/images.ts";
import { projectSceneWord, projectPrefabWord } from "../../project/appProject.ts";
import { sceneMoveTarget } from "../../project/folders.ts";
import {
  allNodes,
  hasOwnScene,
  sceneKind,
  isMainScene,
  isPrefab,
  sceneWord,
  showsSubscenes,
  type Scene,
  type ScriptKind,
} from "../../project/model.ts";
import { Hint } from "../../ui/Hint.tsx";
import { useRowKeys } from "../../ui/rowKeys.ts";
import { editedScene, store, useStudio } from "../../project/store.ts";
import { wouldLoop } from "../../project/instances.ts";
import { useSetting } from "../../settings.ts";
import { saveNodeToBackpack } from "../../project/backpackNodes.ts";
import { QUESTION_SCENE } from "../../project/builtInScenes.ts";
import { CommandMenuItem } from "../../ui/CommandMenuItem.tsx";
import { markPrefab, openScene } from "./prefabMode.ts";
import { deleteFiles } from "../shell/deleteFiles.ts";
import { revealInAssets } from "./sceneMenu.ts";

/** The right-click menu for a page or scene. */
export function SceneMenu(props: {
  scene: Scene;
  onRename: () => void;
  inAssets?: boolean;
  extra?: React.ReactNode;
}) {
  return (
    <ContextMenuContent className="min-w-52">
      <SceneMenuItems {...props} />
    </ContextMenuContent>
  );
}

interface MenuProps {
  scene: Scene;
  onRename: () => void;
  inAssets?: boolean;
  canOpen?: boolean;
  extra?: React.ReactNode;
}

export const SceneMenuItems = (props: MenuProps) =>
  props.scene.id === QUESTION_SCENE ? (
    <QuestionMenuItems {...props} />
  ) : (
    <OwnMenuItems {...props} />
  );

/** For the prefab `ask` and `confirm` show, which can't be main, moved out, or missing. */
function QuestionMenuItems({ scene, onRename, inAssets, canOpen = true, extra }: MenuProps) {
  const keys = useRowKeys();
  const own = useStudio((s) => hasOwnScene(s.project, scene.id));
  return (
    <>
      {canOpen && (
        <ContextMenuItem onClick={() => openScene(scene.id)}>
          <RiArtboardLine /> Open
        </ContextMenuItem>
      )}
      {own && !inAssets && (
        <ContextMenuItem onClick={() => revealInAssets(scene.id)}>
          <RiFolderOpenLine /> Reveal in Assets
        </ContextMenuItem>
      )}
      {own && (
        <ContextMenuItem onClick={onRename}>
          <RiEditLine /> Rename
          {inAssets && <ContextMenuShortcut>{keys.rename}</ContextMenuShortcut>}
        </ContextMenuItem>
      )}
      <ContextMenuItem onClick={() => store.duplicateScene(scene.id)}>
        <RiFileCopyLine /> Duplicate
      </ContextMenuItem>
      {extra}
      {own && (
        <>
          <ContextMenuSeparator />
          <CommandMenuItem id="question.restore" />
        </>
      )}
    </>
  );
}

function OwnMenuItems({ scene, onRename, inAssets = false, canOpen = true, extra }: MenuProps) {
  const keys = useRowKeys();
  const project = useStudio((s) => s.project);
  const SceneLabel = sceneWord(sceneKind(scene), { capital: true });
  const isMain = isMainScene(project, scene.id);
  const prefab = isPrefab(project, scene);
  const up = sceneMoveTarget(project, scene.id, -1, inAssets);
  const down = sceneMoveTarget(project, scene.id, 1, inAssets);
  const editing = useStudio(editedScene);
  const cantPlace = !editing
    ? undefined
    : !scene.root
      ? "It's empty."
      : !editing.root
        ? `${editing.name} is empty.`
        : wouldLoop(project, editing, scene)
          ? `${scene.name} already contains ${editing.name}.`
          : undefined;

  return (
    <>
      {canOpen && (
        <ContextMenuItem onClick={() => openScene(scene.id)}>
          <RiArtboardLine /> Open
        </ContextMenuItem>
      )}
      {!inAssets && (
        <ContextMenuItem onClick={() => revealInAssets(scene.id)}>
          <RiFolderOpenLine /> Reveal in Assets
        </ContextMenuItem>
      )}
      <ContextMenuItem onClick={() => openScene(scene.id, true)}>
        <RiSettingsLine /> {SceneLabel} Settings
      </ContextMenuItem>
      {editing && editing.id !== scene.id && (
        <ContextMenuItem
          disabledWhy={cantPlace}
          onClick={() => store.placeScene(scene.id, store.state.selectedId || undefined)}
        >
          <RiLinkM /> Place in {editing.name}
        </ContextMenuItem>
      )}
      {!scene.parent && allNodes(scene.root).some((n) => showsSubscenes(n.type)) && (
        <ContextMenuItem onClick={() => store.addSubscene(scene.id)}>
          <RiStackLine /> New {sceneWord(sceneKind(scene), { capital: true, sub: true })}
        </ContextMenuItem>
      )}
      <ContextMenuItem
        disabled={isMain}
        disabledWhy={
          prefab
            ? `${projectPrefabWord(project, { plural: true, capital: true })} can't be main.`
            : undefined
        }
        onClick={() => store.setMainScene(scene.id)}
      >
        <RiHome4Line /> Set as Main {SceneLabel}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <PrefabMenuItems scene={scene} />
      <ContextMenuSeparator />
      <ContextMenuItem onClick={onRename}>
        <RiEditLine /> Rename
        {inAssets && <ContextMenuShortcut>{keys.rename}</ContextMenuShortcut>}
      </ContextMenuItem>
      <ContextMenuItem onClick={() => store.duplicateScene(scene.id)}>
        <RiFileCopyLine /> Duplicate
      </ContextMenuItem>
      <ContextMenuItem
        disabledWhy={up < 0 ? "It's already first" : undefined}
        onClick={() => store.moveScene(scene.id, -1, { inFolder: inAssets })}
      >
        <RiArrowUpLine /> {inAssets ? "Move Up" : "Move Left"}
      </ContextMenuItem>
      <ContextMenuItem
        disabledWhy={down < 0 ? "It's already last" : undefined}
        onClick={() => store.moveScene(scene.id, 1, { inFolder: inAssets })}
      >
        <RiArrowDownLine /> {inAssets ? "Move Down" : "Move Right"}
      </ContextMenuItem>
      {extra}
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onClick={() => deleteFiles([scene.id])}>
        <RiDeleteBinLine /> Delete {SceneLabel}…
        {inAssets && <ContextMenuShortcut>Delete</ContextMenuShortcut>}
      </ContextMenuItem>
    </>
  );
}

/** Make Prefab (Component in an app) or move it out, and Save to Backpack. */
function PrefabMenuItems({ scene }: { scene: Scene }) {
  const prefab = useStudio((s) => isPrefab(s.project, scene));
  const plural = useStudio((s) => projectPrefabWord(s.project, { plural: true, capital: true }));
  const one = useStudio((s) => projectPrefabWord(s.project, { capital: true }));
  return (
    <>
      {prefab ? (
        <ContextMenuItem onClick={() => store.setPrefab(scene.id, false)}>
          <RiBox3Line /> Move Out of {plural}
        </ContextMenuItem>
      ) : (
        !scene.parent && (
          <ContextMenuItem onClick={() => markPrefab(scene.id)}>
            <RiBox3Line /> Convert to {one}
          </ContextMenuItem>
        )
      )}
      <ContextMenuItem
        disabledWhy={scene.root ? undefined : "It's empty."}
        onClick={() => scene.root && void saveNodeToBackpack(scene.root.id)}
      >
        <RiBriefcase4Line /> Save to Backpack
      </ContextMenuItem>
    </>
  );
}

export function AddSceneMenu({
  icon,
  onAdded,
}: {
  icon: React.ReactNode;
  onAdded?: (id: string) => void;
}) {
  const label = `New ${useStudio((s) => projectSceneWord(s.project, { capital: true }))}`;
  return (
    <Hint label={label}>
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label={label}
        onClick={() => {
          const id = store.addScene();
          if (id) onAdded?.(id);
        }}
      >
        {icon}
      </Button>
    </Hint>
  );
}

/** The "New" menu in the Explorer and Assets headers. */
export function NewMenu({
  onScript,
  onStyle,
  onFolder,
  onSceneAdded,
  folder,
  inBackpack,
}: {
  onScript: (kind?: ScriptKind) => void;
  onStyle: () => void;
  onFolder: () => void;
  onSceneAdded?: (id: string) => void;
  /** Where uploaded images go. */
  folder?: string;
  inBackpack?: boolean;
}) {
  const word = useStudio((s) => projectSceneWord(s.project, { capital: true }));
  const other: ScriptKind = useSetting("files.newScripts") === "code" ? "blocks" : "code";
  const noNew = inBackpack ? "The Backpack only holds saved items." : undefined;
  return (
    <DropdownMenu>
      <Hint label="New...">
        <DropdownMenuTrigger
          render={<ToolbarButton size="icon-xs" variant="ghost" aria-label="New" />}
        >
          <RiAddLine />
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuSub>
          <DropdownMenuSubTrigger disabledWhy={noNew}>
            <RiFileAddLine /> New File
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="min-w-44">
            <DropdownMenuItem onClick={() => onScript()}>
              <RiFileAddLine /> Script
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onScript(other)}>
              <RiFileCodeLine /> {other === "code" ? "Code Script" : "Blocks Script"}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                const id = store.addScene();
                if (id) onSceneAdded?.(id);
              }}
            >
              <RiFunctionAddLine /> {word}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onStyle}>
              <RiPaintBrushLine /> Style
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem onClick={onFolder} disabledWhy={noNew}>
          <RiFolderAddLine /> New Folder
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void pickImages(folder)} disabledWhy={noNew}>
          <RiImageAddLine /> Upload Files
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
