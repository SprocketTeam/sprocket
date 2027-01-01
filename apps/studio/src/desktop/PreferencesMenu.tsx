import { RiLayoutMasonryLine, RiSettings4Line } from "@remixicon/react";
import { useState, type ReactNode } from "react";
import { Button } from "@sprocket/ui/chrome/button";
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
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@sprocket/ui/chrome/tooltip";
import { PALETTE_COMMANDS } from "../editor/shell/commandPalette.ts";
import { resetLayout } from "../editor/shell/dock/dock.ts";
import { WorkspacesSubmenu } from "../editor/shell/WorkspaceMenu.tsx";
import { preferencesItems, type MenuNode } from "./menuModel.ts";
import { useMenuContext } from "./useMenuContext.ts";

type Check = Extract<MenuNode, { kind: "check" }>;

const why = (node: { enabled: boolean; disabledWhy?: string }) =>
  node.enabled ? undefined : node.disabledWhy;

const breaks = (n: MenuNode) =>
  (n.kind === "native" && n.item === "Separator") || (n.kind === "item" && !!n.label);

function renderList(nodes: MenuNode[]): ReactNode[] {
  const out: ReactNode[] = [];
  let i = 0;
  while (i < nodes.length) {
    const node = nodes[i]!;
    if (node.kind === "item" && node.label) {
      let end = i + 1;
      while (end < nodes.length && !breaks(nodes[end]!)) end++;
      out.push(
        <DropdownMenuGroup key={node.id}>
          <DropdownMenuLabel>{node.text}</DropdownMenuLabel>
          {renderList(nodes.slice(i + 1, end))}
        </DropdownMenuGroup>,
      );
      i = end;
    } else if (node.kind === "check" && node.radio) {
      const radios: Check[] = [];
      while (i < nodes.length) {
        const next = nodes[i]!;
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
              closeOnSelect={false}
              disabled={!r.enabled}
              disabledWhy={why(r)}
            >
              {r.icon && <r.icon />}
              <span className="truncate">{r.text}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>,
      );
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
          onClick={node.run}
        >
          {node.icon && <node.icon />}
          <span className="truncate">{node.text}</span>
          {node.shortcut && <DropdownMenuShortcut>{node.shortcut}</DropdownMenuShortcut>}
        </DropdownMenuItem>
      );
    case "check":
      return (
        <DropdownMenuCheckboxItem
          key={node.id}
          checked={node.checked}
          disabled={!node.enabled}
          disabledWhy={why(node)}
          onCheckedChange={() => node.run()}
        >
          {node.icon && <node.icon />}
          {node.text}
        </DropdownMenuCheckboxItem>
      );
    case "submenu":
      return (
        <DropdownMenuSub key={node.id}>
          <DropdownMenuSubTrigger>
            {node.icon && <node.icon />} {node.text}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className={node.wide ? "min-w-56" : "min-w-44"}>
            {renderList(node.items)}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      );
  }
}

/** The activity bar's Preferences menu: the Sprocket menu's items, then workspaces. */
export function PreferencesMenu({ onOpenPalette }: { onOpenPalette: (query: string) => void }) {
  "use no memo";
  const context = useMenuContext(() => onOpenPalette(PALETTE_COMMANDS));
  // Opening re-renders, so the items are built fresh from state React can't see.
  const [, setOpen] = useState(false);
  const nodes = preferencesItems({ ...context, textFocus: false });
  return (
    <DropdownMenu onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={<Button size="icon" variant="ghost" aria-label="Quick Settings" />}
            />
          }
        >
          <RiSettings4Line className="size-4.5!" />
        </TooltipTrigger>
        <TooltipContent side="right">Quick Settings</TooltipContent>
      </Tooltip>
      <DropdownMenuContent side="right" align="end" className="min-w-56">
        {renderList(nodes)}
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <WorkspacesSubmenu />
          <DropdownMenuItem onClick={resetLayout}>
            <RiLayoutMasonryLine /> Reset Layout
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
