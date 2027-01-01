"use client";

import * as React from "react";
import * as MenuPrimitive from "@ui-sdk/react/menu";
import { Menubar as MenubarPrimitive } from "@ui-sdk/react/menubar";
import { cn } from "@sprocket/ui/lib/utils";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import { RiCheckLine } from "@remixicon/react";
import { isDisabled, withReason } from "../lib/disabled.ts";
import { listKeyDown } from "../lib/list-keys.ts";

const OrientationContext = React.createContext<"horizontal" | "vertical">("horizontal");

function Menubar({
  className,
  orientation = "horizontal",
  ...props
}: React.ComponentProps<typeof MenubarPrimitive>) {
  return (
    <OrientationContext.Provider value={orientation}>
      <MenubarPrimitive
        orientation={orientation}
        className={cn(
          "flex items-center rounded-lg border p-1 data-[orientation=horizontal]:h-9 data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch",
          className,
        )}
        {...props}
        onKeyDown={listKeyDown(props.onKeyDown, orientation)}
      />
    </OrientationContext.Provider>
  );
}

function MenubarMenu({ ...props }: React.ComponentProps<typeof DropdownMenu>) {
  return <DropdownMenu {...props} />;
}

function MenubarGroup({ ...props }: React.ComponentProps<typeof DropdownMenuGroup>) {
  return <DropdownMenuGroup {...props} />;
}

function MenubarTrigger({ className, ...props }: React.ComponentProps<typeof DropdownMenuTrigger>) {
  return (
    <DropdownMenuTrigger
      className={cn(
        "flex items-center rounded-[calc(var(--radius-md)-2px)] px-2 in-data-[orientation=vertical]:w-full in-data-[orientation=vertical]:justify-start py-[calc(--spacing(0.85))] text-xs/relaxed font-medium outline-hidden select-none motion-hover hover:bg-accent aria-expanded:bg-accent",
        className,
      )}
      {...props}
    />
  );
}

function MenubarContent({
  className,
  align = "start",
  alignOffset = -4,
  sideOffset = 8,
  side,
  ...props
}: React.ComponentProps<typeof DropdownMenuContent>) {
  const orientation = React.useContext(OrientationContext);
  return (
    <DropdownMenuContent
      side={side ?? (orientation === "vertical" ? "right" : "bottom")}
      align={align}
      alignOffset={alignOffset}
      sideOffset={sideOffset}
      className={cn(
        "motion-popup-fade min-w-32 rounded-lg p-1 text-popover-fg shadow-md ring-1 ring-fg/10 bg-popover/70 backdrop-blur-2xl backdrop-saturate-150 **:data-[slot$=-item]:focus:bg-fg/10 **:data-[slot$=-item]:data-highlighted:bg-fg/10 **:data-[slot$=-separator]:bg-fg/5 **:data-[slot$=-trigger]:focus:bg-fg/10 **:data-[slot$=-trigger]:aria-expanded:bg-fg/10! **:data-[variant=destructive]:focus:bg-fg/10! **:data-[variant=destructive]:text-accent-fg! **:data-[variant=destructive]:**:text-accent-fg!",
        className,
      )}
      {...props}
    />
  );
}

function MenubarItem({
  className,
  inset,
  variant = "default",
  ...props
}: React.ComponentProps<typeof DropdownMenuItem>) {
  return (
    <DropdownMenuItem
      data-inset={inset}
      data-variant={variant}
      className={cn(
        "group/menubar-item min-h-7 gap-2 rounded-md px-2 py-1 text-xs/relaxed focus:bg-accent focus:text-accent-fg not-data-[variant=destructive]:focus:**:text-accent-fg data-inset:pl-7.5 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-3.5 data-[variant=destructive]:*:[svg]:text-destructive!",
        className,
      )}
      {...props}
    />
  );
}

function MenubarCheckboxItem({
  value,
  className,
  children,
  disabledWhy,
  checked,
  inset,
  ...props
}: Omit<React.ComponentProps<typeof MenuPrimitive.MenuCheckboxItem>, "value" | "children"> & {
  value?: string;
  children?: React.ReactNode;
} & {
  inset?: boolean;
  /** Why it's disabled, shown as its title. Giving one disables the row. */
  disabledWhy?: string;
}) {
  const id = React.useId();
  return (
    <MenuPrimitive.MenuCheckboxItem
      value={value ?? id}
      data-inset={inset}
      className={cn(
        "relative flex min-h-7 cursor-default items-center gap-2 rounded-md py-1.5 pr-2 pl-7.5 text-xs outline-hidden select-none focus:bg-accent focus:text-accent-fg focus:**:text-accent-fg data-inset:pl-7.5 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        withReason(disabledWhy),
        className,
      )}
      checked={checked}
      {...props}
      onClick={isDisabled(props.disabled, disabledWhy) ? undefined : props.onClick}
      disabled={isDisabled(props.disabled, disabledWhy)}
      title={disabledWhy || props.title}
    >
      <span className="pointer-events-none absolute left-2 flex size-4 items-center justify-center [&_svg:not([class*='size-'])]:size-4">
        <MenuPrimitive.MenuItemIndicator>
          <RiCheckLine />
        </MenuPrimitive.MenuItemIndicator>
      </span>
      {children}
    </MenuPrimitive.MenuCheckboxItem>
  );
}

