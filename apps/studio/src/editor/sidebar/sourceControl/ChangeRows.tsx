import {
  RiBracesLine,
  RiFileCodeLine,
  RiFileLine,
  RiFolder3Line,
  RiImageLine,
  RiNodeTree,
  RiPaintBrushLine,
  RiShapesLine,
  type RemixiconComponentType,
} from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { SidebarMenuItem } from "@sprocket/ui/chrome/sidebar";
import { changeGroups, type ChangeRow } from "../../../project/git/moves.ts";
import type { GitChange } from "../../../project/git/repo.ts";
import type { FileLabel } from "../../../project/git/tree.ts";
import { copyText } from "../../../ui/copy.ts";
import { Hint } from "../../../ui/Hint.tsx";
import { openDiff } from "../../shell/dock/dock.ts";
import { Row } from "./Row.tsx";
import { STATUS } from "./rowStyles.ts";

const KIND: Record<ChangeRow["kind"], { letter: string; label: string; className: string }> = {
  added: { letter: "A", label: "Added", className: "text-success" },
  modified: { letter: "M", label: "Modified", className: "text-warning" },
  deleted: { letter: "D", label: "Deleted", className: "text-destructive" },
  renamed: { letter: "R", label: "Renamed or moved", className: "text-info" },
};

const ICONS: Record<FileLabel["kind"], { Icon: RemixiconComponentType; className: string }> = {
  project: { Icon: RiBracesLine, className: "text-warning" },
  scene: { Icon: RiNodeTree, className: "text-muted-fg" },
  node: { Icon: RiShapesLine, className: "text-muted-fg" },
  script: { Icon: RiFileCodeLine, className: "text-info" },
  baseScript: { Icon: RiFileCodeLine, className: "text-info" },
  base: { Icon: RiFolder3Line, className: "text-muted-fg" },
  folder: { Icon: RiFolder3Line, className: "text-muted-fg" },
  style: { Icon: RiPaintBrushLine, className: "text-success" },
  asset: { Icon: RiImageLine, className: "text-muted-fg" },
  bytes: { Icon: RiImageLine, className: "text-muted-fg" },
  other: { Icon: RiFileLine, className: "text-muted-fg" },
};

interface Shown {
  diff: { from?: string; to: string };
  title: string;
  actions?: (paths: string[]) => React.ReactNode;
  menu?: (paths: string[]) => React.ReactNode;
}

/** The changed files, with a scene's nodes under it. */
export function ChangeRows({ changes, ...shown }: Shown & { changes: GitChange[] }) {
  return changeGroups(changes).map((group) => (
    <Group key={group.scene ?? "files"} scene={group.scene} rows={group.rows} {...shown} />
  ));
}

function Group({ scene, rows, ...shown }: Shown & { scene?: string; rows: ChangeRow[] }) {
  return (
    <>
      {scene !== undefined && rows[0]?.label.kind !== "scene" && (
        <li className="flex h-6 items-center gap-1.5 px-2 text-xs text-muted-fg">
          <RiNodeTree className="size-4 shrink-0" />
          <span className="min-w-0 truncate">{scene}</span>
        </li>
      )}
      {rows.map((row) => (
        <ChangeItem key={row.path} row={row} {...shown} />
      ))}
    </>
  );
}

function ChangeItem({ row, diff, title, actions, menu }: Shown & { row: ChangeRow }) {
  const { path, paths, label, from: was } = row;
  const kind = KIND[row.kind];
  const { Icon, className } = ICONS[label.kind];
  const open = () =>
    openDiff({ id: path, kind: "file", ...diff, ...(was && { was }) }, `${label.name} (${title})`);
  const note = row.nodes
    ? `${row.nodes} ${row.nodes === 1 ? "node" : "nodes"}`
    : row.inside
      ? ""
      : label.place;
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<SidebarMenuItem />}>
        <Row
          id={`${title}:${path}`}
          onClick={open}
          actions={actions?.(paths)}
          label={label.name}
          hint={was ? `${was} → ${path}` : path}
          inside={row.inside}
        >
          <Icon className={cn("size-4 shrink-0", className)} />
          <span className={cn("min-w-0 truncate", row.kind === "deleted" && "line-through")}>
            {label.name}
          </span>
          <span className="min-w-0 shrink-[8] truncate text-[11px] text-muted-fg">{note}</span>
          <Hint label={kind.label}>
            <span className={cn(STATUS, "ml-auto", kind.className)}>{kind.letter}</span>
          </Hint>
        </Row>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={open}>Open Changes</ContextMenuItem>
        {menu?.(paths)}
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => copyText(path)}>Copy Path</ContextMenuItem>
        <ContextMenuItem onClick={() => copyText(label.name)}>Copy Name</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
