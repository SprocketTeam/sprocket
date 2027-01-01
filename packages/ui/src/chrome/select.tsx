"use client";

import * as React from "react";
import { usePopupContainer, usePopupPresentation } from "@sprocket/ui/lib/portal";
import * as SelectPrimitive from "@ui-sdk/react/select";
import { cn } from "@sprocket/ui/lib/utils";
import { RiArrowDownSLine, RiCheckLine } from "@remixicon/react";
import {
  inMainDocument,
  NativeCollector,
  NativeRow,
  pickDetails,
  pickEvent,
  useCollecting,
  useNativeMenu,
} from "@sprocket/ui/lib/native-menu";
import { isDisabled, withReason } from "../lib/disabled.ts";
import { textTitle } from "../lib/text-title.ts";
import { listKeyDown } from "../lib/list-keys.ts";
import { hintFor } from "../lib/hint-for.ts";

interface NativeSelectState {
  value: unknown;
  pick: (value: unknown) => void;
}
const NativeSelect = React.createContext<NativeSelectState | null>(null);

// Below the trigger, where the web popup would open.
function belowTrigger(event: Event | undefined) {
  const target = event?.target;
  const trigger = target instanceof Element ? target.closest("[data-slot=select-trigger]") : null;
  if (!trigger) return null;
  const rect = trigger.getBoundingClientRect();
  return { x: rect.left, y: rect.bottom + 4 };
}