function MenubarRadioGroup({ ...props }: React.ComponentProps<typeof DropdownMenuRadioGroup>) {
  return <DropdownMenuRadioGroup {...props} />;
}

function MenubarRadioItem({
  className,
  children,
  disabledWhy,
  inset,
  ...props
}: Omit<React.ComponentProps<typeof MenuPrimitive.MenuRadioItem>, "children"> & {
  children?: React.ReactNode;
} & {
  inset?: boolean;
  /** Why it's disabled, shown as its title. Giving one disables the row. */
  disabledWhy?: string;
}) {
  return (
    <MenuPrimitive.MenuRadioItem
      data-inset={inset}
      className={cn(
        "relative flex min-h-7 cursor-default items-center gap-2 rounded-md py-1.5 pr-2 pl-7.5 text-xs outline-hidden select-none focus:bg-accent focus:text-accent-fg focus:**:text-accent-fg data-inset:pl-7.5 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        withReason(disabledWhy),
        className,
      )}
      closeOnSelect
      {...props}
      onClick={isDisabled(props.disabled, disabledWhy) ? undefined : props.onClick}
      disabled={isDisabled(props.disabled, disabledWhy)}
      title={disabledWhy || props.title}
    >
      <span className="pointer-events-none absolute left-2 flex size-4 items-center justify-center [&_svg:not([class*='size-'])]:size-4">
        <MenuPrimitive.MenuItemIndicator>
          <RiCheckLine />
        </MenuPrimitive.MenuItemIndicator>
      </span>
      {children}
    </MenuPrimitive.MenuRadioItem>
  );
}

function MenubarLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuLabel> & {
  inset?: boolean;
}) {
  return (
    <DropdownMenuLabel
      data-inset={inset}
      className={cn("px-2 py-1.5 text-xs text-muted-fg data-inset:pl-7.5", className)}
      {...props}
    />
  );
}

function MenubarSeparator({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuSeparator>) {
  return (
    <DropdownMenuSeparator className={cn("-mx-1 my-1 h-px bg-border/50", className)} {...props} />
  );
}

function MenubarShortcut({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuShortcut>) {
  return (
    <DropdownMenuShortcut
      className={cn(
        "ml-auto shrink-0 pl-4 text-[0.625rem] tracking-widest whitespace-nowrap text-muted-fg group-focus/menubar-item:text-accent-fg",
        className,
      )}
      {...props}
    />
  );
}

function MenubarSub({ ...props }: React.ComponentProps<typeof DropdownMenuSub>) {
  return <DropdownMenuSub {...props} />;
}

function MenubarSubTrigger({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuSubTrigger> & {
  inset?: boolean;
}) {
  return (
    <DropdownMenuSubTrigger
      data-inset={inset}
      className={cn(
        "min-h-7 gap-2 rounded-md px-2 py-1 text-xs focus:bg-accent focus:text-accent-fg not-data-[variant=destructive]:focus:**:text-accent-fg data-inset:pl-7.5 data-open:bg-accent data-open:text-accent-fg [&_svg:not([class*='size-'])]:size-3.5",
        className,
      )}
      {...props}
    />
  );
}

function MenubarSubContent({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuSubContent>) {
  return (
    <DropdownMenuSubContent
      className={cn(
        "motion-instant min-w-32 rounded-lg p-1 text-popover-fg shadow-md ring-1 ring-fg/10 bg-popover/70 backdrop-blur-2xl backdrop-saturate-150 **:data-[slot$=-item]:focus:bg-fg/10 **:data-[slot$=-item]:data-highlighted:bg-fg/10 **:data-[slot$=-separator]:bg-fg/5 **:data-[slot$=-trigger]:focus:bg-fg/10 **:data-[slot$=-trigger]:aria-expanded:bg-fg/10! **:data-[variant=destructive]:focus:bg-fg/10! **:data-[variant=destructive]:text-accent-fg! **:data-[variant=destructive]:**:text-accent-fg!",
        className,
      )}
      {...props}
    />
  );
}

export {
  Menubar,
  MenubarMenu,
  MenubarTrigger,
  MenubarContent,
  MenubarGroup,
  MenubarSeparator,
  MenubarLabel,
  MenubarItem,
  MenubarShortcut,
  MenubarCheckboxItem,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSub,
  MenubarSubTrigger,
  MenubarSubContent,
};
