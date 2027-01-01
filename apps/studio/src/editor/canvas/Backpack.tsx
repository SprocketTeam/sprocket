import { plural } from "@sprocket/lang";
import {
  RiArrowRightSLine,
  RiBriefcase4Line,
  RiCloseLine,
  RiFolderAddLine,
  RiFolderLine,
  RiPencilLine,
  RiSearchLine,
} from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { dropZoneClass } from "@sprocket/ui/blockly";
import { carryBlock } from "../../blocks/carry.ts";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@sprocket/ui/chrome/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@sprocket/ui/chrome/empty";
import { Input } from "@sprocket/ui/chrome/input";
import { Popover, PopoverContent, PopoverTrigger } from "@sprocket/ui/chrome/popover";
import { ScrollArea } from "@sprocket/ui/chrome/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@sprocket/ui/chrome/tooltip";
import * as Blockly from "blockly/core";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { catalogEntry } from "../../extensions/installed.ts";
import { addRequest } from "../../extensions/requests.ts";
import { useStudio } from "../../project/store.ts";
import {
  extensionsToAdd,
  foldersIn,
  moveToFolder,
  moveToNewFolder,
  previewOf,
  registerBackpackTarget,
  removeFromBackpack,
  renameFolder,
  renameInBackpack,
  unpack,
  useBackpack,
  type BlockItem,
  type BackpackKind,
} from "./backpack.ts";
import { BlockPreview } from "./BlockPreview.tsx";
import { notify } from "../shell/notifications.ts";
import { ago, useNow } from "../../time.ts";
import { Hint } from "../../ui/Hint.tsx";
import { InlineRename } from "../../ui/InlineRename.tsx";

const GROUPS: { kind: BackpackKind; title: string }[] = [
  { kind: "script", title: "Events" },
  { kind: "function", title: "Functions" },
  { kind: "stack", title: "Blocks" },
  { kind: "value", title: "Values" },
];

const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function BackpackZone({
  workspace,
  className,
  onSaved,
}: {
  workspace: Blockly.WorkspaceSvg;
  className?: string;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [hot, setHot] = useState(false);
  const saved = useEffectEvent(onSaved);
  const count = useBackpack().length;

  useEffect(
    () =>
      registerBackpackTarget(workspace, () => ref.current, { hot: setHot, saved: () => saved() }),
    [workspace],
  );

  return (
    <div
      ref={ref}
      aria-label="Backpack"
      data-hot={hot || undefined}
      className={cn(
        dropZoneClass,
        "grow border-primary/50 bg-primary/5 text-primary/80",
        "relative data-hot:grow-[1.6] data-hot:border-primary data-hot:bg-primary/15 data-hot:text-fg",
        className,
      )}
    >
      <RiBriefcase4Line />
      {hot && (
        <span className="absolute -top-1.5 -right-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-2xs font-semibold text-primary-fg tabular-nums">
          {count + 1}
        </span>
      )}
    </div>
  );
}

export function Backpack({
  workspace,
  saved,
}: {
  workspace: Blockly.WorkspaceSvg;
  saved: boolean;
}) {
  const items = useBackpack();
  const [open, setOpen] = useState(false);

  const takeOut = (item: BlockItem, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const missing = extensionsToAdd(item);
    if (missing.length) {
      const names = missing.map((id) => catalogEntry(id)?.extension.name ?? id);
      const next = missing.find((id) => catalogEntry(id));
      notify({
        title: "Can't use these blocks here",
        detail: `They need ${new Intl.ListFormat("en").format(names)}, which this project doesn't have.`,
        kind: "warning",
        actions: next
          ? [
              {
                label: `Add ${names[missing.indexOf(next)]}`,
                run: () => addRequest.set({ id: next }),
              },
            ]
          : undefined,
      });
      return;
    }
    setOpen(false);
    Blockly.Events.setGroup(true);
    const at = Blockly.utils.svgMath.screenToWsCoordinates(
      workspace,
      new Blockly.utils.Coordinate(e.clientX, e.clientY),
    );
    const placed = unpack(workspace, item, { at });
    if (!placed) return Blockly.Events.setGroup(false);
    carryBlock(placed.block, e.nativeEvent, {
      dropOnRelease: true,
      onDrop: placed.placeRest,
    });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              aria-label="Backpack"
              data-saved={saved || undefined}
              className={cn(
                "relative flex size-8 items-center justify-center rounded-full border bg-card text-muted-fg shadow-sm transition-[color,background-color,border-color] duration-(--motion-hover) hover:text-fg [&_svg]:size-4",
                "data-saved:border-success data-saved:bg-success/15 data-saved:text-success",
              )}
            />
          }
        >
          {saved ? (
            <span className="text-sm font-semibold tabular-nums">{items.length}</span>
          ) : (
            <RiBriefcase4Line />
          )}
        </TooltipTrigger>
        <TooltipContent side="left">Backpack</TooltipContent>
      </Tooltip>
      <PopoverContent side="left" align="start" className="w-80 gap-2 p-0">
        <BackpackList items={items} onTakeOut={takeOut} />
      </PopoverContent>
    </Popover>
  );
}

