import * as React from "react";
import { usePopupContainer, usePopupPresentation } from "@sprocket/ui/lib/portal";
import * as ComboboxPrimitive from "@ui-sdk/react/combobox";
import { cn } from "@sprocket/ui/lib/utils";

import { Button } from "@sprocket/ui/chrome/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@sprocket/ui/chrome/input-group";
import { Matched } from "./matched.tsx";
import { RiArrowDownSLine, RiCloseLine, RiCheckLine } from "@remixicon/react";
import { isDisabled, withReason } from "../lib/disabled.ts";
import { textTitle } from "../lib/text-title.ts";
import { moveInCombobox } from "../lib/list-keys.ts";
import { hintFor } from "../lib/hint-for.ts";

/** The look of the open list, which `ValueInput` shares. */
const contentClass =
  "motion-popup motion-instant popup-sheet group/combobox-content max-h-(--available-height) w-max max-w-(--available-width) min-w-[calc(var(--anchor-width)+--spacing(7))] origin-(--transform-origin) overflow-hidden rounded-lg text-popover-fg shadow-md ring-1 ring-fg/10 data-[chips=true]:min-w-(--anchor-width) *:data-[slot=input-group]:m-1 *:data-[slot=input-group]:mb-0 *:data-[slot=input-group]:h-7 *:data-[slot=input-group]:border-none *:data-[slot=input-group]:bg-input/20 *:data-[slot=input-group]:shadow-none dark:bg-popover bg-popover/70 backdrop-blur-2xl backdrop-saturate-150 **:data-[slot$=-item]:focus:bg-fg/10 **:data-[slot$=-item]:data-highlighted:bg-fg/10 **:data-[slot$=-separator]:bg-fg/5 **:data-[slot$=-trigger]:focus:bg-fg/10 **:data-[slot$=-trigger]:aria-expanded:bg-fg/10! **:data-[variant=destructive]:focus:bg-fg/10! **:data-[variant=destructive]:text-accent-fg! **:data-[variant=destructive]:**:text-accent-fg!";
const listClass =
  "no-scrollbar max-h-[min(calc(--spacing(72)---spacing(9)),calc(var(--available-height)---spacing(9)))] scroll-py-1 overflow-y-auto overscroll-contain p-1 [--available-height:inherit] data-empty:p-0";
const emptyClass =
  "flex w-full justify-center py-2 text-center text-xs/relaxed text-muted-fg empty:hidden";

/** The button that opens the list, when the search box is in the popup. */
const TriggerContext = React.createContext<{
  trigger: HTMLElement | null;
  setTrigger: (trigger: HTMLElement | null) => void;
}>({ trigger: null, setTrigger: () => {} });
const InPopup = React.createContext(false);
const QueryContext = React.createContext("");

