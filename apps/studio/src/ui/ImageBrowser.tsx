import {
  RiArrowDownSLine,
  RiBrushLine,
  RiEmotionLine,
  RiFolderLine,
  RiImageLine,
  RiLinkM,
  RiProhibitedLine,
  RiUploadLine,
} from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useRef, useState, type MouseEvent } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { Popover, PopoverContent, PopoverTrigger } from "@sprocket/ui/chrome/popover";
import { RowList, RowListItem, type RowListHandle } from "@sprocket/ui/chrome/row-list";
import { fieldBox } from "@sprocket/ui/lib/field";
import { assetIdOf, assetRef, isImage } from "../project/assets.ts";
import { findFolder } from "../project/folders.ts";
import { useStudio } from "../project/store.ts";
import { emojiImage } from "../project/templateKit.ts";
import { pickImages } from "../editor/projects/images.ts";
import { AssetImg } from "./AssetImg.tsx";
import { Pages } from "@sprocket/ui/chrome/pages";
import { BackLabel } from "./BackLabel.tsx";
import { Hint } from "./Hint.tsx";
import { browseItems, itemKey, pathOf, type BrowseItem } from "./imageBrowser.ts";
import { emojiOf, parseImageValue } from "./imageValue.ts";

const EMOJIS = [
  "😀",
  "😎",
  "🤖",
  "👾",
  "👻",
  "🐱",
  "🐶",
  "🐸",
  "🐵",
  "🦊",
  "🐼",
  "🐧",
  "🐟",
  "🐝",
  "🦋",
  "🌳",
  "🌵",
  "🌸",
  "🍎",
  "🍌",
  "🍕",
  "🍩",
  "⭐",
  "🌙",
  "☀️",
  "🔥",
  "💧",
  "⚡",
  "💎",
  "🪙",
  "🔑",
  "🎁",
  "⚽",
  "🏀",
  "🎈",
  "🚀",
  "🚗",
  "✈️",
  "🏠",
  "❤️",
];

export interface ImageBrowserProps {
  /** An asset ref, or "" for none. */
  value: string;
  onChange: (ref: string) => void;
  allowNone?: boolean;
  label: string;
  /** Lets shift- and Cmd/Ctrl-click choose several images, added at once through `onPickMany`. */
  multiple?: boolean;
  onPickMany?: (refs: string[]) => void;
  disabled?: boolean;
  className?: string;
  /** A full-width box showing the picked image's name, for a property, instead of a thumbnail button. */
  field?: boolean;
  id?: string;
  /** Also offers a web link and an emoji, besides the project's images. */
  sources?: boolean;
  /** Shown as Edit while an uploaded image is picked. */
  onEdit?: (assetId: string) => void;
}

