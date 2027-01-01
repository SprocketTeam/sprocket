"use client";

import * as React from "react";
import { usePopupContainer, usePopupPresentation } from "@sprocket/ui/lib/portal";
import * as MenuPrimitive from "@ui-sdk/react/menu";
import { cn } from "@sprocket/ui/lib/utils";
import { RiArrowRightSLine, RiCheckLine } from "@remixicon/react";
import { useRestingPointer } from "../hooks/use-resting-pointer.ts";
import { textTitle } from "../lib/text-title.ts";
import { isDisabled, withReason } from "../lib/disabled.ts";
import { listKeyDown } from "../lib/list-keys.ts";

/** Why a row is disabled, shown as its title. Giving one disables the row. */
type Reason = { disabledWhy?: string };

function DropdownMenu({ ...props }: React.ComponentProps<typeof MenuPrimitive.Menu>) {
  return (
    <MenuPrimitive.Menu
      container={usePopupContainer()}
      presentation={usePopupPresentation()}
      {...props}
    />
  );
}

function DropdownMenuTrigger({ ...props }: React.ComponentProps<typeof MenuPrimitive.MenuTrigger>) {
  return <MenuPrimitive.MenuTrigger {...props} />;
}

function DropdownMenuContent({
  align = "start",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 4,
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuContent>) {
  const resting = useRestingPointer(props.ref);
  return (
    <MenuPrimitive.MenuContent
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      className={cn(
        "motion-popup popup-sheet z-50 max-h-(--available-height) w-(--anchor-width) min-w-32 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg p-1 text-popover-fg shadow-md ring-1 ring-fg/10 outline-none data-closed:overflow-hidden bg-popover/70 backdrop-blur-2xl backdrop-saturate-150 **:data-[slot$=-item]:focus:bg-fg/10 **:data-[slot$=-item]:data-highlighted:bg-fg/10 **:data-[slot$=-separator]:bg-fg/5 **:data-[slot$=-trigger]:focus:bg-fg/10 **:data-[slot$=-trigger]:aria-expanded:bg-fg/10! **:data-[variant=destructive]:focus:bg-fg/10! **:data-[variant=destructive]:text-accent-fg! **:data-[variant=destructive]:**:text-accent-fg!",
        className,
      )}
      {...props}
      ref={resting}
      onKeyDown={listKeyDown(props.onKeyDown)}
    />
  );
}

function DropdownMenuGroup({ ...props }: React.ComponentProps<typeof MenuPrimitive.MenuGroup>) {
  return <MenuPrimitive.MenuGroup {...props} />;
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuGroupLabel> & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.MenuGroupLabel
      data-inset={inset}
      title={textTitle(props.children)}
      className={cn(
        "block truncate px-2 py-1.5 text-xs text-muted-fg data-inset:pl-7.5",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuItem({
  className,
  inset,
  variant = "default",
  disabledWhy,
  children,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuItem> &
  Reason & {
    inset?: boolean;
    variant?: "default" | "destructive";
  }) {
  return (
    <MenuPrimitive.MenuItem
      data-inset={inset}
      data-variant={variant}
      className={cn(
        "group/dropdown-menu-item relative flex min-h-7 cursor-default items-center gap-2 rounded-md px-2 py-1 text-xs/relaxed outline-hidden select-none focus:bg-accent focus:text-accent-fg not-data-[variant=destructive]:focus:**:text-accent-fg data-inset:pl-7.5 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5 data-[variant=destructive]:*:[svg]:text-destructive",
        withReason(disabledWhy),
        className,
      )}
      {...props}
      onClick={isDisabled(props.disabled, disabledWhy) ? undefined : props.onClick}
      disabled={isDisabled(props.disabled, disabledWhy)}
      title={disabledWhy || props.title}
    >
      {children}
    </MenuPrimitive.MenuItem>
  );
}

function DropdownMenuSub({ ...props }: React.ComponentProps<typeof MenuPrimitive.MenuSub>) {
  return <MenuPrimitive.MenuSub {...props} />;
}

function DropdownMenuSubTrigger({
  className,
  inset,
  children,
  disabledWhy,
  ...props
}: Omit<React.ComponentProps<typeof MenuPrimitive.MenuSubTrigger>, "children"> & {
  children?: React.ReactNode;
} & Reason & {
    inset?: boolean;
  }) {
  return (
    <MenuPrimitive.MenuSubTrigger
      data-inset={inset}
      className={cn(
        "flex min-h-7 cursor-default items-center gap-2 rounded-md px-2 py-1 text-xs outline-hidden select-none focus:bg-accent focus:text-accent-fg not-data-[variant=destructive]:focus:**:text-accent-fg data-inset:pl-7.5 data-open:bg-accent data-open:text-accent-fg data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        withReason(disabledWhy),
        className,
      )}
      {...props}
      disabled={isDisabled(props.disabled, disabledWhy)}
      title={disabledWhy || props.title}
    >
      {children}
      <RiArrowRightSLine className="ml-auto" />
    </MenuPrimitive.MenuSubTrigger>
  );
}

function DropdownMenuSubContent({
  align = "start",
  alignOffset = -3,
  side = "right",
  sideOffset = 0,
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuContent>) {
  return (
    <DropdownMenuContent
      className={cn(
        "motion-instant w-auto min-w-32 rounded-lg p-1 text-popover-fg shadow-md ring-1 ring-fg/10 bg-popover/70 backdrop-blur-2xl backdrop-saturate-150 **:data-[slot$=-item]:focus:bg-fg/10 **:data-[slot$=-item]:data-highlighted:bg-fg/10 **:data-[slot$=-separator]:bg-fg/5 **:data-[slot$=-trigger]:focus:bg-fg/10 **:data-[slot$=-trigger]:aria-expanded:bg-fg/10! **:data-[variant=destructive]:focus:bg-fg/10! **:data-[variant=destructive]:text-accent-fg! **:data-[variant=destructive]:**:text-accent-fg!",
        className,
      )}
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

function DropdownMenuCheckboxItem({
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
} & Reason & {
    inset?: boolean;
  }) {
  const id = React.useId();
  return (
    <MenuPrimitive.MenuCheckboxItem
      value={value ?? id}
      data-inset={inset}
      className={cn(
        "relative flex min-h-7 cursor-default items-center gap-2 rounded-md py-1.5 pr-2 pl-7.5 text-xs outline-hidden select-none focus:bg-accent focus:text-accent-fg focus:**:text-accent-fg data-inset:pl-7.5 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        withReason(disabledWhy),
        className,
      )}
      checked={checked}
      {...props}
      onClick={isDisabled(props.disabled, disabledWhy) ? undefined : props.onClick}
      disabled={isDisabled(props.disabled, disabledWhy)}
      title={disabledWhy || props.title}
    >
      <span
        className="pointer-events-none absolute left-2 flex size-4 items-center justify-center [&_svg:not([class*='size-'])]:size-4"
        data-slot="dropdown-menu-checkbox-item-indicator"
      >
        <MenuPrimitive.MenuItemIndicator>
          <RiCheckLine />
        </MenuPrimitive.MenuItemIndicator>
      </span>
      {children}
    </MenuPrimitive.MenuCheckboxItem>
  );
}

function DropdownMenuRadioGroup({
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuRadioGroup>) {
  return <MenuPrimitive.MenuRadioGroup {...props} />;
}

// Closes after a pick; `closeOnSelect={false}` is for values people try while they watch the result.
function DropdownMenuRadioItem({
  className,
  children,
  disabledWhy,
  inset,
  ...props
}: Omit<React.ComponentProps<typeof MenuPrimitive.MenuRadioItem>, "children"> & {
  children?: React.ReactNode;
} & Reason & {
    inset?: boolean;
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
      <span
        className="pointer-events-none absolute left-2 flex size-4 items-center justify-center [&_svg:not([class*='size-'])]:size-4"
        data-slot="dropdown-menu-radio-item-indicator"
      >
        <MenuPrimitive.MenuItemIndicator>
          <RiCheckLine />
        </MenuPrimitive.MenuItemIndicator>
      </span>
      {children}
    </MenuPrimitive.MenuRadioItem>
  );
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuSeparator>) {
  return (
    <MenuPrimitive.MenuSeparator
      className={cn("-mx-1 my-1 h-px bg-border/50", className)}
      {...props}
    />
  );
}

function DropdownMenuShortcut({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn(
        "ml-auto shrink-0 pl-4 text-[0.625rem] tracking-widest whitespace-nowrap text-muted-fg group-focus/dropdown-menu-item:text-accent-fg",
        className,
      )}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
};