function Combobox<Value = string, Multiple extends boolean | undefined = false>({
  query,
  onQueryChange,
  onOpenChange,
  onOpenChangeComplete,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitive.Combobox<Value, Multiple>>) {
  const [trigger, setTrigger] = React.useState<HTMLElement | null>(null);
  const presentation = usePopupPresentation();
  const [typed, setTyped] = React.useState("");
  const pressedOutside = React.useRef(false);
  const context = React.useMemo(() => ({ trigger, setTrigger }), [trigger]);
  // With a button, the box only searches: it opens empty, and never takes the picked item's name.
  const searches = trigger && {
    query: query ?? typed,
    onQueryChange: ((next, details) => {
      if (details.reason !== "input-change") return;
      setTyped(next);
      onQueryChange?.(next, details);
    }) satisfies typeof onQueryChange,
  };
  const root = (
    <ComboboxPrimitive.Combobox<Value, Multiple>
      container={usePopupContainer()}
      // A field someone types in keeps its list beside it.
      presentation={trigger ? presentation : "popover"}
      {...(props as React.ComponentProps<typeof ComboboxPrimitive.Combobox<Value, Multiple>>)}
      {...(searches || { query, onQueryChange })}
      onOpenChange={(open, details) => {
        if (open) setTyped("");
        pressedOutside.current = details.reason === "outside-press";
        onOpenChange?.(open, details);
      }}
      onOpenChangeComplete={(open) => {
        // Whatever was pressed outside keeps the focus it took.
        if (!open && !pressedOutside.current) trigger?.focus({ preventScroll: true });
        onOpenChangeComplete?.(open);
      }}
    />
  );
  return (
    <TriggerContext.Provider value={context}>
      <QueryContext.Provider value={(searches ? searches.query : query) ?? ""}>
        {root}
      </QueryContext.Provider>
    </TriggerContext.Provider>
  );
}

function ComboboxTrigger({
  className,
  children,
  chevron = true,
  ref,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitive.ComboboxTrigger>, "children"> & {
  children?: React.ReactNode;
  chevron?: boolean;
}) {
  const { setTrigger } = React.useContext(TriggerContext);
  const triggerRef = React.useCallback(
    (node: HTMLButtonElement | null) => {
      setTrigger(node);
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref, setTrigger],
  );
  return (
    <ComboboxPrimitive.ComboboxTrigger
      ref={triggerRef}
      className={cn("[&_svg:not([class*='size-'])]:size-3.5", className)}
      {...props}
    >
      {children}
      {chevron && <RiArrowDownSLine className="pointer-events-none size-3.5 text-muted-fg" />}
    </ComboboxPrimitive.ComboboxTrigger>
  );
}

function ComboboxClear({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitive.ComboboxClear>) {
  return (
    <ComboboxPrimitive.ComboboxClear
      render={<InputGroupButton variant="ghost" size="icon-xs" />}
      className={cn(className)}
      {...props}
    >
      <RiCloseLine className="pointer-events-none" />
    </ComboboxPrimitive.ComboboxClear>
  );
}

function ComboboxInput({
  className,
  children,
  disabled = false,
  showTrigger = true,
  showClear = false,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitive.ComboboxInput> & {
  children?: React.ReactNode;
  showTrigger?: boolean;
  showClear?: boolean;
}) {
  const inPopup = React.useContext(InPopup);
  return (
    <InputGroup className={cn("w-auto", className)}>
      <ComboboxPrimitive.ComboboxInput
        autoFocus={inPopup}
        render={<InputGroupInput disabled={disabled} />}
        {...props}
        onKeyDown={(e) => {
          props.onKeyDown?.(e);
          if (!e.defaultPrevented) moveInCombobox(e);
        }}
      />
      <InputGroupAddon align="inline-end">
        {showTrigger && (
          <InputGroupButton
            size="icon-xs"
            variant="ghost"
            render={<ComboboxPrimitive.ComboboxTrigger />}
            className="group-has-data-[slot=combobox-clear]/input-group:hidden data-pressed:bg-transparent"
            disabled={disabled}
          />
        )}
        {showClear && <ComboboxClear disabled={disabled} />}
      </InputGroupAddon>
      {children}
    </InputGroup>
  );
}

function ComboboxContent({
  className,
  side = "bottom",
  sideOffset = 6,
  align = "start",
  alignOffset = 0,
  anchor,
  matchAnchor = false,
  children,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitive.ComboboxContent>, "children"> & {
  children?: React.ReactNode;
  matchAnchor?: boolean;
}) {
  const { trigger } = React.useContext(TriggerContext);
  return (
    <ComboboxPrimitive.ComboboxContent
      side={side}
      sideOffset={sideOffset}
      align={align}
      alignOffset={alignOffset}
      anchor={anchor ?? trigger}
      data-chips={!!anchor}
      className={cn(contentClass, matchAnchor && "w-(--anchor-width)", className)}
      {...props}
    >
      <InPopup.Provider value={true}>{children}</InPopup.Provider>
    </ComboboxPrimitive.ComboboxContent>
  );
}

function ComboboxList({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitive.ComboboxList>, "children"> & {
  // oxlint-disable-next-line typescript/no-explicit-any -- each caller knows its own items
  children?: React.ReactNode | ((item: any, index: number) => React.ReactNode);
}) {
  return (
    <ComboboxPrimitive.ComboboxList className={cn(listClass, className)} {...props}>
      {typeof children === "function"
        ? (state) =>
            // Items given as data come back as data, and callers draw them from the value.
            state.items.map((item, index) =>
              children(typeof item === "object" && "value" in item ? item.value : item, index),
            )
        : children}
    </ComboboxPrimitive.ComboboxList>
  );
}

function ComboboxItem({
  className,
  children,
  disabledWhy,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitive.ComboboxItem>, "children"> & {
  children?: React.ReactNode;
  /** Why it's disabled, shown as a hint. Giving one disables it. */
  disabledWhy?: string;
}) {
  const query = React.useContext(QueryContext);
  return (
    <ComboboxPrimitive.ComboboxItem
      className={cn(
        "relative flex min-h-7 w-full cursor-default items-center gap-2 rounded-md px-2 py-1 text-xs/relaxed outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-fg not-data-[variant=destructive]:data-highlighted:**:text-accent-fg data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        withReason(disabledWhy),
        className,
      )}
      {...props}
      disabled={isDisabled(props.disabled, disabledWhy)}
      {...hintFor(disabledWhy)}
    >
      {query
        ? React.Children.map(children, (child) =>
            typeof child === "string" ? <Matched text={child} query={query} /> : child,
          )
        : children}
      <ComboboxPrimitive.ComboboxItemIndicator className="pointer-events-none absolute right-2 flex items-center justify-center">
        <RiCheckLine className="pointer-events-none" />
      </ComboboxPrimitive.ComboboxItemIndicator>
    </ComboboxPrimitive.ComboboxItem>
  );
}

function ComboboxGroup({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitive.ComboboxGroup>) {
  return <ComboboxPrimitive.ComboboxGroup className={cn(className)} {...props} />;
}

function ComboboxLabel({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitive.ComboboxGroupLabel>) {
  return (
    <ComboboxPrimitive.ComboboxGroupLabel
      {...hintFor(textTitle(props.children), true)}
      className={cn("block truncate px-2 py-1.5 text-xs text-muted-fg", className)}
      {...props}
    />
  );
}

function ComboboxEmpty({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitive.ComboboxEmpty>) {
  return <ComboboxPrimitive.ComboboxEmpty className={cn(emptyClass, className)} {...props} />;
}

function ComboboxSeparator({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitive.ComboboxSeparator>) {
  return (
    <ComboboxPrimitive.ComboboxSeparator
      className={cn("-mx-1 my-1 h-px bg-border/50", className)}
      {...props}
    />
  );
}

function ComboboxChips({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitive.ComboboxChips>) {
  return (
    <ComboboxPrimitive.ComboboxChips
      className={cn(
        "flex min-h-7 flex-wrap items-center gap-1 rounded-md border border-input bg-input/20 bg-clip-padding px-2 py-0.5 text-xs/relaxed transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30 has-aria-invalid:border-destructive has-aria-invalid:ring-2 has-aria-invalid:ring-destructive/20 has-data-[slot=combobox-chip]:px-1 dark:bg-input/30 dark:has-aria-invalid:border-destructive/50 dark:has-aria-invalid:ring-destructive/40",
        className,
      )}
      {...props}
    />
  );
}

function ComboboxChip({
  className,
  children,
  showRemove = true,
  removeLabel = "Remove",
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitive.ComboboxChip>, "children"> & {
  children?: React.ReactNode;
  showRemove?: boolean;
  removeLabel?: string;
}) {
  return (
    <ComboboxPrimitive.ComboboxChip
      className={cn(
        "flex h-[calc(--spacing(4.75))] w-fit items-center justify-center gap-1 rounded-[calc(var(--radius-sm)-2px)] bg-muted-fg/10 px-1.5 text-xs/relaxed font-medium whitespace-nowrap text-fg has-disabled:pointer-events-none has-disabled:cursor-not-allowed has-disabled:opacity-50 has-data-[slot=combobox-chip-remove]:pr-0",
        className,
      )}
      {...props}
    >
      {children}
      {showRemove && (
        <ComboboxPrimitive.ComboboxChipRemove
          aria-label={removeLabel}
          render={<Button variant="ghost" size="icon-xs" />}
          className="-ml-1 opacity-50 hover:opacity-100"
        >
          <RiCloseLine className="pointer-events-none" />
        </ComboboxPrimitive.ComboboxChipRemove>
      )}
    </ComboboxPrimitive.ComboboxChip>
  );
}

function ComboboxChipsInput({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitive.ComboboxInput>) {
  return (
    <ComboboxPrimitive.ComboboxInput
      className={cn("min-w-16 flex-1 outline-none", className)}
      {...props}
      onKeyDown={(e) => {
        props.onKeyDown?.(e);
        if (!e.defaultPrevented) moveInCombobox(e);
      }}
    />
  );
}

function useComboboxAnchor() {
  return React.useRef<HTMLDivElement | null>(null);
}

const { createComboboxController } = ComboboxPrimitive;

export {
  createComboboxController,
  contentClass,
  emptyClass,
  listClass,
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
  ComboboxGroup,
  ComboboxLabel,
  ComboboxEmpty,
  ComboboxSeparator,
  ComboboxChips,
  ComboboxChip,
  ComboboxChipsInput,
  ComboboxTrigger,
  useComboboxAnchor,
};
