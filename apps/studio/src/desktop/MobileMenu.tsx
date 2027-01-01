import { RiArrowDownSLine, RiArrowLeftSLine, RiArrowRightSLine } from "@remixicon/react";
import { useState, type ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Pages } from "@sprocket/ui/chrome/pages";
import { PALETTE_COMMANDS } from "../editor/shell/commandPalette.ts";
import { buildMenu, type MenuNode } from "./menuModel.ts";
import { useMenuContext } from "./useMenuContext.ts";
import { GearMark } from "../ui/GearMark.tsx";

type Sub = Extract<MenuNode, { kind: "submenu" }>;
type Check = Extract<MenuNode, { kind: "check" }>;

const row =
  "min-h-9 text-sm data-disabled:pointer-events-auto [&_svg:not([class*='size-'])]:size-4";
const breaks = (n: MenuNode) =>
  (n.kind === "native" && n.item === "Separator") || (n.kind === "item" && !!n.label);

const why = (node: { enabled: boolean; disabledWhy?: string }) =>
  node.enabled ? undefined : node.disabledWhy;

function trail(root: MenuNode[], path: string[]): Sub[] {
  const subs: Sub[] = [];
  let items = root;
  for (const id of path) {
    const next = items.find((n): n is Sub => n.kind === "submenu" && n.id === id);
    if (!next) break;
    subs.push(next);
    items = next.items;
  }
  return subs;
}

/** The menubar as one menu for narrow screens: a menu or submenu opens in place of the list. */
export function MobileMenu({ onOpenPalette }: { onOpenPalette: (query: string) => void }) {
  "use no memo";
  const context = useMenuContext(() => onOpenPalette(PALETTE_COMMANDS));
  // Opening re-renders, so the menus are built fresh from state React can't see.
  const [, setOpen] = useState(false);
  const nodes = buildMenu({ ...context, textFocus: false }, { platform: "web" });
  return (
    <DropdownMenu onOpenChange={setOpen}>
      <DropdownMenuTrigger
        aria-label="Menu"
        className="flex h-8 items-center gap-0.5 rounded-md px-1.5 outline-hidden hover:bg-accent aria-expanded:bg-accent"
      >
        <GearMark className="size-5" />
        <RiArrowDownSLine className="size-3.5 text-muted-fg" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={4} className="w-64 overflow-hidden">
        <Levels nodes={nodes} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Mounts with the popup, so each opening starts at the top level.
function Levels({ nodes }: { nodes: MenuNode[] }) {
  "use no memo";
  const [path, setPath] = useState<string[]>([]);
  const subs = trail(nodes, path);
  const current = subs.at(-1);
  const ids = subs.map((s) => s.id);
  const back = () => setPath(ids.slice(0, -1));
  return (
    <div className="max-h-[calc(min(70dvh,var(--available-height))-0.5rem)] overflow-x-hidden overflow-y-auto">
      <Pages
        page={ids.join("/")}
        focus="[role^=menuitem]:not([data-disabled])"
        onBack={current ? back : undefined}
        className="flex flex-col"
      >
        {current && (
          <>
            <DropdownMenuItem className={row} closeOnSelect={false} onClick={back}>
              <RiArrowLeftSLine className="text-muted-fg" />
              <span className="truncate">{current.text}</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <List nodes={current ? current.items : nodes} enter={(sub) => setPath([...ids, sub.id])} />
      </Pages>
    </div>
  );
}

type Enter = (sub: Sub) => void;

function List({ nodes, enter }: { nodes: MenuNode[]; enter: Enter }) {
  "use no memo";
  const out: ReactNode[] = [];
  let i = 0;
  while (i < nodes.length) {
    const node = nodes[i];
    if (node.kind === "item" && node.label) {
      let end = i + 1;
      while (end < nodes.length && !breaks(nodes[end])) end++;
      out.push(
        <DropdownMenuGroup key={node.id}>
          <DropdownMenuLabel>{node.text}</DropdownMenuLabel>
          <List nodes={nodes.slice(i + 1, end)} enter={enter} />
        </DropdownMenuGroup>,
      );
      i = end;
    } else if (node.kind === "check" && node.radio) {
      const radios: Check[] = [];
      while (i < nodes.length) {
        const next = nodes[i];
        if (next.kind !== "check" || !next.radio) break;
        radios.push(next);
        i++;
      }
      out.push(
        <DropdownMenuRadioGroup
          key={node.id}
          value={radios.find((r) => r.checked)?.id ?? ""}
          onValueChange={(id) => radios.find((r) => r.id === id)?.run()}
        >
          {radios.map((r) => (
            <DropdownMenuRadioItem
              key={r.id}
              value={r.id}
              disabled={!r.enabled}
              disabledWhy={why(r)}
              closeOnSelect
              className={row}
            >
              {r.icon && <r.icon />}
              <span className="truncate">{r.text}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>,
      );
    } else {
      out.push(renderNode(node, i, enter));
      i++;
    }
  }
  return out;
}

function renderNode(node: MenuNode, index: number, enter: Enter): ReactNode {
  switch (node.kind) {
    case "native":
      return node.item === "Separator" ? (
        <DropdownMenuSeparator key={`separator:${index}`} />
      ) : null;
    case "item":
      return (
        <DropdownMenuItem
          key={node.id}
          disabled={!node.enabled}
          disabledWhy={why(node)}
          variant={node.destructive ? "destructive" : undefined}
          className={row}
          onClick={node.run}
        >
          {node.icon && <node.icon />}
          <span className="truncate">{node.text}</span>
          {node.detail && (
            <span className="ml-auto truncate pl-4 text-muted-fg">{node.detail}</span>
          )}
        </DropdownMenuItem>
      );
    case "check":
      return (
        <DropdownMenuCheckboxItem
          key={node.id}
          checked={node.checked}
          disabled={!node.enabled}
          disabledWhy={why(node)}
          closeOnSelect
          className={row}
          onCheckedChange={() => node.run()}
        >
          {node.icon && <node.icon />}
          {node.text}
        </DropdownMenuCheckboxItem>
      );
    case "submenu":
      return (
        <DropdownMenuItem
          key={node.id}
          closeOnSelect={false}
          className={row}
          onClick={() => enter(node)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowRight") return;
            event.preventDefault();
            enter(node);
          }}
        >
          {node.icon && <node.icon />}
          <span className="truncate">{node.text}</span>
          <RiArrowRightSLine className="ml-auto text-muted-fg" />
        </DropdownMenuItem>
      );
  }
}
