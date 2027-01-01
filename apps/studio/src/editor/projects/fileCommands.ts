import {
  RiAddLine,
  RiBox3Line,
  RiCompass3Line,
  RiDeleteBinLine,
  RiEditLine,
  RiEyeLine,
  RiFileAddLine,
  RiFileCodeLine,
  RiFileCopyLine,
  RiFolderAddLine,
  RiFolderOpenLine,
  RiHome4Line,
  RiImageAddLine,
  RiInformationLine,
  RiPaintBrushLine,
  RiResetLeftLine,
  RiServerLine,
  RiToggleLine,
} from "@remixicon/react";
import {
  attachedTo,
  findFile,
  hasOwnScene,
  isMainScene,
  isPrefab,
  mainFile,
  sceneKind,
  sceneWord,
  scriptNameProblem,
  type Scene,
  type ScriptFile,
} from "../../project/model.ts";
import { QUESTION_SCENE } from "../../project/builtInScenes.ts";
import { projectSceneWord } from "../../project/appProject.ts";
import { editedScene, store } from "../../project/store.ts";
import { getSetting } from "../../settings.ts";
import { copyText } from "../../ui/copy.ts";
import { pickedAssets } from "../panels/assets/assetPicks.ts";
import { openQuickLook, quickLookTarget } from "../panels/preview.ts";
import { serverProblem } from "../panels/serverProblem.ts";
import { renameNew } from "../panels/hierarchy/filesModel.ts";
import { openScene } from "../scene/prefabMode.ts";
import { revealInAssets } from "../scene/sceneMenu.ts";
import { deleteFiles } from "../shell/deleteFiles.ts";
import type { Command } from "../shell/commands.ts";
import { activeScriptTab, openScript, showPanel } from "../shell/dock/dock.ts";
import { askText, showQuickPick } from "../shell/quickPick.ts";
import { filesShown, toggleFiles } from "../sidebar/filesSection.ts";
import { showSidebar } from "../sidebar/sidebar.ts";
import { pickImages } from "./images.ts";
import { projectInfoRequest } from "./projectInfo.ts";

const otherKind = () => (getSetting("files.newScripts") === "code" ? "blocks" : "code");
const word = () => projectSceneWord(store.state.project, { capital: true });

function openFile(): ScriptFile | undefined {
  const tab = activeScriptTab();
  return (tab && findFile(store.state.project, tab.scriptId)) ?? undefined;
}
const isMainFile = (file: ScriptFile) => mainFile(store.state.project)?.id === file.id;
const whenFile =
  (test: (file: ScriptFile) => boolean = () => true) =>
  () => {
    const file = openFile();
    return !!file && test(file);
  };
const onFile = (work: (file: ScriptFile) => void) => () => {
  const file = openFile();
  if (file) work(file);
};
const canServe = (file: ScriptFile) =>
  !serverProblem(isMainFile(file), attachedTo(store.state.project, file.id).length > 0);

const whenScene =
  (test: (scene: Scene) => boolean = () => true) =>
  () => {
    const scene = editedScene(store.state);
    return !!scene && test(scene);
  };
const inProject = (scene: Scene) => hasOwnScene(store.state.project, scene.id);
const notInProject = () => (editedScene(store.state) ? "It's built in" : noScene());
const onScene = (work: (scene: Scene) => void) => () => {
  const scene = editedScene(store.state);
  if (scene) work(scene);
};

const sceneTitle = () => {
  const scene = editedScene(store.state);
  return sceneWord(scene && sceneKind(scene), { capital: true });
};
const noScene = () => `No ${projectSceneWord(store.state.project)} open`;

const lookedAt = () => {
  const [id, ...others] = pickedAssets.get();
  return id && !others.length && quickLookTarget(store.state.project, id) ? id : undefined;
};

