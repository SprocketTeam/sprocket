import * as React from "react";
import * as CommandPrimitive from "@ui-sdk/react/command";
import { cn } from "@sprocket/ui/lib/utils";
import { RiLoader4Line } from "@remixicon/react";

import { InputGroup } from "@sprocket/ui/chrome/input-group";
import { hasText } from "../lib/disabled.ts";
import { textTitle } from "../lib/text-title.ts";
import { hintFor } from "../lib/hint-for.ts";

function Command({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Command>) {
  return (
    <CommandPrimitive.Command
      className={cn("flex size-full flex-col overflow-hidden text-popover-fg", className)}
      {...props}
    />
  );
}

function CommandInput({
  className,
  onKeyDown,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandInput>) {
  return (
    <InputGroup className="m-1 h-8 w-auto border-none bg-input/20 shadow-none">
      <CommandPrimitive.CommandInput
        aria-label={props.placeholder || "Search"}
        className={cn(
          "w-full bg-transparent px-2 text-sm outline-hidden placeholder:text-muted-fg",
          className,
        )}
        {...props}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          // A held Enter shouldn't also pick on the page it just opened.
          if (event.key === "Enter" && event.repeat) event.preventDefault();
        }}
      />
    </InputGroup>
  );
}

function CommandList({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandList>) {
  return (
    <CommandPrimitive.CommandList
      className={cn(
        "no-scrollbar scroll-fade max-h-72 scroll-py-1 overflow-x-hidden overflow-y-auto overscroll-contain p-1 outline-none empty:hidden",
        className,
      )}
      {...props}
    />
  );
}

function CommandEmpty({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandEmpty>) {
  return (
    <CommandPrimitive.CommandEmpty
      className={cn(
        "py-2 text-center text-xs/relaxed text-muted-fg not-data-empty:py-0 empty:hidden",
        className,
      )}
      {...props}
    />
  );
}

function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandGroup>) {
  return <CommandPrimitive.CommandGroup className={cn(className)} {...props} />;
}

function CommandLabel({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandGroupLabel>) {
  return (
    <CommandPrimitive.CommandGroupLabel
      {...hintFor(textTitle(props.children), true)}
      className={cn("block truncate px-2 py-1.5 text-xs text-muted-fg", className)}
      {...props}
    />
  );
}

function CommandSeparator({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.CommandSeparator>) {
  return (
    <CommandPrimitive.CommandSeparator
      className={cn("-mx-1 my-1 h-px bg-border/50", className)}
      {...props}
    />
  );
}

/** While what it runs is on its way, a spinner takes the place of its icon. */
function CommandItem({
  className,
  children,
  icon,
  disabledWhy,
  ...props
}: Omit<React.ComponentProps<typeof CommandPrimitive.CommandItem>, "children"> & {
  children?: React.ReactNode;
  icon?: React.ReactNode;
  /** Why it can't run, shown as a hint. Arrow keys still reach it, as in a menu, and the list's `onAction` ignores it. */
  disabledWhy?: string;
}) {
  const off = hasText(disabledWhy);
  return (
    <CommandPrimitive.CommandItem
      className={cn(
        "relative flex min-h-7 w-full cursor-default items-center gap-2 rounded-md px-2 py-1 text-xs/relaxed outline-hidden select-none aria-disabled:opacity-50 data-disabled:pointer-events-none data-highlighted:bg-fg/10 data-highlighted:text-accent-fg [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        className,
      )}
      {...props}
      {...(off && { "aria-disabled": true })}
      {...hintFor(disabledWhy)}
    >
      {({ pending, error }) => (
        <>
          {pending ? <RiLoader4Line className="animate-spin" aria-hidden="true" /> : icon}
          {children}
          {error !== undefined && !pending && (
            <span role="alert" className="ml-auto truncate text-destructive">
              {error instanceof Error ? error.message : "Something went wrong"}
            </span>
          )}
        </>
      )}
    </CommandPrimitive.CommandItem>
  );
}

export { createCommandController, type CommandValueChangeDetails } from "@ui-sdk/react/command";
export {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandLabel,
  CommandItem,
  CommandSeparator,
};
