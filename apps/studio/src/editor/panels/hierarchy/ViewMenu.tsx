import { RiEyeLine } from "@remixicon/react";
import {
  ContextMenuCheckboxItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { SETTINGS } from "../../../settings/schema.ts";
import { setSetting, useSetting } from "../../../settings.ts";

type Shown = "explorer.showClones" | "explorer.showLayers" | "files.showHidden";

/** What a tree in the Explorer shows, on the right-click menu of its empty space. */
export function ViewMenu({ shown }: { shown: [setting: Shown, label: string][] }) {
  const lines = useSetting("explorer.lines");
  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger>
        <RiEyeLine /> View
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="min-w-44">
        {shown.map(([setting, label]) => (
          <ShownItem key={setting} setting={setting} label={label} />
        ))}
        <ContextMenuSeparator />
        <ContextMenuRadioGroup
          value={lines}
          onValueChange={(value) => {
            if (SETTINGS["explorer.lines"].check(value)) setSetting("explorer.lines", value);
          }}
        >
          <ContextMenuRadioItem value="selected">Lines for the Selection</ContextMenuRadioItem>
          <ContextMenuRadioItem value="all">All Lines</ContextMenuRadioItem>
          <ContextMenuRadioItem value="off">No Lines</ContextMenuRadioItem>
        </ContextMenuRadioGroup>
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}

function ShownItem({ setting, label }: { setting: Shown; label: string }) {
  const on = useSetting(setting);
  return (
    <ContextMenuCheckboxItem checked={on} onCheckedChange={(next) => setSetting(setting, next)}>
      {label}
    </ContextMenuCheckboxItem>
  );
}
