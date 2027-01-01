import * as React from "react";
import * as AutocompletePrimitive from "@ui-sdk/react/autocomplete";
import { usePopupContainer } from "@sprocket/ui/lib/portal";
import { cn } from "@sprocket/ui/lib/utils";
import { contentClass, listClass } from "./combobox.tsx";
import { Input } from "./input.tsx";

/** A text field that suggests while someone types. Any text is a value, unlike in a `Combobox`. */
function Autocomplete(props: React.ComponentProps<typeof AutocompletePrimitive.Autocomplete>) {
  return <AutocompletePrimitive.Autocomplete container={usePopupContainer()} {...props} />;
}

function AutocompleteInput(
  props: React.ComponentProps<typeof AutocompletePrimitive.AutocompleteInput>,
) {
  return <AutocompletePrimitive.AutocompleteInput render={<Input />} {...props} />;
}

function AutocompleteContent({
  className,
  sideOffset = 6,
  align = "start",
  ...props
}: React.ComponentProps<typeof AutocompletePrimitive.AutocompleteContent>) {
  return (
    <AutocompletePrimitive.AutocompleteContent
      sideOffset={sideOffset}
      align={align}
      className={cn(contentClass, "min-w-(--anchor-width)", className)}
      {...props}
    />
  );
}

function AutocompleteList({
  className,
  ...props
}: React.ComponentProps<typeof AutocompletePrimitive.AutocompleteList>) {
  return <AutocompletePrimitive.AutocompleteList className={cn(listClass, className)} {...props} />;
}

function AutocompleteItem({
  className,
  ...props
}: React.ComponentProps<typeof AutocompletePrimitive.AutocompleteItem>) {
  return (
    <AutocompletePrimitive.AutocompleteItem
      className={cn(
        "flex min-h-7 w-full cursor-default items-center gap-2 rounded-md px-2 py-1 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Autocomplete, AutocompleteContent, AutocompleteInput, AutocompleteItem, AutocompleteList };
export { useAsyncOptions } from "@ui-sdk/react/async-options";
