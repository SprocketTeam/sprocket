"use client";

import * as TabsPrimitive from "@ui-sdk/react/tabs";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@sprocket/ui/lib/utils";
import * as React from "react";
import { hasText, isDisabled } from "../lib/disabled.ts";
import { keepTabFocus } from "../lib/tab-focus.ts";
import { hintFor } from "../lib/hint-for.ts";

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Tabs>) {
  return (
    <TabsPrimitive.Tabs
      orientation={orientation}
      className={cn("group/tabs flex gap-2 data-horizontal:flex-col", className)}
      {...props}
    />
  );
}

const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit items-center justify-center rounded-lg p-[3px] text-muted-fg group-data-horizontal/tabs:h-8 group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col data-[variant=line]:rounded-none",
  {
    variants: {
      variant: {
        default: "relative gap-0.5 bg-muted/50 group-data-horizontal/tabs:h-auto",
        plain: "relative gap-0 bg-muted/50 p-0 group-data-horizontal/tabs:h-auto",
        line: "relative gap-1 bg-transparent",
        segmented:
          "gap-0 overflow-hidden rounded-md border border-input bg-transparent p-0 group-data-horizontal/tabs:h-auto",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function TabsList({
  className,
  variant = "default",
  children,
  onKeyDownCapture,
  ...props
}: Omit<React.ComponentProps<typeof TabsPrimitive.TabsList>, "children"> & {
  children?: React.ReactNode;
} & VariantProps<typeof tabsListVariants>) {
  const indicator = variant === "default" || variant === "plain" || variant === "line";
  return (
    <TabsPrimitive.TabsList
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      onKeyDownCapture={(e) => {
        onKeyDownCapture?.(e);
        keepTabFocus(e.key, e.target as HTMLElement);
      }}
      {...props}
    >
      {children}
      {indicator && <TabsPrimitive.TabsIndicator />}
    </TabsPrimitive.TabsList>
  );
}

function TabsTrigger({
  className,
  disabledWhy,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.TabsTab> & {
  /** Why it's disabled, shown as a hint. Giving one disables the tab. */
  disabledWhy?: string;
}) {
  return (
    <TabsPrimitive.TabsTab
      className={cn(
        "relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-muted-fg transition-all group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start group-data-vertical/tabs:py-[calc(--spacing(1.25))] hover:text-fg focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-1 has-data-[icon=inline-start]:pl-1 aria-disabled:pointer-events-none aria-disabled:opacity-50 dark:text-muted-fg dark:hover:text-fg [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        "group-data-[variant=line]/tabs-list:data-[selected]:text-fg dark:group-data-[variant=line]/tabs-list:data-[selected]:text-fg group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-[selected]:bg-transparent dark:group-data-[variant=line]/tabs-list:data-[selected]:border-transparent dark:group-data-[variant=line]/tabs-list:data-[selected]:bg-transparent",
        "group-data-[variant=default]/tabs-list:z-1 group-data-[variant=default]/tabs-list:h-6 group-data-[variant=default]/tabs-list:py-0 group-data-[variant=default]/tabs-list:px-2.5 group-data-[variant=default]/tabs-list:text-muted-fg group-data-[variant=default]/tabs-list:hover:text-fg group-data-[variant=default]/tabs-list:data-[selected]:text-fg",
        "group-data-[variant=plain]/tabs-list:z-1 group-data-[variant=plain]/tabs-list:h-6 group-data-[variant=plain]/tabs-list:py-0 group-data-[variant=plain]/tabs-list:px-2.5 group-data-[variant=plain]/tabs-list:text-muted-fg group-data-[variant=plain]/tabs-list:hover:text-fg group-data-[variant=plain]/tabs-list:data-[selected]:text-fg",
        "group-data-[variant=segmented]/tabs-list:h-6 group-data-[variant=segmented]/tabs-list:rounded-none group-data-[variant=segmented]/tabs-list:border-0 group-data-[variant=segmented]/tabs-list:border-l group-data-[variant=segmented]/tabs-list:border-input group-data-[variant=segmented]/tabs-list:first:border-l-0 group-data-[variant=segmented]/tabs-list:px-2 group-data-[variant=segmented]/tabs-list:text-fg group-data-[variant=segmented]/tabs-list:hover:bg-accent/50 group-data-[variant=segmented]/tabs-list:data-[selected]:bg-accent group-data-[variant=segmented]/tabs-list:focus-visible:ring-inset",
        "data-owner:bg-background/60 data-owner:text-fg",
        hasText(disabledWhy) && "aria-disabled:pointer-events-auto",
        className,
      )}
      {...props}
      disabled={isDisabled(props.disabled, disabledWhy)}
      {...hintFor(disabledWhy)}
    />
  );
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.TabsPanel>) {
  return (
    <TabsPrimitive.TabsPanel
      className={cn("flex-1 text-xs/relaxed outline-none", className)}
      {...props}
    />
  );
}

/** A tab that owns a few related tabs: they share one pill, so the set reads as a unit. */
function TabsGroup({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="tabs-group"
      className={cn(
        "inline-flex shrink-0 items-stretch rounded-md bg-muted/50 *:first:rounded-r-none",
        className,
      )}
      {...props}
    />
  );
}

/** The related tabs inside a TabsGroup, set off by a divider the owner butts against. */
function TabsSubList({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="tabs-sub-list"
      className={cn(
        "inline-flex items-center gap-0.5 pl-1 *:data-[slot=tabs-tab]:px-1.5 *:data-[slot=tabs-tab]:text-[11px]",
        className,
      )}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent, TabsGroup, TabsSubList, tabsListVariants };
