import { RiArrowDownLine, RiArrowUpLine, RiDraggable } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@sprocket/ui/chrome/dropdown-menu";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Popover, PopoverContent, PopoverTrigger } from "@sprocket/ui/chrome/popover";
import { Sortable, SortableHandle, SortableItem } from "@sprocket/ui/chrome/sortable";
import { useState } from "react";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { SECTION_NAMES, type HomeSection, type HomeSettings, type Placed } from "./home.ts";
import { StartPage } from "./StartPage.tsx";

const nameOf = (id: string) => SECTION_NAMES[id as HomeSection];

export function Customize({
  home,
  sections,
  onChange,
  problem,
}: {
  home: HomeSettings;
  sections: Placed[];
  /** Null goes back to the first ones. */
  onChange: (sections: Placed[] | null) => void;
  problem?: string;
}) {
  const toggle = (id: HomeSection, shown: boolean) =>
    onChange(sections.map((section) => (section.id === id ? { id, shown } : section)));
  const move = (from: number, to: number) => {
    const next = [...sections];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };

  return (
    <Popover>
      <PopoverTrigger render={<Button size="lg" variant="outline" />}>Customize</PopoverTrigger>
      <PopoverContent align="end" sideOffset={6} className="grid gap-3 p-4">
        {/* A hidden one stays in its place, so turning it on again puts it back there. */}
        <Sortable
          ids={sections.map(({ id }) => id)}
          onMove={move}
          label={nameOf}
          render={<ul />}
          aria-label="Sections"
          className="grid gap-1"
        >
          {sections.map(({ id, shown }, at) => (
            <SortableItem
              key={id}
              value={id}
              render={<li />}
              className="flex h-8 items-center justify-between gap-2 rounded-md data-drag-preview:bg-popover!"
            >
              <LabeledCheckbox
                label={nameOf(id)}
                checked={shown}
                onChange={(on) => toggle(id, on)}
              />
              <Grip id={id} at={at} count={sections.length} onMove={move} />
            </SortableItem>
          ))}
        </Sortable>
        {home.sections && (
          <Button
            size="lg"
            variant="ghost"
            className="justify-self-start"
            onClick={() => onChange(null)}
          >
            Reset
          </Button>
        )}
        <FieldError className="text-sm">{problem}</FieldError>
        <div className="border-t pt-3">
          <StartPage start={home.start} />
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Drags its row, or moves it with Space and the arrow keys. A click has the same in a menu. */
function Grip({
  id,
  at,
  count,
  onMove,
}: {
  id: HomeSection;
  at: number;
  count: number;
  onMove: (from: number, to: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [grip, setGrip] = useState<HTMLButtonElement | null>(null);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <SortableHandle
        ref={setGrip}
        value={id}
        aria-label={`Move ${nameOf(id)}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="motion-hover grid size-8 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-fg outline-none hover:bg-accent hover:text-fg focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing aria-expanded:bg-accent"
      >
        <RiDraggable className="size-4" />
      </SortableHandle>
      <DropdownMenuContent
        anchor={grip}
        align="end"
        className="w-40"
        aria-label={`Move ${nameOf(id)}`}
      >
        <DropdownMenuItem
          disabledWhy={at === 0 ? "It's already first" : undefined}
          onClick={() => onMove(at, at - 1)}
        >
          <RiArrowUpLine />
          Move Up
        </DropdownMenuItem>
        <DropdownMenuItem
          disabledWhy={at === count - 1 ? "It's already last" : undefined}
          onClick={() => onMove(at, at + 1)}
        >
          <RiArrowDownLine />
          Move Down
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
