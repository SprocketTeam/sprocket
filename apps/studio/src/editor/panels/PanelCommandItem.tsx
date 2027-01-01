import { ContextMenuItem, ContextMenuShortcut } from "@sprocket/ui/chrome/context-menu";
import { shortcut, whyNot, type Command } from "../shell/commands.ts";

/** A context menu item for a panel's own command, whose keys the panel handles itself. */
export function PanelCommandItem({ command, title }: { command: Command; title?: string }) {
  const Icon = command.icon;
  return (
    <ContextMenuItem
      variant={command.destructive ? "destructive" : "default"}
      disabled={command.when ? !command.when() : false}
      disabledWhy={whyNot(command)}
      onClick={() => command.run()}
    >
      {Icon && <Icon />}
      {title ?? command.menuTitle ?? command.title}
      {command.keys && <ContextMenuShortcut>{shortcut(command.keys)}</ContextMenuShortcut>}
    </ContextMenuItem>
  );
}
