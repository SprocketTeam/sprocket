import { RiDeleteBinLine, RiFileCopyLine, RiScissorsCutLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { assetsOf, findAsset, isFont, isImage, isSound } from "../../../project/assets.ts";
import { slicerImage } from "../slicer/slicerTarget.ts";
import { byName, childFolders, foldersOf, kindOf, placeOf } from "../../../project/folders.ts";
import { useBackpackItems } from "../../../project/backpackStore.ts";
import { allScripts, findFile, mainFile, type ScriptKind } from "../../../project/model.ts";
import { projectSceneWord } from "../../../project/appProject.ts";
import { shownSceneId, store, useStudio } from "../../../project/store.ts";
import type { Project } from "../../../project/model.ts";
import { assetRequest } from "../../scene/sceneMenu.ts";
import { AssetRows } from "./AssetRows.tsx";
import type { AssetsContext } from "./assetsContext.ts";
import { ContextMenu, ContextMenuTrigger } from "@sprocket/ui/chrome/context-menu";
import { RowList, type RowListHandle } from "@sprocket/ui/chrome/row-list";
import { isTyping, pickedForMenu } from "@sprocket/ui/lib/row-list";
import { spotlight } from "@sprocket/ui/lib/spotlight";
import { SoundPreviewDialog } from "../../../ui/WaveformPlayer.tsx";
import { rowAt } from "../hierarchy/reveal.ts";
import { SelectionBar, SelectionButton } from "../hierarchy/SelectionBar.tsx";
import { useSetting } from "../../../settings.ts";
import { rowKey } from "../../../ui/rowKeys.ts";
import { dropAt, pickedAssets, shownAssets } from "./assetPicks.ts";
import { countsIn } from "./assetCounts.ts";
import { ItemMenu } from "./ItemMenu.tsx";
import { openQuickLook } from "../preview.ts";
import { hasMenu, openAsset, previewedSound } from "./openAsset.ts";
import { SelectionMenu } from "./SelectionMenu.tsx";
import { AssetsMenu } from "./AssetsMenu.tsx";
import { AssetsToolbar } from "./AssetsToolbar.tsx";
import { deleteFiles, deleteFromBackpack } from "../../shell/deleteFiles.ts";
import { deletable } from "./manyItems.ts";
import { BACKPACK, placeAbove, places, sceneHome } from "./places.ts";
import {
  remember,
  savedSort,
  savedView,
  SORT_KEY,
  VIEW_KEY,
  type Sort,
  type View,
} from "./preferences.ts";
import { assetDnd } from "./assetDnd.ts";
import { hasFiles, takeFiles, useFileDrop } from "./useFileDrop.ts";

// Where Reveal in Assets goes: the item's folder, or its scene when it's a subscene.
function revealTarget(project: Project, id: string) {
  const asked = project.scenes.find((s) => s.id === id);
  const folder =
    asked?.parent ??
    asked?.folder ??
    findFile(project, id)?.folder ??
    assetsOf(project).find((a) => a.id === id)?.folder ??
    foldersOf(project).find((f) => f.id === id)?.parent;
  return { folder: placeOf(project, folder) };
}

/** Finder for Sprocket: one folder of the project's scenes, scripts, images and sounds at a time. */
export function AssetsPanel() {
  const project = useStudio((s) => s.project);
  const workspace = useStudio((s) => s.workspace);
  const sceneId = useStudio(shownSceneId);
  const inspecting = useStudio((s) => s.inspecting);
  const [filter, setFilter] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [closed, setClosed] = useState(new Set<string>());
  const [view, setView] = useState<View>(savedView);
  const [sort, setSort] = useState<Sort>(savedSort);
  const [place, setPlace] = useState(() => places.get(workspace));
  const [placeWorkspace, setPlaceWorkspace] = useState(workspace);
  const backpack = useBackpackItems();
  const showBackpack = useSetting("files.showBackpack");
  const request = assetRequest.useValue();
  const picked = pickedAssets.useValue();
  const preview = previewedSound.useValue();
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const list = useRef<RowListHandle>(null);
  const counts = useMemo(() => countsIn(project), [project]);

  if (placeWorkspace !== workspace) {
    setPlaceWorkspace(workspace);
    setPlace(places.get(workspace));
  }

  const inBackpack = place === BACKPACK;
  // A folder that's gone counts as the top level.
  const current = inBackpack ? undefined : placeOf(project, place);

  const go = (next: string | undefined) => {
    setPlace(next);
    if (next === undefined) places.delete(workspace);
    else places.set(workspace, next);
    setFilter("");
  };

  // The keyboard stays in the list, on the folder it came out of.
  const up = () => {
    const left = inBackpack ? BACKPACK : current;
    if (!left) return;
    go(inBackpack ? undefined : placeAbove(project, current));
    requestAnimationFrame(() => {
      pickedAssets.set([left]);
      list.current?.focus(left);
    });
  };

  const goInside = (next: string | undefined) => {
    const inList = !!document.activeElement?.closest("[data-assets]");
    go(next);
    if (inList) requestAnimationFrame(() => list.current?.focus());
  };

  const needle = filter.trim().toLowerCase();
  const matches = (text: string) => !needle || text.toLowerCase().includes(needle);
  const searching = !!needle && !inBackpack;
  const everywhere = (folder: string | undefined) =>
    searching || placeOf(project, folder) === current;
  // A scene's subscenes list inside it, except when searching, which lists every match flat.
  const scenesIn = project.scenes.filter(
    (s) => (searching || sceneHome(project, s) === current) && matches(s.name),
  );
  // Inside a scene, the scene itself comes first, so it can still be opened.
  const self = searching ? undefined : project.scenes.find((s) => s.id === current);
  const imagesIn = assetsOf(project).filter(
    (a) => isImage(a) && everywhere(a.folder) && matches(a.name),
  );
  const soundsIn = assetsOf(project).filter(
    (a) => isSound(a) && everywhere(a.folder) && matches(a.name),
  );
  const fontsIn = assetsOf(project).filter(
    (a) => isFont(a) && everywhere(a.folder) && matches(a.name),
  );
  const filesIn = allScripts(project).filter(
    (r) => r.file && everywhere(r.file.folder) && matches(`${r.script.name}.ts`),
  );
  // A base's script has no folder: it shows under Scripts at the top level.
  const nodeScripts =
    current === undefined && !searching && !inBackpack
      ? allScripts(project).filter((r) => !r.file && matches(`${r.script.name}.ts`))
      : [];
  const foldersIn = (searching ? foldersOf(project) : childFolders(project, current))
    .filter((f) => matches(f.name))
    .sort(byName((f) => f.name));
  const packed = backpack.filter((i) => matches(i.name));
  const mainFileId = mainFile(project)?.id;
  const grid = view === "grid";
  const byKind = sort === "kind" && !searching;

  const topLevel = current === undefined && !searching;
  const visible = new Set(
    inBackpack
      ? packed.map((i) => i.id)
      : [
          ...(topLevel && showBackpack ? [BACKPACK] : []),
          ...(self ? [self.id] : []),
          ...foldersIn.map((f) => f.id),
          ...scenesIn.map((s) => s.id),
          ...[...filesIn, ...nodeScripts].map((r) => r.script.id),
          ...imagesIn.map((a) => a.id),
          ...soundsIn.map((a) => a.id),
          ...fontsIn.map((a) => a.id),
        ],
  );
  useLayoutEffect(() => shownAssets.set(visible));
  const chosen = picked.filter((id) => visible.has(id));
  const movable = chosen.filter((id) => kindOf(project, id));
  const scope = `${workspace}:${place ?? ""}`;
  useEffect(() => pickedAssets.set([]), [scope]);

  // Reveal in Assets: go to its folder, clear the filter, then focus (or rename) the item.
  const [revealed, setRevealed] = useState<number>();
  if (request && request.seq !== revealed) {
    setRevealed(request.seq);
    const { folder } = revealTarget(project, request.id);
    setPlace(folder);
    if (!request.quiet) {
      setFilter("");
      setClosed(new Set());
    }
    if (request.rename) setRenaming(request.id);
  }
  useEffect(() => {
    if (!request) return;
    const { folder } = revealTarget(store.state.project, request.id);
    if (folder === undefined) places.delete(store.state.workspace);
    else places.set(store.state.workspace, folder);
    pickedAssets.set([request.id]);
    requestAnimationFrame(() => {
      list.current?.reveal(request.id);
      if (!request.rename && !request.quiet)
        spotlight(document.querySelector(`[data-assets] [data-id="${CSS.escape(request.id)}"]`));
      if (!request.rename && !request.quiet) list.current?.focus(request.id);
    });
  }, [request]);

  const { dropping, endFileDrop, ...fileDrop } = useFileDrop(current);
  const dnd = assetDnd({
    grid,
    byKind,
    current,
    inBackpack,
    endFileDrop,
    group: (id) => {
      const all = pickedAssets.get().filter((other) => shownAssets.get().has(other));
      if (all.length < 2 || !all.includes(id)) return [id];
      return all.filter((other) => kindOf(store.state.project, other));
    },
  });

  if (!project.scenes.length && !project.files?.length)
    return (
      <p className="p-3 text-xs text-muted-fg">
        Add a {projectSceneWord(project)} in the {projectSceneWord(project, { capital: true })}{" "}
        panel to start.
      </p>
    );

  const changeView = (next: View) => {
    setView(next);
    remember(VIEW_KEY, next);
  };

  const changeSort = (next: Sort) => {
    setSort(next);
    remember(SORT_KEY, next);
  };

  const toggle = (group: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });

  const newFolder = (parent?: string) => {
    const id = store.addFolder(parent);
    setRenaming(id);
  };

  const placeHere = (id: string, name: string) => {
    if (current !== undefined) store.moveToFolder(id, { folder: current }, name);
    setRenaming(id);
  };

  const sceneAdded = (id: string) =>
    placeHere(id, project.scenes.find((s) => s.id === id)?.name ?? projectSceneWord(project));

  const newFile = (kind?: ScriptKind) => {
    const id = store.addFile(current, kind);
    setRenaming(id);
  };

  const remove = (ids: string[]) => {
    const gone = deletable(store.state.project, ids, inBackpack);
    if (inBackpack) deleteFromBackpack(gone);
    else deleteFiles(gone);
  };

  const paste = (folder?: string) => {
    if (inBackpack) return;
    const ids = store.pasteFiles(folder ?? current);
    const lead = ids.at(-1);
    if (!lead || (folder !== undefined && folder !== current)) return;
    pickedAssets.set(ids);
    requestAnimationFrame(() => list.current?.focus(lead));
  };

  const clip = (action: "cut" | "copy" | "paste") => {
    if (action === "paste") paste();
    else if (movable.length && !inBackpack)
      store[action === "cut" ? "cutFiles" : "copyFiles"](movable);
  };

  // The menu bar's Cut, Copy, and Paste.
  const onClip = (e: React.ClipboardEvent, action: "cut" | "copy" | "paste") => {
    if (isTyping(e.target)) return;
    e.preventDefault();
    clip(action);
  };

  const ctx: AssetsContext = {
    project,
    grid,
    searching,
    renaming,
    setRenaming,
    place: current,
    go: goInside,
    paste,
    counts,
    dnd,
    sceneId,
    mainFileId,
  };

  const onItemKeyDown = (e: KeyboardEvent, id: string) => {
    const act = rowKey(e);
    if (!act && (e.altKey || e.metaKey || e.ctrlKey)) return;
    // The Backpack's folder has no name to change, so Enter opens it either way.
    if (act === "rename" && hasMenu(id)) setRenaming(id);
    else if (act && e.key !== "F2") openAsset(ctx, id, true);
    else if (e.key === "Delete" || e.key === "Backspace")
      remove(chosen.includes(id) ? chosen : [id]);
    else if (e.key !== " " || chosen.length > 1 || !openQuickLook(id)) return;
    e.preventDefault();
  };

  return (
    <div
      className={cn(
        "relative flex size-full flex-col text-sm",
        dropping && "outline-2 -outline-offset-2 outline-info",
      )}
      onDragEnter={fileDrop.onDragEnter}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        takeFiles(e);
        e.dataTransfer.dropEffect = "copy";
        dropAt.set(null);
      }}
      onDragLeave={fileDrop.onDragLeave}
      onDrop={fileDrop.onDrop}
      onKeyDown={(e) => {
        // Menus portal out, but their events still bubble here through React.
        if (!e.currentTarget.contains(e.target as Node)) return;
        if (
          e.defaultPrevented ||
          (e.target instanceof Element && e.target.closest("input, textarea"))
        )
          return;
        const goUp = e.altKey
          ? e.key === "ArrowUp"
          : e.key === "Backspace" &&
            e.target instanceof Element &&
            e.target.matches("[data-assets]");
        if (!goUp) return;
        e.preventDefault();
        up();
      }}
    >
      <AssetsToolbar
        filter={filter}
        setFilter={setFilter}
        grid={grid}
        changeView={changeView}
        sort={sort}
        changeSort={changeSort}
        inBackpack={inBackpack}
        current={current}
        newFile={newFile}
        newFolder={newFolder}
        onSceneAdded={sceneAdded}
        inspecting={inspecting}
        project={project}
        go={go}
        dnd={dnd}
      />
      <SelectionBar
        count={chosen.length}
        onClear={() => {
          pickedAssets.set([]);
          list.current?.focus(chosen.at(-1));
        }}
      >
        {!inBackpack && (
          <>
            <SelectionButton
              label="Cut"
              icon={<RiScissorsCutLine />}
              disabledWhy={!movable.length ? "None of these can be cut" : undefined}
              onClick={() => store.cutFiles(movable)}
            />
            <SelectionButton
              label="Copy"
              icon={<RiFileCopyLine />}
              disabledWhy={!movable.length ? "None of these can be copied" : undefined}
              onClick={() => store.copyFiles(movable)}
            />
          </>
        )}
        <SelectionButton
          label="Delete"
          icon={<RiDeleteBinLine />}
          disabledWhy={
            deletable(project, chosen, inBackpack).length
              ? undefined
              : "None of these can be deleted"
          }
          onClick={() => remove(chosen)}
        />
      </SelectionBar>
      <ContextMenu
        onTarget={(target) => {
          const id = rowAt(target);
          setMenuFor(id && hasMenu(id) ? id : null);
          if (id) pickedAssets.set(pickedForMenu(chosen, id));
        }}
      >
        <ContextMenuTrigger
          render={
            <RowList
              data-assets
              handle={list}
              tabIndex={-1}
              role="listbox"
              aria-label="Assets"
              aria-multiselectable
              mode="multiple"
              layout={view}
              lasso
              value={picked}
              onValueChange={(next) => pickedAssets.set(next)}
              onItemKeyDown={onItemKeyDown}
              className="scroll-fade min-h-0 flex-1 overflow-auto py-1 outline-none"
              {...dnd.rootDrop}
              onCut={(e) => onClip(e, "cut")}
              onCopy={(e) => onClip(e, "copy")}
              onPaste={(e) => onClip(e, "paste")}
              onFocus={(e) => {
                const id = e.target instanceof HTMLElement ? e.target.dataset.id : undefined;
                if (!id) return;
                const asset = findAsset(store.state.project, id);
                slicerImage.set(asset && isImage(asset) ? id : null);
              }}
              onKeyDown={(e) => {
                if (e.target instanceof Element && e.target.closest("input, textarea")) return;
                const action = ({ x: "cut", c: "copy", v: "paste" } as const)[e.key.toLowerCase()];
                if (action && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) clip(action);
                else if (e.key === "Escape" && picked.length) pickedAssets.set([]);
                else if (
                  e.target === e.currentTarget &&
                  chosen.length > 0 &&
                  (e.key === "Delete" || (e.key === "Backspace" && (e.metaKey || e.ctrlKey)))
                )
                  remove(chosen);
                else return;
                e.preventDefault();
              }}
            >
              <AssetRows
                ctx={ctx}
                inBackpack={inBackpack}
                showBackpack={topLevel && showBackpack}
                self={self}
                byKind={byKind}
                needle={needle}
                closed={closed}
                toggle={toggle}
                packed={packed}
                foldersIn={foldersIn}
                scenesIn={scenesIn}
                filesIn={filesIn}
                nodeScripts={nodeScripts}
                imagesIn={imagesIn}
                soundsIn={soundsIn}
                fontsIn={fontsIn}
              />
              <div aria-hidden className="h-6" />
            </RowList>
          }
        />
        {menuFor && chosen.length > 1 ? (
          <SelectionMenu
            project={project}
            ids={chosen}
            inBackpack={inBackpack}
            onPaste={paste}
            onDelete={() => remove(chosen)}
          />
        ) : menuFor ? (
          <ItemMenu
            ctx={ctx}
            id={menuFor}
            newFolder={(parent) => {
              go(parent);
              newFolder(parent);
            }}
          />
        ) : (
          <AssetsMenu
            inBackpack={inBackpack}
            current={current}
            view={view}
            changeView={changeView}
            sort={sort}
            changeSort={changeSort}
            chosen={chosen}
            onAdded={setRenaming}
            onPaste={paste}
          />
        )}
      </ContextMenu>
      <SoundPreviewDialog id={preview} onClose={() => previewedSound.set(null)} />
    </div>
  );
}
