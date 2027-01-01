import * as React from "react";
import { usePopupContainer } from "@sprocket/ui/lib/portal";
import * as MenuPrimitive from "@ui-sdk/react/menu";
import { bindHold } from "@ui-sdk/core";
import { mergeProps, renderElement } from "@ui-sdk/react/primitive";
import { cn } from "@sprocket/ui/lib/utils";
import { RiArrowRightSLine, RiCheckLine } from "@remixicon/react";
import {
  inMainDocument,
  NativeCollector,
  NativeRow,
  pickDetails,
  pickEvent,
  pointOf,
  useCollecting,
  useNativeMenu,
} from "@sprocket/ui/lib/native-menu";
import { useSheetMenus } from "../hooks/use-sheet-menus.ts";
import { useRestingPointer } from "../hooks/use-resting-pointer.ts";
import { textTitle } from "../lib/text-title.ts";
import { isDisabled, withReason } from "../lib/disabled.ts";
import { listKeyDown } from "../lib/list-keys.ts";

/** Why a row is disabled, shown as its title. Giving one disables the row. */
type Reason = { disabledWhy?: string };

let openedBy: Event | undefined;

/** Opens the menu as a sheet; ui-sdk's context areas only open beside the pointer. */
const OpenSheet = React.createContext<((event: Event) => void) | null>(null);

