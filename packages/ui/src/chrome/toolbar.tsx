import * as React from "react";
import * as ToolbarPrimitive from "@ui-sdk/react/toolbar";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "./button.tsx";
import { InputGroupInput } from "./input-group.tsx";

/** A row of controls with one tab stop: the arrow keys, Home, and End move between them. */
function Toolbar({ className, ...props }: React.ComponentProps<typeof ToolbarPrimitive.Toolbar>) {
  return (
    <ToolbarPrimitive.Toolbar className={cn("flex items-center gap-1", className)} {...props} />
  );
}

/** Our Button in a toolbar. For a menu's button, give it `render={<DropdownMenuTrigger />}`. */
function ToolbarButton({
  render,
  ...props
}: React.ComponentProps<typeof Button> & {
  render?: React.ComponentProps<typeof ToolbarPrimitive.ToolbarButton>["render"];
}) {
  return (
    <ToolbarPrimitive.ToolbarButton
      render={<Button {...(props as object)} render={render as never} />}
    />
  );
}

/** Any other button, link, or trigger in a toolbar, with only the look it's given. */
function ToolbarItem(props: React.ComponentProps<typeof ToolbarPrimitive.ToolbarButton>) {
  return <ToolbarPrimitive.ToolbarButton {...props} />;
}

function ToolbarGroup({
  className,
  ...props
}: React.ComponentProps<typeof ToolbarPrimitive.ToolbarGroup>) {
  return (
    <ToolbarPrimitive.ToolbarGroup
      className={cn("flex items-center gap-1", className)}
      {...props}
    />
  );
}

function ToolbarSeparator({
  className,
  ...props
}: React.ComponentProps<typeof ToolbarPrimitive.ToolbarSeparator>) {
  return (
    <ToolbarPrimitive.ToolbarSeparator
      className={cn("mx-1 h-4 w-px shrink-0 bg-border", className)}
      {...props}
    />
  );
}

/** The field of an InputGroup. Its arrows move the caret, and leave it from its ends. */
function ToolbarInput(props: React.ComponentProps<typeof InputGroupInput>) {
  return <ToolbarPrimitive.ToolbarInput render={<InputGroupInput {...props} />} />;
}

export { Toolbar, ToolbarButton, ToolbarItem, ToolbarGroup, ToolbarSeparator, ToolbarInput };