/** A thumbnail button that opens a grid of the project's images, by folder, with search and upload. */
export function ImageBrowser({
  label,
  value,
  disabled,
  className,
  field = false,
  id,
  ...rest
}: ImageBrowserProps) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setSession((n) => n + 1);
        setOpen(next);
      }}
    >
      {field ? (
        <PopoverTrigger
          id={id}
          disabled={disabled}
          data-field-control=""
          className={cn(
            fieldBox,
            "flex w-full min-w-0 items-center gap-1.5 pr-0.5 pl-1 text-left text-xs/relaxed outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50",
            className,
          )}
        >
          <ValueSummary value={value} />
        </PopoverTrigger>
      ) : (
        <Hint label={label} side="top">
          <PopoverTrigger
            disabled={disabled}
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={label}
                className={cn("overflow-hidden p-0.5 text-muted-fg", className)}
              />
            }
          >
            {value ? (
              <AssetImg
                src={value}
                alt=""
                draggable={false}
                className="size-full rounded-sm object-contain"
              />
            ) : (
              <RiImageLine />
            )}
          </PopoverTrigger>
        </Hint>
      )}
      <PopoverContent align="start" className="w-80 gap-2 p-2">
        <BrowserBody
          key={session}
          label={label}
          value={value}
          {...rest}
          close={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

function BrowserBody({
  label,
  value,
  onChange,
  allowNone = false,
  multiple = false,
  onPickMany,
  sources = false,
  onEdit,
  close,
}: Omit<ImageBrowserProps, "disabled" | "className" | "field" | "id"> & { close: () => void }) {
  const project = useStudio((s) => s.project);
  const [mode, setMode] = useState<"images" | "link" | "emoji">("images");
  const [path, setPath] = useState(() => pathOf(project, value));
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const folder = path.at(-1);
  const searching = query.trim() !== "";
  const items = browseItems(project, folder, query, allowNone);
  const current = value || (allowNone ? "none" : "");
  // Where the arrows start: what's picked, or the folder that was just left.
  const [start, setStart] = useState(current);
  const keys = items.map(itemKey);
  const at = keys.includes(start) ? start : (keys[0] ?? null);
  const grid = useRef<RowListHandle>(null);
  const many = multiple && !!onPickMany;

  const pick = (ref: string) => {
    onChange(ref);
    close();
  };
  const listsImage = (key: string) => items.some((i) => i.kind === "image" && i.ref === key);
  const activate = (item: BrowseItem) => {
    if (item.kind === "none") pick("");
    else if (item.kind === "image") pick(item.ref);
    else {
      setPath([...path, item.folder.id]);
      setStart("");
    }
  };
  const onCellClick = (e: MouseEvent, item: BrowseItem) => {
    if (many && item.kind === "image") {
      // The list makes ranges and adds to them itself.
      if (e.shiftKey || e.metaKey || e.ctrlKey) return;
      if (chosen.length) {
        e.preventDefault();
        const { ref } = item;
        setChosen(chosen.includes(ref) ? chosen.filter((r) => r !== ref) : [...chosen, ref]);
        return;
      }
    }
    e.preventDefault();
    activate(item);
  };
  const back = () => {
    setStart(`folder:${path.at(-1)}`);
    setPath(path.slice(0, -1));
  };
  const upload = () =>
    void pickImages(folder).then((added) => {
      const refs = added.filter(isImage).map((a) => assetRef(a.id));
      if (!refs.length) return;
      if (many && refs.length > 1) onPickMany!(refs);
      else onChange(refs[0]!);
      close();
    });
  const pressed = (item: BrowseItem) =>
    chosen.length ? item.kind === "image" && chosen.includes(item.ref) : itemKey(item) === current;
  const editing = onEdit && assetIdOf(value);

  if (mode === "link") return <LinkPage value={value} back={() => setMode("images")} pick={pick} />;
  if (mode === "emoji")
    return <EmojiPage value={value} back={() => setMode("images")} pick={pick} />;
  return (
    <>
      <Input
        value={query}
        placeholder="Search images…"
        aria-label="Search images"
        className="h-7 text-xs"
        spellCheck={false}
        onChange={(e) => {
          setQuery(e.target.value);
          setStart("");
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && items.length) {
            e.preventDefault();
            grid.current?.focus(at ?? undefined);
          } else if (e.key === "Enter" && items.length) {
            e.preventDefault();
            activate(items[keys.indexOf(at!)]!);
          }
        }}
      />
      <Pages page={path.length} focus='[data-active="true"]' className="flex flex-col gap-1">
        {folder !== undefined && !searching && (
          <button
            type="button"
            onClick={back}
            className="flex h-7 items-center gap-1 rounded-md px-1.5 text-left outline-none hover:bg-accent/60 focus-visible:bg-accent"
          >
            <BackLabel />
            <span className="ml-auto truncate text-muted-fg">
              {findFolder(project, folder)?.name}
            </span>
          </button>
        )}
        {items.length ? (
          <RowList
            handle={grid}
            role="group"
            aria-label={label}
            layout="grid"
            mode={many ? "multiple" : "none"}
            pickOnMove={false}
            lasso={many}
            value={chosen}
            onValueChange={(next) => setChosen(next.filter(listsImage))}
            active={at}
            onItemKeyDown={(e) => {
              if (e.key !== "Backspace" || !path.length || searching) return;
              e.preventDefault();
              back();
            }}
            className="grid max-h-72 grid-cols-4 gap-1 overflow-y-auto p-0.5 outline-none"
          >
            {items.map((item) => (
              <Cell
                key={itemKey(item)}
                item={item}
                active={itemKey(item) === at}
                pressed={pressed(item)}
                onClick={(e) => onCellClick(e, item)}
              />
            ))}
          </RowList>
        ) : (
          <p className="py-8 text-center text-muted-fg">{searching ? "No matches" : "No images"}</p>
        )}
      </Pages>
      <div className="flex items-center gap-1 border-t pt-2">
        <Button variant="ghost" size="sm" onClick={upload}>
          <RiUploadLine />
          Upload…
        </Button>
        {sources && (
          <>
            <Hint label="Web Link" side="top">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Web Link"
                onClick={() => setMode("link")}
              >
                <RiLinkM />
              </Button>
            </Hint>
            <Hint label="Emoji" side="top">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Emoji"
                onClick={() => setMode("emoji")}
              >
                <RiEmotionLine />
              </Button>
            </Hint>
          </>
        )}
        {editing && !chosen.length && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={() => {
              onEdit(editing);
              close();
            }}
          >
            <RiBrushLine />
            Edit
          </Button>
        )}
        {many && chosen.length > 0 && (
          <Button
            size="sm"
            className="ml-auto"
            onClick={() => {
              onPickMany!(chosen);
              close();
            }}
          >
            Add {chosen.length}
          </Button>
        )}
      </div>
    </>
  );
}