function BackpackList({
  items,
  onTakeOut,
}: {
  items: BlockItem[];
  onTakeOut: (item: BlockItem, e: React.PointerEvent) => void;
}) {
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const now = useNow();
  const folders = foldersIn(items);
  const row = (item: BlockItem) => (
    <BackpackRow
      key={item.id}
      item={item}
      now={now}
      folders={folders}
      onNewFolder={() => setRenaming(moveToNewFolder(item.id))}
      onTakeOut={onTakeOut}
    />
  );
  const found = items.filter((i) => i.name.toLowerCase().includes(query.trim().toLowerCase()));

  if (!items.length)
    return (
      <Empty className="p-4">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <RiBriefcase4Line />
          </EmptyMedia>
          <EmptyTitle>Backpack is empty</EmptyTitle>
          <EmptyDescription>
            Drag blocks onto the backpack to keep and reuse them in any project.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );

  return (
    <>
      <div className="flex items-center gap-2 border-b px-3 pt-3 pb-2">
        <p className="text-sm font-medium">Backpack</p>
        <span className="text-muted-fg tabular-nums">{items.length}</span>
      </div>
      <div className="relative px-3">
        <RiSearchLine className="pointer-events-none absolute top-1/2 left-5 size-3.5 -translate-y-1/2 text-muted-fg" />
        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search"
          className="pl-7"
        />
      </div>
      <ScrollArea className="max-h-[60vh]">
        <div className="grid gap-3 px-3 pb-3">
          {!found.length && (
            <Empty className="p-4">
              <EmptyDescription>No matches</EmptyDescription>
            </Empty>
          )}
          {folders.map((folder) => {
            const inside = found.filter((i) => i.folder === folder);
            if (!inside.length) return null;
            return (
              <BackpackFolder
                key={folder}
                name={folder}
                count={inside.length}
                taken={folders}
                renaming={renaming === folder}
                setRenaming={(on) => setRenaming(on ? folder : null)}
              >
                {inside.sort((a, b) => b.savedAt - a.savedAt).map(row)}
              </BackpackFolder>
            );
          })}
          {GROUPS.map(({ kind, title }) => {
            const group = found.filter((i) => i.kind === kind && !i.folder);
            if (!group.length) return null;
            return (
              <section key={kind} className="grid gap-1.5">
                <h3 className="flex gap-1.5 text-[11px] font-medium text-muted-fg">
                  {title} <span className="text-3xs tabular-nums">{group.length}</span>
                </h3>
                {group.sort((a, b) => b.savedAt - a.savedAt).map(row)}
              </section>
            );
          })}
        </div>
      </ScrollArea>
    </>
  );
}

