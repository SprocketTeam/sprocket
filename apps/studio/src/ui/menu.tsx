import type { ComponentProps, MouseEventHandler } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import * as Bar from "@sprocket/ui/chrome/menubar";

export {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarGroup,
  MenubarLabel,
  MenubarMenu,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from "@sprocket/ui/chrome/menubar";

// Plain handlers, without the menu's event details.
export function MenubarItem(
  props: Omit<ComponentProps<typeof Bar.MenubarItem>, "onClick"> & {
    onClick?: MouseEventHandler<HTMLElement>;
  },
) {
  return <Bar.MenubarItem {...props} />;
}

export function MenubarRadioGroup(
  props: Omit<ComponentProps<typeof Bar.MenubarRadioGroup>, "onValueChange"> & {
    onValueChange?: (value: unknown) => void;
  },
) {
  return <Bar.MenubarRadioGroup {...props} />;
}

export function MenubarShortcut(props: ComponentProps<typeof Bar.MenubarShortcut>) {
  return (
    <Bar.MenubarShortcut
      {...props}
      className={cn("shrink-0 pl-4 whitespace-nowrap", props.className)}
    />
  );
}
