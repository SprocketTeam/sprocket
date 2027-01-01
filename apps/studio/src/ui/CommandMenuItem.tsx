import { ContextMenuItem, ContextMenuShortcut } from "@sprocket/ui/chrome/context-menu";
import { DropdownMenuItem, DropdownMenuShortcut } from "@sprocket/ui/chrome/dropdown-menu";
import { COMMANDS, commandShortcut, whyNot } from "../editor/shell/commands.ts";
import { useKeybindings } from "../settings/keybindings.ts";

/** A menu item that runs a command, with the command's title, icon, and current shortcut. */
export function CommandMenuItem({
  id,
  title,
  dropdown,
}: {
  id: string;
  title?: string;
  /** In a dropdown menu instead of a context menu. */
  dropdown?: boolean;
}) {
  const bindings = useKeybindings();
  const command = COMMANDS.find((c) => c.id === id);
  if (!command) return null;
  const keys = commandShortcut(command, bindings);
  const Item = dropdown ? DropdownMenuItem : ContextMenuItem;
  const Shortcut = dropdown ? DropdownMenuShortcut : ContextMenuShortcut;
  const Icon = command.icon;
  return (
    <Item
      variant={command.destructive ? "destructive" : "default"}
      disabled={command.when ? !command.when() : false}
      disabledWhy={whyNot(command)}
      onClick={() => command.run()}
    >
      {Icon && <Icon />}
      {title ?? command.menuTitle ?? command.title}
      {keys && <Shortcut>{keys}</Shortcut>}
    </Item>
  );
}