// A controlled pick-one select can open as a system menu; multiple and uncontrolled ones can't.
function Select<Value = string, Multiple extends boolean | undefined = false>({
  onOpenChange,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Select<Value, Multiple>>) {
  const native = useNativeMenu(
    "selects",
    props.open !== undefined || !!props.multiple || props.value === undefined,
  );
  const state: NativeSelectState = {
    value: props.value,
    pick: (value) => props.onValueChange?.(value as never, pickDetails(pickEvent())),
  };
  // Always controlled, so turning system menus on or off doesn't switch the root's mode.
  const root = (
    <SelectPrimitive.Select<Value, Multiple>
      container={usePopupContainer()}
      presentation={usePopupPresentation()}
      {...(props as React.ComponentProps<typeof SelectPrimitive.Select<Value, Multiple>>)}
      open={props.open ?? native.open}
      onOpenChange={(open, details) => {
        if (native.enabled) {
          const event = details.event as Partial<MouseEvent> | undefined;
          // A right-click (or a Control-click on a Mac) opens the row's context menu instead.
          if (open && event && "button" in event && (event.button !== 0 || event.ctrlKey)) return;
          const at =
            open && !native.open && inMainDocument(details.event)
              ? belowTrigger(details.event)
              : null;
          if (at) return native.start(at);
        }
        native.setOpen(open);
        onOpenChange?.(open, details);
      }}
    />
  );
  if (!native.enabled) return native.provide(root);
  return native.provide(<NativeSelect.Provider value={state}>{root}</NativeSelect.Provider>);
}

function SelectGroup({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.SelectGroup>) {
  if (useCollecting())
    return <NativeRow slot="group">{props.children as React.ReactNode}</NativeRow>;
  return <SelectPrimitive.SelectGroup className={cn("scroll-my-1 p-1", className)} {...props} />;
}

function SelectValue({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof SelectPrimitive.SelectValue>, "children"> & {
  // oxlint-disable-next-line typescript/no-explicit-any -- each caller knows its own values
  children?: React.ReactNode | ((value: any) => React.ReactNode);
}) {
  return (
    <SelectPrimitive.SelectValue className={cn("flex flex-1 text-left", className)} {...props}>
      {typeof children === "function" ? (state) => children(state.value) : children}
    </SelectPrimitive.SelectValue>
  );
}

function SelectTrigger({
  className,
  size = "default",
  children,
  disabledWhy,
  ...props
}: Omit<React.ComponentProps<typeof SelectPrimitive.SelectTrigger>, "children"> & {
  children?: React.ReactNode;
  size?: "sm" | "default";
  /** Why it's disabled, shown as a hint. Giving one disables it. */
  disabledWhy?: string;
}) {
  return (
    <SelectPrimitive.SelectTrigger
      data-size={size}
      className={cn(
        "flex w-fit items-center justify-between gap-1.5 rounded-md border border-input bg-input/20 py-1.5 pr-1.75 pl-2 text-xs/relaxed whitespace-nowrap transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 data-placeholder:text-muted-fg data-[size=default]:h-7 data-[size=sm]:h-6 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:bg-input/30 dark:hover-self:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        className,
      )}
      {...props}
      disabled={isDisabled(props.disabled, disabledWhy)}
      {...hintFor(disabledWhy)}
    >
      {children}
      <RiArrowDownSLine className="pointer-events-none size-3.5 text-muted-fg" />
    </SelectPrimitive.SelectTrigger>
  );
}

function SelectContent({
  className,
  children,
  side = "bottom",
  sideOffset = 4,
  align = "center",
  alignOffset = 0,
  alignItemWithTrigger = true,
  ...props
}: Omit<React.ComponentProps<typeof SelectPrimitive.SelectContent>, "children"> & {
  children?: React.ReactNode;
}) {
  return (
    <>
      <NativeCollector container={usePopupContainer()}>{children}</NativeCollector>
      <SelectPrimitive.SelectContent
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        alignItemWithTrigger={alignItemWithTrigger}
        className={cn(
          "motion-popup popup-sheet isolate max-h-(--available-height) w-max max-w-[min(28rem,var(--available-width))] min-w-[max(var(--anchor-width),8rem)] origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg text-popover-fg shadow-md ring-1 ring-fg/10 bg-popover/70 backdrop-blur-2xl backdrop-saturate-150 **:data-[slot$=-item]:focus:bg-fg/10 **:data-[slot$=-item]:data-highlighted:bg-fg/10 **:data-[slot$=-separator]:bg-fg/5 **:data-[slot$=-trigger]:focus:bg-fg/10 **:data-[slot$=-trigger]:aria-expanded:bg-fg/10! **:data-[variant=destructive]:focus:bg-fg/10! **:data-[variant=destructive]:text-accent-fg! **:data-[variant=destructive]:**:text-accent-fg! p-1",
          className,
        )}
        {...props}
        onKeyDown={listKeyDown(props.onKeyDown)}
      >
        {children}
      </SelectPrimitive.SelectContent>
    </>
  );
}

function SelectLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.SelectGroupLabel>) {
  if (useCollecting())
    return <NativeRow slot="label">{props.children as React.ReactNode}</NativeRow>;
  return (
    <SelectPrimitive.SelectGroupLabel
      {...hintFor(textTitle(props.children), true)}
      className={cn("block truncate px-2 py-1.5 text-xs text-muted-fg", className)}
      {...props}
    />
  );
}

function SelectItem({
  className,
  children,
  disabledWhy,
  ...props
}: Omit<React.ComponentProps<typeof SelectPrimitive.SelectItem>, "children"> & {
  children?: React.ReactNode;
  /** Why it's disabled, shown as a hint. Giving one disables it. */
  disabledWhy?: string;
}) {
  const select = React.useContext(NativeSelect);
  const disabled = isDisabled(props.disabled, disabledWhy);
  if (useCollecting())
    return (
      <NativeRow
        slot="item"
        disabled={disabled}
        checked={select?.value === props.value}
        run={() => select?.pick(props.value)}
      >
        {children}
      </NativeRow>
    );
  return (
    <SelectPrimitive.SelectItem
      className={cn(
        "relative flex min-h-7 w-full cursor-default items-center gap-2 rounded-md py-1 pr-8 pl-2 text-xs/relaxed outline-hidden select-none focus:bg-accent focus:text-accent-fg not-data-[variant=destructive]:focus:**:text-accent-fg data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
        withReason(disabledWhy),
        className,
      )}
      {...props}
      disabled={disabled}
      {...hintFor(disabledWhy)}
    >
      <SelectPrimitive.SelectItemText className="flex min-w-0 flex-1 gap-2 whitespace-nowrap">
        {/* A string is marked where it matches; anything else has to come from a function. */}
        {typeof children === "string" ? children : () => children}
      </SelectPrimitive.SelectItemText>
      <SelectPrimitive.SelectItemIndicator className="pointer-events-none absolute right-2 flex size-3.5 items-center justify-center">
        <RiCheckLine className="pointer-events-none" />
      </SelectPrimitive.SelectItemIndicator>
    </SelectPrimitive.SelectItem>
  );
}

function SelectSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.SelectSeparator>) {
  if (useCollecting()) return <NativeRow slot="separator" />;
  return (
    <SelectPrimitive.SelectSeparator
      className={cn("pointer-events-none -mx-1 my-1 h-px bg-border/50", className)}
      {...props}
    />
  );
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
};
