import { RiArrowRightSLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { byName } from "../../../project/folders.ts";
import type { BackpackItem } from "../../../project/backpackStore.ts";
import type { Asset, Folder, Scene, ScriptRef } from "../../../project/model.ts";
import {
  BackpackEntry,
  BackpackFolderItem,
  FolderItem,
  SceneItem,
  ScriptItem,
  UploadItem,
} from "./AssetItems.tsx";
import { useDropMark } from "./assetPicks.ts";
import type { AssetsContext } from "./assetsContext.ts";
import { GRID, ROW } from "./layout.ts";
import { projectSceneWord } from "../../../project/appProject.ts";

export function AssetRows({
  ctx,
  inBackpack,
  showBackpack,
  self,
  byKind,
  needle,
  closed,
  toggle,
  packed,
  foldersIn,
  scenesIn,
  filesIn,
  nodeScripts,
  imagesIn,
  soundsIn,
  fontsIn,
}: {
  ctx: AssetsContext;
  inBackpack: boolean;
  showBackpack: boolean;
  self: Scene | undefined;
  byKind: boolean;
  needle: string;
  closed: Set<string>;
  toggle: (group: string) => void;
  packed: BackpackItem[];
  foldersIn: Folder[];
  scenesIn: Scene[];
  filesIn: ScriptRef[];
  nodeScripts: ScriptRef[];
  imagesIn: Asset[];
  soundsIn: Asset[];
  fontsIn: Asset[];
}) {
  const { grid, searching } = ctx;
  const { packDrop } = ctx.dnd;
  const packMark = useDropMark("pack", false);

  const group = (id: string, title: string, count: number) => (
    <button
      type="button"
      aria-expanded={!closed.has(id)}
      onClick={() => toggle(id)}
      className={cn(ROW, "font-medium text-muted-fg hover:text-fg")}
    >
      <RiArrowRightSLine
        className={cn("size-4 transition-transform", !closed.has(id) && "rotate-90")}
      />
      {title}
      <span className="ml-auto text-2xs tabular-nums">{count}</span>
    </button>
  );

  const empty = (text: string) => <p className="px-3 py-1 text-xs text-muted-fg">{text}</p>;

  const scenesTitle = projectSceneWord(ctx.project, { plural: true, capital: true });

  const showsItems = (id: string) => !byKind || !closed.has(id);

  const nothing =
    foldersIn.length +
      scenesIn.length +
      filesIn.length +
      imagesIn.length +
      soundsIn.length +
      fontsIn.length +
      nodeScripts.length ===
    0;

  const sceneItem = (s: Scene) => <SceneItem key={s.id} ctx={ctx} scene={s} />;
  const scriptItem = (r: ScriptRef) => <ScriptItem key={r.script.id} ctx={ctx} scriptRef={r} />;
  const uploadItem = (a: Asset) => <UploadItem key={a.id} ctx={ctx} asset={a} />;
  const backpackFolder = <BackpackFolderItem key="backpack" ctx={ctx} />;

  const items = (label: string, nodes: React.ReactNode[]) =>
    nodes.length > 0 && (
      <div role="group" aria-label={label} className={cn(grid && GRID)}>
        {nodes}
      </div>
    );
  if (inBackpack)
    return (
      <section
        aria-label="Backpack"
        {...packDrop("pack")}
        className={cn("min-h-full rounded-sm pb-1", packMark)}
      >
        {packed.length > 0
          ? items(
              "Backpack",
              packed.map((i) => <BackpackEntry key={i.id} ctx={ctx} item={i} />),
            )
          : empty(
              needle
                ? "No matches"
                : `Copies kept in this browser: drop a ${projectSceneWord(ctx.project)} or node here to use it in any project.`,
            )}
      </section>
    );
  const folderNodes = [
    ...(self ? [<SceneItem key={`self:${self.id}`} ctx={ctx} scene={self} self />] : []),
    ...foldersIn.map((f) => <FolderItem key={f.id} ctx={ctx} folder={f} />),
  ];
  if (searching || !byKind) {
    const entries: [string, React.ReactNode][] = [
      ...scenesIn.map((s): [string, React.ReactNode] => [s.name, sceneItem(s)]),
      ...filesIn.map((f): [string, React.ReactNode] => [`${f.script.name}.ts`, scriptItem(f)]),
      ...imagesIn.map((a): [string, React.ReactNode] => [a.name, uploadItem(a)]),
      ...soundsIn.map((a): [string, React.ReactNode] => [a.name, uploadItem(a)]),
      ...fontsIn.map((a): [string, React.ReactNode] => [a.name, uploadItem(a)]),
    ].sort(byName(([name]) => name));
    return (
      <>
        {items("Files", [
          ...(showBackpack ? [backpackFolder] : []),
          ...folderNodes,
          ...entries.map(([, node]) => node),
        ])}
        {nothing && empty(needle ? "No matches" : "This folder is empty")}
      </>
    );
  }
  const scriptNodes = [...filesIn, ...nodeScripts].map(scriptItem);
  return (
    <>
      {items("Folders", [...(showBackpack ? [backpackFolder] : []), ...folderNodes])}
      {scenesIn.length > 0 && group("scenes", scenesTitle, scenesIn.length)}
      {scenesIn.length > 0 && showsItems("scenes") && items(scenesTitle, scenesIn.map(sceneItem))}
      {scriptNodes.length > 0 && group("scripts", "Scripts", scriptNodes.length)}
      {scriptNodes.length > 0 && showsItems("scripts") && items("Scripts", scriptNodes)}
      {imagesIn.length > 0 && group("images", "Images", imagesIn.length)}
      {imagesIn.length > 0 && showsItems("images") && items("Images", imagesIn.map(uploadItem))}
      {soundsIn.length > 0 && group("sounds", "Sounds", soundsIn.length)}
      {soundsIn.length > 0 && showsItems("sounds") && items("Sounds", soundsIn.map(uploadItem))}
      {fontsIn.length > 0 && group("fonts", "Fonts", fontsIn.length)}
      {fontsIn.length > 0 && showsItems("fonts") && items("Fonts", fontsIn.map(uploadItem))}
      {nothing && empty("This folder is empty")}
    </>
  );
}
