import { RiFileCodeLine, RiHome4Line } from "@remixicon/react";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { Switch } from "@sprocket/ui/chrome/switch";
import {
  allNodes,
  attachedTo,
  findBase,
  findFile,
  isA,
  isFileId,
  mainFile,
  NODE_CLASSES,
  nodeClass,
  sceneKind,
  baseScripts,
  type NodeClassName,
} from "../../../project/model.ts";
import { projectSceneWord } from "../../../project/appProject.ts";
import { store, useStudio } from "../../../project/store.ts";
import { serverProblem } from "../serverProblem.ts";
import { openScript } from "../../shell/dock/dock.ts";
import { NodeIcon, SceneIcon } from "../../scene/NodeIcon.tsx";

const afterColon = (id: string) => id.slice(id.indexOf(":") + 1);

export function StandInInspector({ id }: { id: string }) {
  return isFileId(id) ? (
    <FileInspector id={afterColon(id)} />
  ) : (
    <BaseInspector type={afterColon(id) as NodeClassName} />
  );
}

function Header({ icon, title, kind }: { icon: React.ReactNode; title: string; kind: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      {icon}
      <div className="truncate font-medium">
        {title}
        <span className="ml-2 text-xs text-muted-fg">{kind}</span>
      </div>
    </div>
  );
}

function ScriptButton({ id, name }: { id: string; name: string }) {
  return (
    <button
      type="button"
      onClick={() => openScript(id)}
      className="flex h-6 w-full items-center gap-1.5 rounded-sm px-2 text-left text-xs hover:bg-accent/60"
    >
      <RiFileCodeLine className="size-3.5 shrink-0 text-info" />
      <span className="truncate font-mono">{name}.ts</span>
    </button>
  );
}

function BaseInspector({ type }: { type: NodeClassName }) {
  const project = useStudio((s) => s.project);
  const base = findBase(project, type);
  const scripts = base ? baseScripts(base) : [];
  const runsOn = project.scenes.flatMap((scene) =>
    allNodes(scene.root)
      .filter((node) => isA(node.type, type))
      .map((node) => ({ scene, node })),
  );
  const extended = (Object.keys(NODE_CLASSES) as NodeClassName[]).some(
    (c) => nodeClass(c).extends === type,
  );
  return (
    <div className="flex size-full flex-col text-sm">
      <header className="shrink-0 space-y-1 border-b px-3 py-2">
        <Header icon={<NodeIcon type={type} />} title={type} kind="Base" />
        <p className="text-xs text-muted-fg/80">
          Its scripts run on every {type}
          {extended && <> and every node that extends it</>}, in every {projectSceneWord(project)}.{" "}
          {nodeClass(type).doc}
        </p>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-auto px-1 py-2">
        <section>
          <h3 className="px-2 pb-1 text-xs font-medium text-muted-fg">Scripts</h3>
          {scripts.map((s) => (
            <ScriptButton key={s.id} id={s.id} name={s.name} />
          ))}
        </section>
        <section>
          <h3 className="px-2 pb-1 text-xs font-medium text-muted-fg">Runs on</h3>
          {runsOn.length === 0 && <p className="px-2 text-xs text-muted-fg">No {type} nodes yet</p>}
          {runsOn.map(({ scene, node }) => (
            <button
              key={node.id}
              type="button"
              onClick={() => {
                store.editScene(scene.id);
                store.select(node.id);
              }}
              className="flex h-6 w-full items-center gap-1.5 rounded-sm px-2 text-left text-xs hover:bg-accent/60"
            >
              <NodeIcon type={node.type} />
              <span className="truncate">{node.name}</span>
              <span className="ml-auto flex shrink-0 items-center gap-1 text-2xs text-muted-fg">
                <SceneIcon type={sceneKind(scene)} className="size-3" />
                {scene.name}
              </span>
            </button>
          ))}
        </section>
      </div>
    </div>
  );
}

function FileInspector({ id }: { id: string }) {
  const project = useStudio((s) => s.project);
  const file = findFile(project, id);
  if (!file) return null;
  const isMain = mainFile(project)?.id === id;
  return (
    <div className="flex size-full flex-col text-sm">
      <header className="shrink-0 space-y-1 border-b px-3 py-2">
        <div className="flex items-center gap-2">
          <Header
            icon={<RiFileCodeLine className="size-3.5 shrink-0 text-info" />}
            title={`${file.name}.ts`}
            kind="Script file"
          />
          {isMain && (
            <Badge variant="secondary" className="h-4 px-1 text-2xs">
              Main
            </Badge>
          )}
        </div>
        <p className="text-xs text-muted-fg/80">
          {file.server
            ? "A script on the server. It runs for a match and sees only the players and the room."
            : "A script on no node. It sees no scene's nodes, only the scenes' names and the autoloads, and runs when it's the main file or an autoload."}
        </p>
      </header>
      <div className="space-y-3 px-3 py-2">
        <Button
          size="sm"
          variant="outline"
          disabledWhy={
            isMain
              ? "Already the main file"
              : file.server
                ? "It runs on the server, not in the game"
                : undefined
          }
          onClick={() => store.setMainFile(id)}
        >
          <RiHome4Line /> Set as Main File
        </Button>
        <label className="flex items-start gap-2 text-xs">
          <Switch
            checked={!!file.autoload && !isMain}
            disabledWhy={isMain ? "The main file runs already, so it can't autoload" : undefined}
            onCheckedChange={(on) => store.setAutoload(id, on)}
            className="mt-0.5"
          />
          <span>
            <span className="font-medium">Autoload</span>
            <span className="block text-muted-fg">
              Runs from Run until Stop, beside whichever scene shows, so it can keep things like a
              score between scenes. Every script reads its public variables by its name, as{" "}
              <code className="font-mono">{`score of ${file.name}`}</code>.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-xs">
          <Switch
            checked={!!file.server}
            disabledWhy={serverProblem(isMain, attachedTo(project, id).length > 0)}
            onCheckedChange={(on) => store.setServer(id, on)}
            className="mt-0.5"
          />
          <span>
            <span className="font-medium">Run on Server</span>
            <span className="block text-muted-fg">
              Runs for a match instead of in each player's game, so players can't change what it
              decides. They join with <code className="font-mono">join a match</code>.
            </span>
          </span>
        </label>
      </div>
    </div>
  );
}
