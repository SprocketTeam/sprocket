import { RiAddLine, RiArrowRightSLine, RiProhibitedLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useRef, useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { Popover, PopoverContent, PopoverTrigger } from "@sprocket/ui/chrome/popover";
import { assetRef, isImage } from "../../../project/assets.ts";
import { cutsBySheet } from "../../../project/cutSheet.ts";
import { useStudio } from "../../../project/store.ts";
import { AssetImg } from "../../../ui/AssetImg.tsx";
import { Hint } from "../../../ui/Hint.tsx";
import { pickRows } from "./imagePick.ts";

/** A + that lists the project's images, with the frames cut from each under it. */
export function ImagePick({
  label,
  onPick,
  allowNone,
}: {
  label: string;
  onPick: (ref: string) => void;
  allowNone?: boolean;
}) {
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
      <Hint label={label} side="top">
        <PopoverTrigger
          render={
            <Button variant="ghost" size="icon-xs" className="text-muted-fg" aria-label={label} />
          }
        >
          <RiAddLine />
        </PopoverTrigger>
      </Hint>
      <PopoverContent align="start" className="w-64 gap-1 p-1">
        <PickList
          key={session}
          label={label}
          allowNone={allowNone}
          onPick={(ref) => {
            setOpen(false);
            onPick(ref);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

const NONE = "";

function PickList({
  label,
  allowNone,
  onPick,
}: {
  label: string;
  allowNone?: boolean;
  onPick: (ref: string) => void;
}) {
  const project = useStudio((s) => s.project);
  const images = (project.assets ?? []).filter(isImage);
  const cuts = cutsBySheet(project);
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const rows = pickRows(images, cuts, query, opened);
  const ids = [...(allowNone && !query.trim() ? [NONE] : []), ...rows.map((r) => r.asset.id)];
  const [active, setActive] = useState<string | undefined>(ids[0]);
  const shown = active !== undefined && ids.includes(active) ? active : ids[0];
  const hover = useRef(0);

  const toggle = (id: string, on: boolean) =>
    setOpened((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const pick = (id: string) => onPick(id === NONE ? "" : assetRef(id));
  const go = (id: string | undefined) => {
    if (id === undefined) return;
    setActive(id);
    document.getElementById(rowId(id))?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = shown === undefined ? -1 : ids.indexOf(shown);
    const row = rows.find((r) => r.asset.id === shown);
    if (e.key === "ArrowDown") go(ids[Math.min(ids.length - 1, at + 1)]);
    else if (e.key === "ArrowUp") go(ids[Math.max(0, at - 1)]);
    else if (e.key === "Enter" && shown !== undefined) pick(shown);
    else if (e.key === "ArrowRight" && row?.cuts) {
      if (row.open) go(ids[at + 1]);
      else toggle(row.asset.id, true);
    } else if (e.key === "ArrowLeft" && row && (row.open || row.parent)) {
      if (row.parent) go(row.parent);
      else toggle(row.asset.id, false);
    } else return;
    e.preventDefault();
  };

  return (
    <>
      <Input
        autoFocus
        role="combobox"
        aria-expanded
        aria-controls="image-pick-list"
        aria-activedescendant={shown === undefined ? undefined : rowId(shown)}
        aria-label={label}
        placeholder="Search…"
        className="h-7 text-xs"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <ul
        id="image-pick-list"
        role="tree"
        aria-label={label}
        className="max-h-72 overflow-y-auto"
        onPointerLeave={() => clearTimeout(hover.current)}
      >
        {allowNone && !query.trim() && (
          <Row id={NONE} active={shown === NONE} onActive={setActive} onPick={pick}>
            <RiProhibitedLine className="size-5 shrink-0 p-0.5 text-muted-fg" />
            <span className="truncate">None</span>
          </Row>
        )}
        {rows.map((row) => (
          <Row
            key={row.asset.id}
            id={row.asset.id}
            active={shown === row.asset.id}
            level={row.parent ? 2 : 1}
            expanded={row.cuts ? row.open : undefined}
            onActive={(id) => {
              setActive(id);
              clearTimeout(hover.current);
              if (row.cuts && !row.open)
                hover.current = window.setTimeout(() => toggle(row.asset.id, true), 400);
            }}
            onPick={pick}
          >
            {row.cuts > 0 ? (
              <button
                type="button"
                tabIndex={-1}
                aria-label={row.open ? "Collapse" : "Expand"}
                className="-ml-1 grid size-4 shrink-0 place-items-center rounded-sm text-muted-fg hover:bg-fg/10"
                onClick={(e) => {
                  e.stopPropagation();
                  clearTimeout(hover.current);
                  toggle(row.asset.id, !row.open);
                }}
              >
                <RiArrowRightSLine
                  className={cn("size-3.5 transition-transform", row.open && "rotate-90")}
                />
              </button>
            ) : (
              !row.parent && <span className="-ml-1 size-4 shrink-0" />
            )}
            <AssetImg
              src={assetRef(row.asset.id)}
              alt=""
              draggable={false}
              className="size-5 shrink-0 rounded-sm object-contain"
            />
            <span className="truncate">{row.asset.name}</span>
          </Row>
        ))}
        {!ids.length && (
          <li className="px-2 py-3 text-center text-muted-fg">
            {query.trim() ? "No matches" : "No images"}
          </li>
        )}
      </ul>
    </>
  );
}

const rowId = (id: string) => `image-pick-${id || "none"}`;

function Row({
  id,
  active,
  level = 1,
  expanded,
  onActive,
  onPick,
  children,
}: {
  id: string;
  active: boolean;
  level?: number;
  expanded?: boolean;
  onActive: (id: string) => void;
  onPick: (id: string) => void;
  children: React.ReactNode;
}) {
  return (
    <li
      id={rowId(id)}
      role="treeitem"
      aria-level={level}
      aria-expanded={expanded}
      aria-selected={active}
      className={cn(
        "flex h-7 cursor-default items-center gap-1.5 rounded-md px-2 text-xs select-none",
        level > 1 && "pl-8",
        active && "bg-fg/10",
      )}
      onPointerEnter={() => onActive(id)}
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => onPick(id)}
    >
      {children}
    </li>
  );
}