/** Making files, and what a menu does to the open script or scene. */
export const FILE_COMMANDS: Command[] = [
  {
    id: "new.script",
    title: "New Script",
    group: "File",
    icon: RiFileAddLine,
    keywords: "create add",
    run: () => openScript(store.addFile()),
  },
  {
    id: "new.otherScript",
    get title() {
      return otherKind() === "code" ? "New Code Script" : "New Blocks Script";
    },
    group: "File",
    icon: RiFileCodeLine,
    keywords: "create add",
    run: () => openScript(store.addFile(undefined, otherKind())),
  },
  {
    id: "scene.new",
    get title() {
      return `New ${word()}`;
    },
    group: "File",
    icon: RiAddLine,
    keywords: "create add",
    run: () => {
      const id = store.addScene();
      if (id) revealInAssets(id, true);
    },
  },
  {
    id: "new.style",
    title: "New Style",
    group: "File",
    icon: RiPaintBrushLine,
    keywords: "create add css",
    run: () => {
      store.inspectStyle(store.addStyle());
      showPanel("inspector");
    },
  },
  {
    id: "new.folder",
    title: "New Folder",
    group: "File",
    icon: RiFolderAddLine,
    keywords: "create add",
    run: () => {
      showSidebar("explorer");
      if (!filesShown()) toggleFiles();
      renameNew(store.addFolder());
    },
  },
  {
    id: "file.uploadFiles",
    title: "Upload Files…",
    group: "File",
    icon: RiImageAddLine,
    keywords: "import image sound font asset",
    run: () => void pickImages(),
  },
  {
    id: "file.quickLook",
    title: "Quick Look",
    group: "File",
    icon: RiEyeLine,
    keywords: "preview asset image sound font",
    keys: "Space",
    when: () => !!lookedAt(),
    disabledWhy: () => "Select a file in Assets first.",
    run: () => {
      const id = lookedAt();
      if (id) openQuickLook(id);
    },
  },
  {
    id: "file.info",
    title: "Project Info",
    group: "File",
    icon: RiInformationLine,
    keywords: "size images sounds created",
    run: () => projectInfoRequest.set(true),
  },
  {
    id: "script.rename",
    title: "Rename Script…",
    group: "Script",
    icon: RiEditLine,
    when: whenFile(),
    run: onFile((file) =>
      askText({
        title: `Rename ${file.name}.ts`,
        placeholder: "Script name",
        icon: RiEditLine,
        problem: (name) => scriptNameProblem(store.state.project, file.id, name),
        done: (name) => store.renameScript(file.id, name),
      }),
    ),
  },
  {
    id: "script.copyName",
    title: "Copy Script Name",
    group: "Script",
    icon: RiFileCopyLine,
    when: whenFile(),
    run: onFile((file) => copyText(`${file.name}.ts`)),
  },
  {
    id: "script.setMain",
    title: "Set as Main File",
    group: "Script",
    icon: RiHome4Line,
    when: whenFile((file) => !isMainFile(file) && !file.server),
    run: onFile((file) => store.setMainFile(file.id)),
  },
  {
    id: "script.autoload",
    get title() {
      return openFile()?.autoload ? "Turn Off Autoload" : "Turn On Autoload";
    },
    group: "Script",
    icon: RiToggleLine,
    when: whenFile((file) => !isMainFile(file)),
    run: onFile((file) => store.setAutoload(file.id, !file.autoload)),
  },
  {
    id: "script.server",
    get title() {
      return openFile()?.server ? "Stop Running on Server" : "Run on Server";
    },
    group: "Script",
    icon: RiServerLine,
    keywords: "multiplayer match",
    when: whenFile(canServe),
    run: onFile((file) => store.setServer(file.id, !file.server)),
  },
  {
    id: "script.delete",
    title: "Delete Script",
    group: "Script",
    icon: RiDeleteBinLine,
    destructive: true,
    keywords: "remove",
    when: whenFile(),
    run: onFile((file) => deleteFiles([file.id])),
  },
  {
    id: "scene.goTo",
    get title() {
      return `Go to ${word()}…`;
    },
    group: "Go",
    icon: RiCompass3Line,
    keywords: "switch open",
    when: () => store.state.project.scenes.length > 1,
    run: () => {
      const { project } = store.state;
      const current = editedScene(store.state)?.id;
      showQuickPick({
        title: `Go to ${word()}`,
        items: project.scenes
          .filter((s) => !isPrefab(project, s))
          .map((s) => ({
            id: s.id,
            label: s.name,
            icon: RiCompass3Line,
            checked: s.id === current,
            run: () => store.editScene(s.id),
          })),
      });
    },
  },
  {
    id: "scene.rename",
    get title() {
      return `Rename ${sceneTitle()}…`;
    },
    group: "Scene",
    icon: RiEditLine,
    when: whenScene(inProject),
    disabledWhy: notInProject,
    run: onScene((scene) => revealInAssets(scene.id, true)),
  },
  {
    id: "scene.duplicate",
    get title() {
      return `Duplicate ${sceneTitle()}`;
    },
    group: "Scene",
    icon: RiFileCopyLine,
    keywords: "clone copy",
    when: whenScene(),
    disabledWhy: noScene,
    run: onScene((scene) => void store.duplicateScene(scene.id)),
  },
  {
    id: "scene.main",
    get title() {
      return `Set as Main ${sceneTitle()}`;
    },
    group: "Scene",
    icon: RiHome4Line,
    when: whenScene(
      (scene) =>
        !isMainScene(store.state.project, scene.id) && !isPrefab(store.state.project, scene),
    ),
    disabledWhy: () => {
      const { project } = store.state;
      const scene = editedScene(store.state);
      if (!scene) return noScene();
      return isPrefab(project, scene)
        ? "A prefab can't be the main one"
        : `Already the main ${projectSceneWord(project)}`;
    },
    run: onScene((scene) => store.setMainScene(scene.id)),
  },
  {
    id: "scene.reveal",
    menuTitle: "Reveal in Assets",
    get title() {
      return `Reveal ${sceneTitle()} in Assets`;
    },
    group: "Scene",
    icon: RiFolderOpenLine,
    when: whenScene(inProject),
    disabledWhy: notInProject,
    run: onScene((scene) => revealInAssets(scene.id)),
  },
  {
    id: "scene.delete",
    get title() {
      return `Delete ${sceneTitle()}…`;
    },
    group: "Scene",
    icon: RiDeleteBinLine,
    destructive: true,
    keywords: "remove",
    when: whenScene(inProject),
    disabledWhy: notInProject,
    run: onScene((scene) => deleteFiles([scene.id])),
  },
  {
    id: "question.open",
    title: "Edit Question Dialog",
    group: "Scene",
    icon: RiBox3Line,
    keywords: "ask confirm popup prefab style",
    run: () => openScene(QUESTION_SCENE),
  },
  {
    id: "question.restore",
    title: "Restore Built-in Question Dialog",
    menuTitle: "Restore Built-in",
    group: "Scene",
    icon: RiResetLeftLine,
    keywords: "ask confirm popup prefab reset default",
    when: () => hasOwnScene(store.state.project, QUESTION_SCENE),
    disabledWhy: () => "It's the built-in one already",
    run: () => store.restoreQuestion(),
  },
];
