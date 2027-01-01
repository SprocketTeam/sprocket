import { cn } from "@sprocket/ui/lib/utils";
import { RiArrowRightSLine, RiDraggable } from "@remixicon/react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@sprocket/ui/chrome/accordion";
import { SortableHandle, SortableItem } from "@sprocket/ui/chrome/sortable";
import { Hint } from "../../../ui/Hint.tsx";
import { useAssetDrop } from "../../../ui/useAssetDrop.ts";
import { moveBetweenSections } from "./sectionKeys.ts";

// Sections only reorder within their zone; inherited scripts don't move at all.
export function Zone({
  label,
  shown,
  children,
}: {
  label: string;
  shown: boolean;
  children: React.ReactNode;
}) {
  if (!shown) return null;
  return (
    <div role="group" aria-label={label} className="mt-3 border-t">
      {/* <div className="px-3 pt-2 pb-1 text-2xs font-medium text-muted-fg">{label}</div> */}
      {children}
    </div>
  );
}

export function Section({
  title,
  icon,
  doc,
  hint,
  action,
  editing,
  onDoubleClick,
  defaultOpen = true,
  sortId,
  sortDisabled,
  onAssetDrop,
  children,
}: {
  title: React.ReactNode;
  icon?: React.ReactNode;
  doc?: React.ReactNode;
  hint?: React.ReactNode;
  action?: React.ReactNode;
  /** Shown in place of the title, like a rename input; it can't sit inside the trigger. */
  editing?: React.ReactNode;
  onDoubleClick?: () => void;
  defaultOpen?: boolean;
  /** Makes the section draggable inside a Sortable. */
  sortId?: string;
  sortDisabled?: boolean;
  /** Takes an image or sound dragged from Assets; says whether it went anywhere. */
  onAssetDrop?: (assetId: string, ids: string[]) => boolean;
  children: React.ReactNode;
}) {
  const { over, dropProps } = useAssetDrop(onAssetDrop);
  const handle = !!sortId && !sortDisabled;
  const label = (
    <span className="flex min-w-0 flex-1 items-center gap-1.5">
      {icon}
      <span className="truncate">{title}</span>
      {hint && <span className="ml-auto truncate font-normal opacity-80">{hint}</span>}
    </span>
  );
  const body = (
    <>
      <Accordion defaultValue={defaultOpen ? ["section"] : []}>
        <AccordionItem value="section" className="border-b">
          <Hint label={editing ? undefined : doc}>
            <div className="group/head motion-hover relative flex items-center pr-1 hover:bg-accent">
              {handle && (
                // Sits on the chevron and takes its place on hover, so nothing moves sideways.
                <SortableHandle
                  value={sortId}
                  className="absolute inset-y-0 left-2 z-10 my-auto flex h-6 w-4 cursor-grab touch-none items-center justify-center rounded-sm text-muted-fg opacity-0 outline-none group-hover/head:opacity-100 hover:text-fg focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/30"
                  aria-label={`Reorder ${typeof title === "string" ? title : "script"}`}
                >
                  <RiDraggable className="size-3.5" />
                </SortableHandle>
              )}
              {editing ? (
                <div className="flex min-w-0 flex-1 items-center py-1 pl-7">{editing}</div>
              ) : (
                <AccordionTrigger
                  headingClassName="min-w-0 flex-1"
                  onDoubleClick={onDoubleClick}
                  data-section
                  onKeyDown={moveBetweenSections}
                  className="group flex min-w-0 flex-1 items-center gap-1 px-2 py-2 text-left text-xs font-medium text-muted-fg outline-none after:absolute after:inset-0 hover:text-fg focus-visible:ring-2 focus-visible:ring-ring/30"
                >
                  <RiArrowRightSLine
                    className={cn(
                      "size-4 shrink-0 transition-transform duration-(--motion-hover) group-data-open:rotate-90",
                      handle && "group-hover/head:opacity-0",
                    )}
                  />
                  {label}
                </AccordionTrigger>
              )}
              {action && <div className="relative z-10 flex shrink-0 items-center">{action}</div>}
            </div>
          </Hint>
          <AccordionContent>
            <div className="space-y-2 px-3 pb-3">{children}</div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </>
  );
  const box = cn("relative bg-background", over && "ring-2 ring-primary ring-inset");
  return sortId ? (
    // Only its title is carried, however tall it is.
    <SortableItem value={sortId} className={cn(box, "data-drag-preview:max-h-8")} {...dropProps}>
      {body}
    </SortableItem>
  ) : (
    <div className={box} {...dropProps}>
      {body}
    </div>
  );
}