function BackpackFolder({
  name,
  count,
  taken,
  renaming,
  setRenaming,
  children,
}: {
  name: string;
  count: number;
  taken: string[];
  renaming: boolean;
  setRenaming: (on: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <Collapsible defaultOpen render={<section className="grid gap-1.5" />}>
      <div className="group flex h-6 items-center gap-1 text-xs font-medium">
        {renaming ? (
          <>
            <RiFolderLine className="size-3.5 shrink-0 text-muted-fg" />
            <InlineRename
              value={name}
              aria-label="Folder name"
              problem={(next) =>
                next.trim() !== name && taken.includes(next.trim())
                  ? "There's already a folder with this name."
                  : undefined
              }
              onCommit={(next) => {
                renameFolder(name, next);
                setRenaming(false);
              }}
              onCancel={() => setRenaming(false)}
            />
          </>
        ) : (
          <>
            <CollapsibleTrigger className="group/trigger flex min-w-0 flex-1 items-center gap-1 text-left">
              <RiArrowRightSLine className="size-3.5 shrink-0 text-muted-fg transition-transform duration-(--motion-hover) group-data-open/trigger:rotate-90" />
              <RiFolderLine className="size-3.5 shrink-0 text-muted-fg" />
              <span className="truncate">{name}</span>
              <span className="text-3xs text-muted-fg tabular-nums">{count}</span>
            </CollapsibleTrigger>
            <div className="flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
              <Button
                variant="ghost"
                size="icon-xs"
                tooltip="Rename"
                onClick={() => setRenaming(true)}
              >
                <RiPencilLine />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                tooltip="Remove folder and keep its items"
                onClick={() => renameFolder(name)}
              >
                <RiCloseLine />
              </Button>
            </div>
          </>
        )}
      </div>
      <CollapsibleContent className="grid gap-1.5">{children}</CollapsibleContent>
    </Collapsible>
  );
}

function BackpackRow({
  item,
  now,
  folders,
  onNewFolder,
  onTakeOut,
}: {
  item: BlockItem;
  now: number;
  folders: string[];
  onNewFolder: () => void;
  onTakeOut: (item: BlockItem, e: React.PointerEvent) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  return (
    <div className="group grid gap-1.5 rounded-md border bg-background/60 p-2">
      <ItemPreview item={item} onPointerDown={(e) => onTakeOut(item, e)} />
      <div className="flex min-w-0 items-center gap-1">
        <div className="grid min-w-0 flex-1">
          {renaming ? (
            <InlineRename
              value={item.name}
              aria-label="Name"
              className="font-medium"
              onCommit={(name) => {
                renameInBackpack(item.id, name);
                setRenaming(false);
              }}
              onCancel={() => setRenaming(false)}
            />
          ) : (
            <Hint label={item.name}>
              <p className="max-w-full justify-self-start truncate font-medium">{item.name}</p>
            </Hint>
          )}
          <p className="text-[11px] text-muted-fg">
            {plural(item.count, "block")},{" "}
            <Hint label={fullDate.format(item.savedAt)}>
              <time dateTime={new Date(item.savedAt).toISOString()}>{ago(item.savedAt, now)}</time>
            </Hint>
          </p>
        </div>
        <div className="flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 has-data-open:opacity-100">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-xs" tooltip="Move to Folder" />}
            >
              <RiFolderAddLine />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {folders
                .filter((folder) => folder !== item.folder)
                .map((folder) => (
                  <DropdownMenuItem key={folder} onClick={() => moveToFolder(item.id, folder)}>
                    <RiFolderLine /> {folder}
                  </DropdownMenuItem>
                ))}
              <DropdownMenuItem onClick={onNewFolder}>
                <RiFolderAddLine /> New Folder
              </DropdownMenuItem>
              {item.folder && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => moveToFolder(item.id)}>
                    <RiCloseLine /> Remove from Folder
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="ghost" size="icon-xs" tooltip="Rename" onClick={() => setRenaming(true)}>
            <RiPencilLine />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            tooltip="Remove from backpack"
            onClick={() => removeFromBackpack(item.id)}
          >
            <RiCloseLine />
          </Button>
        </div>
      </div>
    </div>
  );
}

function ItemPreview({
  item,
  onPointerDown,
}: {
  item: BlockItem;
  onPointerDown: (e: React.PointerEvent) => void;
}) {
  const theme = useStudio((s) => s.blockTheme);
  const svg = useMemo(() => previewOf(item, theme), [item, theme]);
  return (
    <Hint label="Drag onto the canvas, or click to pick up">
      <div
        role="button"
        tabIndex={-1}
        onPointerDown={onPointerDown}
        className="max-h-28 cursor-drag overflow-hidden rounded bg-muted/40 p-1.5 select-none active:cursor-dragging"
      >
        {svg ? <BlockPreview svg={svg} /> : <p className="px-1 py-2 text-muted-fg">{item.name}</p>}
      </div>
    </Hint>
  );
}
