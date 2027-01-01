import { RiArrowDownSLine, RiArrowRightSLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { Fragment, useEffect, useRef } from "react";
import { ContextMenu, ContextMenuTrigger } from "@sprocket/ui/chrome/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { ToolbarItem } from "@sprocket/ui/chrome/toolbar";
import {
  findScene,
  isPrefab,
  runnableScenes,
  sceneKind,
  sceneWord,
  subscenesOf,
  type Project,
  type Scene,
} from "../../project/model.ts";
import { projectSceneWord } from "../../project/appProject.ts";
import { editedScene, store, useStudio } from "../../project/store.ts";
import { PrefabBar } from "./PrefabBar.tsx";
import { SceneMenu } from "./SceneMenu.tsx";
import { revealInAssets } from "./sceneMenu.ts";

const segment =
  "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap text-muted-fg outline-none hover:bg-accent/60 hover:text-fg focus-visible:ring-2 focus-visible:ring-ring/50 aria-expanded:bg-accent aria-expanded:text-fg";

/** Each scene's subscenes, nested ones after their parent, with their depth (ADR 0028). */
function descendants(project: Project, id: string, depth = 1, seen: string[] = []) {
  return subscenesOf(project, id).flatMap((s): { scene: Scene; depth: number }[] =>
    seen.includes(s.id)
      ? []
      : [{ scene: s, depth }, ...descendants(project, s.id, depth + 1, [...seen, id])],
  );
}

/** The scene and its parents, top-level scene first. */
function pathOf(project: Project, id: string | undefined, seen: string[] = []): Scene[] {
  const scene = id ? findScene(project, id) : undefined;
  if (!scene || seen.includes(scene.id)) return [];
  return [...pathOf(project, scene.parent, [...seen, scene.id]), scene];
}

function PlayingDot() {
  return (
    <>
      <span className="inline-block size-1.5 shrink-0 rounded-full bg-success" />
      <span className="sr-only">(playing)</span>
    </>
  );
}

function SceneButton({
  scene,
  current,
  playing,
  className,
}: {
  scene: Scene;
  current: boolean;
  playing: boolean;
  className?: string;
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <ToolbarItem
            aria-current={current ? "page" : undefined}
            className={cn(segment, className)}
            onClick={() => store.editScene(scene.id)}
            onDoubleClick={() => revealInAssets(scene.id)}
          />
        }
      >
        {playing && <PlayingDot />}
        {scene.name}
      </ContextMenuTrigger>
      <SceneMenu scene={scene} onRename={() => revealInAssets(scene.id, true)} />
    </ContextMenu>
  );
}

/** The pages or scenes, to pick which one to edit; a scene's subscenes are in its dropdown. */
export function ScreenPicker() {
  const project = useStudio((s) => s.project);
  const playing = useStudio((s) => (s.running ? s.playingScene : null));
  const current = useStudio(editedScene);
  const activeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current?.id]);
  if (current && isPrefab(project, current)) return <PrefabBar scene={current} />;
  const scenes = runnableScenes(project);
  const path = pathOf(project, current?.id);
  const playingPath = pathOf(project, playing ?? undefined);
  if (scenes.length < 2 && !(scenes[0] && subscenesOf(project, scenes[0].id).length)) return null;
  return (
    <nav
      aria-label={projectSceneWord(project, { plural: true, capital: true })}
      className="flex min-w-0 max-w-full items-center gap-0.5 overflow-x-auto scroll-fade-x scrollbar-none"
    >
      {scenes.map((s) => {
        const active = path[0]?.id === s.id;
        const shown = active ? path : [s];
        const subs = descendants(project, s.id);
        // A running subscene that isn't shown marks the deepest scene shown above it.
        const playingAt =
          playingPath[0]?.id === s.id
            ? shown.findLast((p) => playingPath.some((q) => q.id === p.id))?.id
            : undefined;
        return (
          <div
            key={s.id}
            ref={active ? activeRef : undefined}
            className={cn("flex shrink-0 items-center rounded-md", active && "bg-active-row")}
          >
            {shown.map((p, i) => (
              <Fragment key={p.id}>
                {i > 0 && (
                  <RiArrowRightSLine aria-hidden className="size-3 shrink-0 text-muted-fg" />
                )}
                <SceneButton
                  scene={p}
                  current={p.id === current?.id}
                  playing={p.id === playingAt}
                  className={cn(
                    i > 0 && "rounded-l-none pl-0.5",
                    (i < shown.length - 1 || subs.length > 0) && "rounded-r-none pr-0.5",
                    active && i === shown.length - 1 && "text-fg",
                  )}
                />
              </Fragment>
            ))}
            {subs.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<ToolbarItem />}
                  aria-label={`${sceneWord(sceneKind(s), { sub: true, plural: true, capital: true })} of ${s.name}`}
                  className={cn(segment, "rounded-l-none px-1", active && "text-fg")}
                >
                  <RiArrowDownSLine className="size-3.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="min-w-44">
                  <DropdownMenuRadioGroup
                    value={active ? current?.id : null}
                    onValueChange={(id) => store.editScene(String(id))}
                  >
                    {[{ scene: s, depth: 0 }, ...subs].map(({ scene, depth }) => (
                      <DropdownMenuRadioItem
                        key={scene.id}
                        value={scene.id}
                        style={{ paddingLeft: `calc(var(--spacing) * ${7.5 + depth * 3})` }}
                      >
                        {scene.name}
                        {scene.id === playing && <PlayingDot />}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        );
      })}
    </nav>
  );
}
