import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { ToolbarButton } from "@sprocket/ui/chrome/toolbar";
import { Hint } from "../../ui/Hint.tsx";
import { appDevice, DEVICE_NAMES, DEVICES, type Device } from "./devices.ts";

export function DevicePicker() {
  const device = appDevice.useValue();
  const { icon: Icon, label } = DEVICES[device];
  return (
    <DropdownMenu>
      <Hint label="Screen Size">
        <DropdownMenuTrigger
          render={
            <ToolbarButton
              variant="ghost"
              size="sm"
              aria-label={`Screen Size (currently ${label})`}
              className="h-6 px-1.5 aria-expanded:bg-accent @md/toolbar:px-2"
            />
          }
        >
          <Icon /> <span className="hidden @md/toolbar:inline">{label}</span>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuRadioGroup value={device} onValueChange={(d) => appDevice.set(d as Device)}>
          {DEVICE_NAMES.map((d) => {
            const { icon: ItemIcon, label: name, size } = DEVICES[d];
            return (
              <DropdownMenuRadioItem key={d} value={d}>
                <ItemIcon /> {name}
                {size && (
                  <span className="ml-auto pl-4 text-muted-fg tabular-nums">
                    {size.width} × {size.height}
                  </span>
                )}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