function ContextMenu({
  onOpenChange,
  onTarget,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Menu> & {
  /** Runs before the menu opens with what was pressed, so a list's rows can share one menu. */
  onTarget?: (target: Element) => void;
}) {
  const native = useNativeMenu("contextMenus", props.open !== undefined);
  const sheet = useSheetMenus() && !native.enabled;
  const [own] = React.useState(() => MenuPrimitive.createMenuController());
  const controller = props.controller ?? own;
  const aim = (event: Event | undefined) =>
    event?.target instanceof Element && onTarget?.(event.target);
  // Always controlled, so turning system menus on or off doesn't switch the root's mode.
  return native.provide(
    <OpenSheet.Provider
      value={
        sheet
          ? (event) => {
              if (event === openedBy) return;
              openedBy = event;
              aim(event);
              void controller.open();
            }
          : null
      }
    >
      <MenuPrimitive.Menu
        container={usePopupContainer()}
        presentation={sheet ? "sheet" : "popover"}
        {...props}
        controller={controller}
        open={props.open ?? native.open}
        onOpenChange={(open, details) => {
          // A long press reaches every area around it; the innermost one opens first.
          if (open && details.event) {
            if (details.event === openedBy) return details.cancel();
            openedBy = details.event;
            aim(details.event);
          }
          const at =
            native.enabled && open && !native.open && inMainDocument(details.event)
              ? pointOf(details.event)
              : null;
          if (at) return native.start(at);
          native.setOpen(open);
          onOpenChange?.(open, details);
        }}
      />
    </OpenSheet.Provider>,
  );
}

function ContextMenuTrigger({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuContextTrigger>) {
  const openSheet = React.useContext(OpenSheet);
  const classes = cn("select-none", className);
  if (openSheet)
    return (
      <SheetTrigger
        {...(props as React.ComponentProps<"div">)}
        className={classes}
        openSheet={openSheet}
      />
    );
  return <MenuPrimitive.MenuContextTrigger className={classes} {...props} />;
}

function SheetTrigger({
  openSheet,
  render,
  ...props
}: React.ComponentProps<"div"> & {
  render?: Parameters<typeof renderElement>[2];
  openSheet: (event: Event) => void;
}) {
  const open = React.useEffectEvent(openSheet);
  const area = React.useRef<HTMLElement>(null);
  React.useEffect(
    () =>
      bindHold(area.current!, {
        keys: [],
        onPress: ({ input }) => input === "touch",
        onHold: ({ event }) => open(event),
      }),
    [],
  );
  const own = {
    ref: area as React.Ref<HTMLDivElement>,
    onContextMenu: (event: React.MouseEvent) => {
      event.preventDefault();
      openSheet(event.nativeEvent);
    },
  };
  return renderElement("div", mergeProps(own, props), render);
}

// As in native menus, a right click on an item picks it.
function clickItem(e: React.MouseEvent) {
  e.preventDefault();
  e.stopPropagation();
  const item =
    e.target instanceof Element ? e.target.closest<HTMLElement>('[role^="menuitem"]') : null;
  if (item && !item.matches("[data-disabled], [aria-disabled='true']")) item.click();
}

function ContextMenuContent({
  className,
  align = "start",
  alignOffset = 4,
  side = "right",
  sideOffset = 0,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuContent>) {
  const container = usePopupContainer();
  const pressedHere = React.useRef(false);
  const resting = useRestingPointer(props.ref);
  if (useCollecting())
    return <NativeRow slot="menu">{props.children as React.ReactNode}</NativeRow>;
  return (
    <>
      <NativeCollector container={container}>{props.children as React.ReactNode}</NativeCollector>
      <MenuPrimitive.MenuContent
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        className={cn(
          "motion-popup popup-sheet z-50 max-h-(--available-height) min-w-32 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg p-1 text-popover-fg shadow-md ring-1 ring-fg/10 outline-none bg-popover/70 backdrop-blur-2xl backdrop-saturate-150 **:data-[slot$=-item]:focus:bg-fg/10 **:data-[slot$=-item]:data-highlighted:bg-fg/10 **:data-[slot$=-separator]:bg-fg/5 **:data-[slot$=-trigger]:focus:bg-fg/10 **:data-[slot$=-trigger]:aria-expanded:bg-fg/10! **:data-[variant=destructive]:focus:bg-fg/10! **:data-[variant=destructive]:text-accent-fg! **:data-[variant=destructive]:**:text-accent-fg!",
          className,
        )}
        {...props}
        ref={resting}
        onContextMenu={(e) => {
          props.onContextMenu?.(e);
          clickItem(e);
        }}
        onPointerDown={(e) => {
          props.onPointerDown?.(e);
          pressedHere.current = true;
        }}
        // The right button can also open the menu, move to a row, and let go there to pick it.
        onPointerUp={(e) => {
          props.onPointerUp?.(e);
          const held = e.button === 2 && !pressedHere.current;
          pressedHere.current = false;
          if (held && e.target instanceof Element && e.target.closest("[data-highlighted]"))
            clickItem(e);
        }}
        onKeyDown={listKeyDown(props.onKeyDown)}
      />
    </>
  );
}

function ContextMenuGroup({ ...props }: React.ComponentProps<typeof MenuPrimitive.MenuGroup>) {
  if (useCollecting())
    return <NativeRow slot="group">{props.children as React.ReactNode}</NativeRow>;
  return <MenuPrimitive.MenuGroup {...props} />;
}

function ContextMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuGroupLabel> & {
  inset?: boolean;
}) {
  if (useCollecting())
    return <NativeRow slot="label">{props.children as React.ReactNode}</NativeRow>;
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

function ContextMenuItem({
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
  const disabled = isDisabled(props.disabled, disabledWhy);
  if (useCollecting())
    return (
      <NativeRow slot="item" disabled={disabled} run={() => props.onClick?.(pickEvent() as never)}>
        {children as React.ReactNode}
      </NativeRow>
    );
  return (
    <MenuPrimitive.MenuItem
      data-inset={inset}
      data-variant={variant}
      className={cn(
        "group/context-menu-item relative flex min-h-7 cursor-default items-center gap-2 rounded-md px-2 py-1 text-xs/relaxed outline-hidden select-none focus:bg-accent focus:text-accent-fg not-data-[variant=destructive]:focus:**:text-accent-fg data-inset:pl-7.5 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5 data-[variant=destructive]:*:[svg]:text-destructive",
        withReason(disabledWhy),
        className,
      )}
      {...props}
      onClick={disabled ? undefined : props.onClick}
      disabled={disabled}
      title={disabledWhy || props.title}
    >
      {children as React.ReactNode}
    </MenuPrimitive.MenuItem>
  );
}

function ContextMenuSub({ ...props }: React.ComponentProps<typeof MenuPrimitive.MenuSub>) {
  if (useCollecting()) return <NativeRow slot="sub">{props.children as React.ReactNode}</NativeRow>;
  return <MenuPrimitive.MenuSub {...props} />;
}

function ContextMenuSubTrigger({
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
  const disabled = isDisabled(props.disabled, disabledWhy);
  if (useCollecting())
    return (
      <NativeRow slot="sub-trigger" disabled={disabled}>
        {children as React.ReactNode}
      </NativeRow>
    );
  return (
    <MenuPrimitive.MenuSubTrigger
      data-inset={inset}
      className={cn(
        "flex min-h-7 cursor-default items-center gap-2 rounded-md px-2 py-1 text-xs outline-hidden select-none focus:bg-accent focus:text-accent-fg not-data-[variant=destructive]:focus:**:text-accent-fg data-inset:pl-7.5 data-open:bg-accent data-open:text-accent-fg data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        withReason(disabledWhy),
        className,
      )}
      {...props}
      disabled={disabled}
      title={disabledWhy || props.title}
    >
      {children}
      <RiArrowRightSLine className="ml-auto" />
    </MenuPrimitive.MenuSubTrigger>
  );
}

function ContextMenuSubContent({ ...props }: React.ComponentProps<typeof ContextMenuContent>) {
  return (
    <ContextMenuContent
      className="motion-instant shadow-lg animate-none! bg-popover/70 backdrop-blur-2xl backdrop-saturate-150 **:data-[slot$=-item]:focus:bg-fg/10 **:data-[slot$=-item]:data-highlighted:bg-fg/10 **:data-[slot$=-separator]:bg-fg/5 **:data-[slot$=-trigger]:focus:bg-fg/10 **:data-[slot$=-trigger]:aria-expanded:bg-fg/10! **:data-[variant=destructive]:focus:bg-fg/10! **:data-[variant=destructive]:text-accent-fg! **:data-[variant=destructive]:**:text-accent-fg!"
      side="right"
      {...props}
    />
  );
}

function ContextMenuCheckboxItem({
  value,
  className,
  children,
  checked,
  inset,
  disabledWhy,
  ...props
}: Omit<React.ComponentProps<typeof MenuPrimitive.MenuCheckboxItem>, "value" | "children"> & {
  value?: string;
  children?: React.ReactNode;
} & Reason & {
    inset?: boolean;
  }) {
  const id = React.useId();
  const disabled = isDisabled(props.disabled, disabledWhy);
  if (useCollecting())
    return (
      <NativeRow
        slot="item"
        disabled={disabled}
        checked={!!checked}
        run={() => {
          const event = pickEvent();
          props.onCheckedChange?.(!checked, pickDetails(event));
          props.onClick?.(event as never);
        }}
      >
        {children as React.ReactNode}
      </NativeRow>
    );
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
      onClick={disabled ? undefined : props.onClick}
      disabled={disabled}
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

const NativeRadioGroup = React.createContext<React.ComponentProps<
  typeof MenuPrimitive.MenuRadioGroup
> | null>(null);

function ContextMenuRadioGroup({
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuRadioGroup>) {
  if (useCollecting())
    return (
      <NativeRadioGroup.Provider value={props}>
        <NativeRow slot="group">{props.children as React.ReactNode}</NativeRow>
      </NativeRadioGroup.Provider>
    );
  return <MenuPrimitive.MenuRadioGroup {...props} />;
}

function ContextMenuRadioItem({
  className,
  children,
  inset,
  disabledWhy,
  ...props
}: Omit<React.ComponentProps<typeof MenuPrimitive.MenuRadioItem>, "children"> & {
  children?: React.ReactNode;
} & Reason & {
    inset?: boolean;
  }) {
  const group = React.useContext(NativeRadioGroup);
  const disabled = isDisabled(props.disabled, disabledWhy);
  if (useCollecting())
    return (
      <NativeRow
        slot="item"
        disabled={disabled}
        checked={group?.value === props.value}
        run={() => {
          const event = pickEvent();
          group?.onValueChange?.(props.value, pickDetails(event));
          props.onClick?.(event as never);
        }}
      >
        {children as React.ReactNode}
      </NativeRow>
    );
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
      onClick={disabled ? undefined : props.onClick}
      disabled={disabled}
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

function ContextMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuSeparator>) {
  if (useCollecting()) return <NativeRow slot="separator" />;
  return (
    <MenuPrimitive.MenuSeparator
      className={cn("-mx-1 my-1 h-px bg-border/50", className)}
      {...props}
    />
  );
}

function ContextMenuShortcut({ className, ...props }: React.ComponentProps<"span">) {
  if (useCollecting()) return <NativeRow slot="shortcut">{props.children}</NativeRow>;
  return (
    <span
      data-slot="context-menu-shortcut"
      className={cn(
        "ml-auto shrink-0 pl-4 text-[0.625rem] tracking-widest whitespace-nowrap text-muted-fg group-focus/context-menu-item:text-accent-fg",
        className,
      )}
      {...props}
    />
  );
}

const { createMenuController } = MenuPrimitive;

export {
  createMenuController,
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuCheckboxItem,
  ContextMenuRadioItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuGroup,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuRadioGroup,
};
