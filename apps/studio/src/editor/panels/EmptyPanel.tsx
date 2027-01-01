import { RiAddLine } from "@remixicon/react";
import type { IDockviewHeaderActionsProps } from "dockview-react";
import { Button } from "@sprocket/ui/chrome/button";
import { Kbd } from "@sprocket/ui/chrome/kbd";
import { useKeybindings } from "../../settings/keybindings.ts";
import { Hint } from "../../ui/Hint.tsx";
import { COMMANDS, commandShortcut, keysOf } from "../shell/commands.ts";
import { isEditorPanel, openEmpty } from "../shell/dock/dock.ts";

const SHOWN = ["file.open", "file.new", "panel.search"];

export function EmptyPanel() {
  const bindings = useKeybindings();
  const rows = [
    { id: "palette", title: "Show all commands", keys: keysOf("palette.commands", bindings) },
    { id: "goto", title: "Go to file", keys: keysOf("palette.files", bindings) },
    ...COMMANDS.filter((c) => SHOWN.includes(c.id)).map((c) => ({
      id: c.id,
      title: c.title,
      keys: commandShortcut(c, bindings),
    })),
  ];
  return (
    <div className="flex size-full items-center justify-center bg-background p-6 select-none">
      <dl className="grid grid-cols-[auto_auto] items-center gap-x-4 gap-y-2 text-sm text-muted-fg">
        {rows.map((row) => (
          <div key={row.id} className="contents">
            <dt className="text-right">{row.title}</dt>
            <dd>{row.keys && <Kbd>{row.keys}</Kbd>}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function NewTabAction({ group }: IDockviewHeaderActionsProps) {
  if (!group.panels.some((p) => isEditorPanel(p.id))) return null;
  return (
    <div className="flex h-full items-center px-1">
      <Hint label="New Tab">
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="New Tab"
          className="text-muted-fg"
          onClick={() => openEmpty(group.id)}
        >
          <RiAddLine />
        </Button>
      </Hint>
    </div>
  );
}
