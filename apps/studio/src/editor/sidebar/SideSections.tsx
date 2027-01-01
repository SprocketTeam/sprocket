import { RiArrowRightSLine } from "@remixicon/react";
import { Fragment, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import type { DropdownMenuCheckboxItem } from "@sprocket/ui/chrome/dropdown-menu";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  useDefaultLayout,
  usePanelRef,
} from "@sprocket/ui/chrome/resizable";
import { Toolbar } from "@sprocket/ui/chrome/toolbar";
import { layoutKey } from "../shell/dock/dock.ts";
import {
  sectionRegistry,
  sectionRequest,
  hideSection,
  useSectionHidden,
  type SectionInfo,
} from "./sections.ts";

const HEADER = 28;
// Matches --motion-enter, plus a frame.
const ANIMATION_MS = 220;

export interface Section extends SectionInfo {
  /** ToolbarButtons, which the arrow keys move between. */
  action?: ReactNode;
  /** Items above Collapse in the header's right-click menu. */
  menu?: ReactNode;
  defaultOpen?: boolean;
  minSize?: number;
  defaultSize?: string;
  children: ReactNode;
}

export function SideSections({ id, sections }: { id: string; sections: Section[] }) {
  const isHidden = useSectionHidden();
  const shownSections = sections.filter((s) => !isHidden(id, s));
  const info = JSON.stringify(
    sections.map(({ id, title, menuTitle, defaultHidden, perProject }) => ({
      id,
      title,
      menuTitle,
      defaultHidden,
      perProject,
    })),
  );
  useEffect(() => {
    sectionRegistry.set({ ...sectionRegistry.get(), [id]: JSON.parse(info) });
  }, [id, info]);
  const saved = useDefaultLayout({
    id: layoutKey(`sections:${id}`),
    storage: localStorage,
    panelIds: shownSections.map((s) => s.id),
  });
  const [animating, setAnimating] = useState(false);
  // Hidden (another side view, or the side bar closed), its dividers would still catch presses.
  const group = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = group.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setShown(entry!.contentRect.width > 0 && entry!.contentRect.height > 0),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const animate = () => {
    setAnimating(true);
    setTimeout(() => setAnimating(false), ANIMATION_MS);
  };
  return (
    <ResizablePanelGroup
      orientation="vertical"
      className={cn("min-h-0 flex-1", animating && "motion-panels")}
      defaultLayout={saved.defaultLayout}
      onLayoutChanged={saved.onLayoutChanged}
      elementRef={group}
      disabled={!shown}
    >
      {shownSections.map((section, i) => (
        <Fragment key={section.id}>
          {i > 0 && <ResizableHandle disabled={!shown} />}
          <SectionPanel
            group={id}
            section={section}
            all={sections}
            animating={animating}
            onToggle={animate}
          />
        </Fragment>
      ))}
    </ResizablePanelGroup>
  );
}

function SectionPanel({
  group,
  section,
  all,
  animating,
  onToggle,
}: {
  group: string;
  section: Section;
  all: Section[];
  animating: boolean;
  onToggle: () => void;
}) {
  const panel = usePanelRef();
  const [open, setOpen] = useState(section.defaultOpen ?? true);
  const toggle = () => {
    onToggle();
    if (open) panel.current?.collapse();
    else panel.current?.expand();
  };
  const asked = sectionRequest.useValue();
  const expandIfAsked = useEffectEvent(() => {
    if (asked?.key !== `${group}/${section.id}` || open) return;
    onToggle();
    panel.current?.expand();
  });
  useEffect(() => expandIfAsked(), [asked]);
  return (
    <ResizablePanel
      id={section.id}
      panelRef={panel}
      collapsible
      collapsedSize={`${HEADER}px`}
      minSize={`${section.minSize ?? HEADER * 5}px`}
      defaultSize={open ? section.defaultSize : `${HEADER}px`}
      onResize={(size) => setOpen(size.inPixels > HEADER + 1)}
      className="flex flex-col"
    >
      {/* Like VS Code, the whole header toggles; its actions sit inside it. */}
      <ContextMenu>
        <ContextMenuTrigger
          render={
            <div
              className="group/section motion-hover flex h-7 shrink-0 cursor-default items-center pr-1 hover:bg-accent"
              data-open={open || undefined}
              onClick={toggle}
            />
          }
        >
          <button
            type="button"
            aria-expanded={open}
            className="flex h-7 min-w-0 flex-1 items-center gap-1 px-1 text-[11px] font-semibold tracking-wide text-fg uppercase outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <RiArrowRightSLine
              className={cn("size-4 shrink-0 transition-transform", open && "rotate-90")}
            />
            <span className="truncate">{section.title}</span>
          </button>
          {open && section.action && (
            <Toolbar
              aria-label={`${section.title} tools`}
              className="shrink-0 gap-0"
              onClick={(e) => e.stopPropagation()}
            >
              {section.action}
            </Toolbar>
          )}
        </ContextMenuTrigger>
        <ContextMenuContent className={section.menu ? "min-w-52" : undefined}>
          {section.menu}
          {section.menu && <ContextMenuSeparator />}
          <ContextMenuItem onClick={toggle}>{open ? "Collapse" : "Expand"}</ContextMenuItem>
          {all.length > 1 && <ContextMenuSeparator />}
          <SectionToggles group={group} sections={all} />
        </ContextMenuContent>
      </ContextMenu>
      {(open || animating) && (
        <div className="scroll-fade min-h-0 flex-1 overflow-auto">{section.children}</div>
      )}
    </ResizablePanel>
  );
}

/** A checkbox per section; the last one shown can't be hidden, so the view is never empty. */
export function SectionToggles({
  group,
  sections,
  Item = ContextMenuCheckboxItem,
}: {
  group: string;
  sections: SectionInfo[];
  Item?: typeof ContextMenuCheckboxItem | typeof DropdownMenuCheckboxItem;
}) {
  const isHidden = useSectionHidden();
  if (sections.length < 2) return null;
  const shownCount = sections.filter((s) => !isHidden(group, s)).length;
  return sections.map((s) => {
    const shown = !isHidden(group, s);
    return (
      <Item
        key={s.id}
        checked={shown}
        disabledWhy={shown && shownCount === 1 ? "One has to stay" : undefined}
        onCheckedChange={(on) => hideSection(group, s, !on)}
      >
        {s.menuTitle ?? s.title}
      </Item>
    );
  });
}