function Cell({
  item,
  active,
  pressed,
  onClick,
}: {
  item: BrowseItem;
  active: boolean;
  pressed: boolean;
  onClick: (e: MouseEvent) => void;
}) {
  const name =
    item.kind === "none" ? "None" : item.kind === "folder" ? item.folder.name : item.asset.name;
  const cell = (
    <RowListItem
      value={itemKey(item)}
      label={name}
      render={<button type="button" />}
      data-active={active}
      aria-pressed={item.kind === "folder" ? undefined : pressed}
      onClick={onClick}
      className="option-card flex min-w-0 flex-col items-center gap-1 rounded-md border border-transparent p-1 outline-none hover:bg-accent/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
    >
      <span className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-sm bg-muted text-muted-fg">
        {item.kind === "image" ? (
          <AssetImg src={item.ref} alt="" draggable={false} className="size-full object-contain" />
        ) : item.kind === "folder" ? (
          <RiFolderLine className="size-6" />
        ) : (
          <RiProhibitedLine className="size-5" />
        )}
      </span>
      <span className="w-full truncate text-center text-[0.625rem]">{name}</span>
    </RowListItem>
  );
  return item.kind === "image" ? (
    <Hint label={name} side="bottom">
      {cell}
    </Hint>
  ) : (
    cell
  );
}

function ValueSummary({ value }: { value: string }) {
  const assets = useStudio((s) => s.project.assets);
  const parsed = parseImageValue(value);
  const emoji = emojiOf(value);
  const name =
    parsed.source === "none"
      ? "None"
      : parsed.source === "asset"
        ? (assets?.find((a) => a.id === parsed.id)?.name ?? "Missing image")
        : emoji
          ? "Emoji"
          : parsed.url;
  return (
    <>
      <span className="flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-muted text-muted-fg [&_svg]:size-3.5">
        {emoji ? (
          <span className="text-sm leading-none">{emoji}</span>
        ) : parsed.source === "none" ? (
          <RiImageLine />
        ) : (
          <AssetImg src={value} alt="" draggable={false} className="size-full object-contain" />
        )}
      </span>
      <span className={cn("min-w-0 flex-1 truncate", parsed.source === "none" && "text-muted-fg")}>
        {name}
      </span>
      <span className="flex size-6 shrink-0 items-center justify-center text-muted-fg">
        <RiArrowDownSLine className="size-3.5" />
      </span>
    </>
  );
}

function PageHeader({ back, title }: { back: () => void; title: string }) {
  return (
    <button
      type="button"
      onClick={back}
      className="flex h-7 items-center gap-1 rounded-md px-1.5 text-left outline-none hover:bg-accent/60 focus-visible:bg-accent"
    >
      <BackLabel />
      <span className="ml-auto truncate text-muted-fg">{title}</span>
    </button>
  );
}

function LinkPage({
  value,
  back,
  pick,
}: {
  value: string;
  back: () => void;
  pick: (ref: string) => void;
}) {
  const parsed = parseImageValue(value);
  const [url, setUrl] = useState(parsed.source === "web" && !emojiOf(value) ? parsed.url : "");
  const use = () => url.trim() && pick(url.trim());
  return (
    <>
      <PageHeader back={back} title="Web Link" />
      <form
        className="flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          use();
        }}
      >
        <Input
          autoFocus
          value={url}
          placeholder="https://"
          aria-label="Image link"
          className="h-7 text-xs"
          spellCheck={false}
          onChange={(e) => setUrl(e.target.value)}
        />
        <Button type="submit" size="sm" disabledWhy={!url.trim() ? "Enter a link" : undefined}>
          Use
        </Button>
      </form>
    </>
  );
}

function EmojiPage({
  value,
  back,
  pick,
}: {
  value: string;
  back: () => void;
  pick: (ref: string) => void;
}) {
  const current = emojiOf(value);
  const [typed, setTyped] = useState("");
  const grid = useRef<RowListHandle>(null);
  const valid = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(typed);
  return (
    <>
      <PageHeader back={back} title="Emoji" />
      <form
        className="flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) pick(emojiImage(typed.trim()));
        }}
      >
        <Input
          value={typed}
          placeholder="Type or paste an emoji"
          aria-label="Emoji"
          className="h-7 text-xs"
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown") return;
            e.preventDefault();
            grid.current?.focus();
          }}
        />
        <Button type="submit" size="sm" disabledWhy={!valid ? "Enter one emoji" : undefined}>
          Use
        </Button>
      </form>
      <RowList
        handle={grid}
        role="group"
        aria-label="Emoji"
        layout="grid"
        active={current && EMOJIS.includes(current) ? current : null}
        className="grid grid-cols-8 gap-0.5"
      >
        {EMOJIS.map((emoji) => (
          <RowListItem
            key={emoji}
            value={emoji}
            render={<button type="button" />}
            aria-label={emoji}
            aria-pressed={emoji === current}
            onClick={() => pick(emojiImage(emoji))}
            className="option-card flex aspect-square items-center justify-center rounded-md border border-transparent text-lg outline-none hover:bg-accent/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            {emoji}
          </RowListItem>
        ))}
      </RowList>
    </>
  );
}
