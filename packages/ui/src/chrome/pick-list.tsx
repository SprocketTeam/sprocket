import { createParts } from "@ui-sdk/react/primitive";
import { RiCheckLine, RiSubtractLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import type { ComponentProps } from "react";
import { pickList } from "../lib/pick-list.ts";

const parts = createParts(pickList, { root: "div", box: "button", all: "button" });

const BOX =
  "relative grid size-4 shrink-0 place-content-center rounded-[4px] border border-input text-primary-fg outline-none after:absolute after:-inset-3 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 aria-[checked=false]:dark:bg-input/30 [&:not([aria-checked=false])]:border-primary [&:not([aria-checked=false])]:bg-primary [&>svg]:size-3.5";

/** Rows that people pick with a checkbox each, to do something with all of them at once. */
const PickList = parts.Root;

function PickBox({ className, ...props }: Omit<ComponentProps<typeof parts.Box>, "children">) {
  return (
    <parts.Box className={cn(BOX, className)} {...props}>
      {({ checked }) => checked && <RiCheckLine aria-hidden="true" />}
    </parts.Box>
  );
}

function PickAll({ className, ...props }: Omit<ComponentProps<typeof parts.All>, "children">) {
  return (
    <parts.All className={cn(BOX, className)} {...props}>
      {({ checked }) =>
        checked === "mixed" ? (
          <RiSubtractLine aria-hidden="true" />
        ) : (
          checked && <RiCheckLine aria-hidden="true" />
        )
      }
    </parts.All>
  );
}

export { PickAll, PickBox, PickList };
