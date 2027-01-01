import { useReducer, type ReactNode } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { PALETTE_COMMANDS } from "../editor/shell/commandPalette.ts";
import {
  MenubarCheckboxItem,
  MenubarContent,
  MenubarGroup,
  MenubarItem,
  MenubarLabel,
  MenubarMenu,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarShortcut,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from "../ui/menu.tsx";
import { buildMenu, type MenuNode } from "./menuModel.ts";
import { useMenuContext } from "./useMenuContext.ts";

type Check = Extract<MenuNode, { kind: "check" }>;

const breaks = (n: MenuNode) =>
  (n.kind === "native" && n.item === "Separator") || (n.kind === "item" && !!n.label);

function renderList(nodes: MenuNode[]): ReactNode[] {
  const out: ReactNode[] = [];
  let i = 0;
  while (i < nodes.length) {
    const node = nodes[i];
    if (node.kind === "item" && node.label) {
      let end = i + 1;
      while (end < nodes.length && !breaks(nodes[end])) end++;
      out.push(
        <MenubarGroup key={node.id}>
          <MenubarLabel>{node.text}</MenubarLabel>
          {renderList(nodes.slice(i + 1, end))}
        </MenubarGroup>,
      );
      i = end;
    } else if (node.kind === "check" && node.radio) {
      let end = i;
      const radios: Check[] = [];
      while (end < nodes.length) {
        const next = nodes[end];
        if (next.kind !== "check" || !next.radio) break;
        radios.push(next);
        end++;
      }
      out.push(
        <MenubarRadioGroup
          key={node.id}
          value={radios.find((r) => r.checked)?.id ?? ""}
          onValueChange={(id) => radios.find((r) => r.id === id)?.run()}
        >
          {radios.map((r) => (
            <MenubarRadioItem
              key={r.id}
              value={r.id}
              disabled={!r.enabled}
              disabledWhy={r.enabled ? undefined : r.disabledWhy}
            >
              {r.icon && <r.icon />}
              <span className="truncate">{r.text}</span>
            </MenubarRadioItem>
          ))}
        </MenubarRadioGroup>,
      );
      i = end;
    } else {
      out.push(renderNode(node, i));
      i++;
    }
  }
  return out;
}

function renderNode(node: MenuNode, index: number): ReactNode {
  switch (node.kind) {
    case "native":
      return node.item === "Separator" ? <MenubarSeparator key={`separator:${index}`} /> : null;
    case "item":
      return (
        <MenubarItem
          key={node.id}
          disabled={!node.enabled}
          disabledWhy={node.enabled ? undefined : node.disabledWhy}
          variant={node.destructive ? "destructive" : undefined}
          onClick={node.run}
        >
          {node.icon && <node.icon />}
          <span className="truncate">{node.text}</span>
          {node.detail && (
            <span className="ml-auto truncate pl-4 text-muted-fg">{node.detail}</span>
          )}
          {node.shortcut && <MenubarShortcut>{node.shortcut}</MenubarShortcut>}
        </MenubarItem>
      );
    case "check":
      return (
        <MenubarCheckboxItem
          key={node.id}
          checked={node.checked}
          disabled={!node.enabled}
          disabledWhy={node.enabled ? undefined : node.disabledWhy}
          onCheckedChange={() => node.run()}
        >
          {node.icon && <node.icon />}
          {node.text}
        </MenubarCheckboxItem>
      );
    case "submenu":
      return (
        <MenubarSub key={node.id}>
          <MenubarSubTrigger>
            {node.icon && <node.icon />} {node.text}
          </MenubarSubTrigger>
          <MenubarSubContent
            className={cn(
              "max-h-72 w-max max-w-(--available-width) overflow-y-auto",
              node.wide ? "min-w-56" : "min-w-44",
            )}
          >
            {renderList(node.items)}
          </MenubarSubContent>
        </MenubarSub>
      );
  }
}

/** The in-page menubar's menus, drawn from the same tree as the macOS menu. */
export function MenuTree({ nodes, onOpen }: { nodes: MenuNode[]; onOpen?: () => void }) {
  "use no memo";
  return nodes.map((menu) =>
    menu.kind === "submenu" ? (
      <MenubarMenu key={menu.id} onOpenChange={(open) => open && onOpen?.()}>
        <MenubarTrigger
          className={
            menu.id === "app"
              ? "h-7 px-2 font-heading text-sm font-semibold tracking-tight"
              : "h-7 px-2 text-xs"
          }
        >
          {menu.text}
        </MenubarTrigger>
        <MenubarContent className="w-max max-w-(--available-width) min-w-56">
          {renderList(menu.items)}
        </MenubarContent>
      </MenubarMenu>
    ) : null,
  );
}

// No memo: `when` reads state React can't see, so opening a menu must rebuild the tree.
export function WebMenu({ onOpenPalette }: { onOpenPalette: (query: string) => void }) {
  "use no memo";
  const context = useMenuContext(() => onOpenPalette(PALETTE_COMMANDS));
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const nodes = buildMenu({ ...context, textFocus: false }, { platform: "web" });
  return <MenuTree nodes={nodes} onOpen={refresh} />;
}
