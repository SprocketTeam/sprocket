import * as Blockly from "blockly/core";
import { DetailStrip } from "../../ui/DetailStrip.tsx";
import { Button } from "@sprocket/ui/chrome/button";
import type { Anchor } from "../../blocks/workspace.ts";
import {
  RiAddLine,
  RiArrowDownSLine,
  RiArrowLeftRightLine,
  RiCheckLine,
  RiCornerDownRightLine,
} from "@remixicon/react";
import {
  type PointerEvent,
  type ReactNode,
  type RefObject,
  createContext,
  memo,
  use,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { useVirtual } from "@sprocket/ui/hooks/use-virtual";
import { cn } from "@sprocket/ui/lib/utils";
import { previewOfState, type PreviewContext } from "../../blocks/preview.ts";
import type { BlockTheme } from "../../blocks/palette.ts";
import { BlockPreview } from "./BlockPreview.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@sprocket/ui/chrome/dropdown-menu";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  createComboboxController,
} from "@sprocket/ui/chrome/combobox";
import { InputGroupAddon } from "@sprocket/ui/chrome/input-group";
import { listMove, takeKey } from "@sprocket/ui/lib/list-keys";
import { Popover, PopoverContent } from "@sprocket/ui/chrome/popover";
import { Separator } from "@sprocket/ui/chrome/separator";
import {
  browsable,
  isBuiltInGroup,
  listable,
  completeWord,
  matchedText,
  rank,
  type Completion,
} from "../../blocks/completion.ts";
import type { PlacementMode, Target } from "../../blocks/workspace.ts";
import { useStudio } from "../../project/store.ts";
import { setSetting, useSetting } from "../../settings.ts";
import {
  DOCK,
  dockGrowth,
  dockStart,
  groupRows,
  layoutMenu,
  pastDragRadius,
  pointerMoved,
  railKey,
  railScroll,
  suggestions,
  type Line,
  type MenuLayout,
  type Row,
} from "./blockMenu.ts";
import { useMotionReduced } from "../../motion.ts";
import type { PopupChoice } from "./BlockEditor.tsx";

interface Props {
  choices: PopupChoice[];
  index: number;
  at: Anchor;
  /** The script the menu is open in. */
  context: PreviewContext;
  onPick: (completion: Completion, target: Target) => void;
  /** Pressing a block and moving off it drags a new one onto the canvas, as Scratch's palette does. */
  onDragOut?: (completion: Completion, from: globalThis.PointerEvent) => void;
  onClose: (restore: boolean) => void;
}

const SUGGESTED = "Suggested";
// Holding an arrow key walks past categories; the list catches up between repeats.
const HELD_MS = 60;

const MenuContext = createContext<PreviewContext | undefined>(undefined);

const previewOf = (item: Completion, theme: BlockTheme, context?: PreviewContext) =>
  item.block && !item.requires
    ? previewOfState(item.block, theme, item.detail === "boolean", context)
    : undefined;

// A block that can't be drawn can't be made either. One that needs an extension isn't known yet.
const builds = (item: Completion, theme: BlockTheme, context?: PreviewContext) =>
  previewOf(item, theme, context) !== null;

const canDragOut = (item: Completion) => !!item.block && !item.requires;

const HEADING: Record<Exclude<PlacementMode, "add">, string> = {
  insert: "Insert Block",
  replace: "Replace Block",
};

const PLACEHOLDER: Record<PlacementMode, string> = {
  add: "Add a block, or type code",
  insert: "Insert a block, or type code",
  replace: "Replace with…",
};

export function CompletionPopup({
  choices,
  index: initial,
  at,
  context,
  onPick,
  onDragOut,
  onClose,
}: Props) {
  const recency = useStudio((s) => s.recency);
  const [index, setIndex] = useState(initial);
  const choice = choices[index] ?? choices[0]!;
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState<Completion | undefined>();
  const typing = query.trim() !== "";
  const suggesting = useSetting("blocks.suggested");
  const suggested = useMemo(
    () =>
      typing || !suggesting
        ? []
        : suggestions(browsable(choice.set), listable(choice.set), recency),
    [choice, typing, recency, suggesting],
  );
  const theme = useStudio((s) => s.blockTheme);
  const items = useMemo(
    () =>
      typing
        ? rank(choice.set, query, recency).filter(
            (item) => !item.key.startsWith("compose:") || builds(item, theme, context),
          )
        : [...suggested, ...browsable(choice.set)],
    [choice, query, typing, recency, suggested, theme, context],
  );
  const list = useRef<ListHandle>(null);
  const [rows] = useState(() => createComboboxController<number>());
  const inputRef = useRef<HTMLInputElement>(null);
  const [inView, setInView] = useState<string>();
  const active = useRef(-1);
  const heading =
    choice.placement.mode === "add" ? choice.set.heading : HEADING[choice.placement.mode];
  const sections = useMemo(
    () =>
      !items.length
        ? []
        : typing
          ? [{ name: heading, rows: items.map((item): Row => ({ item })) }]
          : [
              ...(suggested.length
                ? [{ name: SUGGESTED, rows: suggested.map((item): Row => ({ item })) }]
                : []),
              ...groupRows(items.slice(suggested.length)),
            ],
    [items, typing, heading, suggested],
  );
  const layout = useMemo(() => layoutMenu(sections), [sections]);
  const current = highlighted ?? layout.items[0];
  // Browsing, only the row under the pointer or keys is described; typing, Enter's pick is.
  const described = typing ? current : highlighted;
  const completion = useMemo(
    () => (typing ? completeWord(choice.set, query, recency) : null),
    [choice, query, typing, recency],
  );
  // Enter reaches both our handler and the combobox's; only the first one counts.
  const picked = useRef(false);
  const pick = (item: Completion) => {
    if (picked.current || !builds(item, theme, context)) return;
    picked.current = true;
    onPick(item, choice.placement.target);
  };
  const choose = (next: number) => {
    setIndex(next);
    setHighlighted(undefined);
    inputRef.current?.focus();
  };
  const addIndex = choices.findIndex((c) => c.placement.mode === "add");
  const rail = !typing && sections.length > 3 ? sections : null;
  const firstExtension =
    rail?.findIndex((s) => s.name !== SUGGESTED && !isBuiltInGroup(s.name)) ?? -1;
  const railItems = useRef<(HTMLButtonElement | null)[]>([]);
  const follow = useRef<ReturnType<typeof setTimeout>>(undefined);
  const reduceMotion = useMotionReduced();
  const {
    rail: dockRail,
    column: dockColumn,
    on: dockOn,
    overRow: dockOverRow,
    settle: dockSettle,
    reveal: dockReveal,
    mark: dockMark,
    onPointerMove: dockPointerMove,
    onPointerLeave: dockPointerLeave,
  } = useDock(!reduceMotion, firstExtension);
  // Left from the box goes to the category in view; arrows walk the rail, Right or Enter goes
  // back to the box with that category's first block highlighted.
  const focusRail = (at: number) => {
    railItems.current[at]?.focus({ preventScroll: true });
    dockReveal(at);
  };
  const onRailKey = (e: React.KeyboardEvent, focused: number) => {
    // Keys take over from the pointer, starting at the category it was on.
    const hovered = e.key === "ArrowDown" || e.key === "ArrowUp" ? dockSettle() : -1;
    const at = hovered >= 0 ? hovered : focused;
    const move = railKey(e, at, rail?.length ?? 0);
    if (!move || move === "leave") return;
    e.preventDefault();
    e.stopPropagation();
    clearTimeout(follow.current);
    if (move === "enter") {
      inputRef.current?.focus();
      list.current?.enter(at);
    } else {
      focusRail(move.to);
      if (e.repeat) follow.current = setTimeout(() => list.current?.jump(move.to, true), HELD_MS);
      else list.current?.jump(move.to, true);
    }
  };
  useEffect(() => () => clearTimeout(follow.current), []);

  return (
    <Popover
      open
      onOpenChange={(open, details) => !open && onClose(details.reason !== "outside-press")}
    >
      <PopoverContent
        anchor={
          at instanceof Element
            ? at
            : { getBoundingClientRect: () => new DOMRect(at.x, at.y, 0, 0) }
        }
        align={at instanceof HTMLElement ? "end" : "start"}
        className={cn(
          "max-h-(--available-height) max-w-[calc(100vw-1rem)] gap-0 p-0",
          rail ? "w-[26rem]" : "w-96",
        )}
        aria-label={heading}
        onKeyDown={(e) => keysToBox(e, inputRef.current)}
      >
        <Combobox<number>
          controller={rows}
          open
          // By place, because a suggested block is in the list twice.
          items={layout.items.map((item, value) => ({ value, label: item.label }))}
          itemToValue={String}
          filter={false}
          value={null}
          query={query}
          onQueryChange={(value, details) => {
            if (details.reason !== "input-change") return;
            setQuery(value);
            setHighlighted(undefined);
          }}
          onValueChange={(at) => at !== null && pick(layout.items[at]!)}
          onOpenChange={(_, { reason }) => reason === "escape-key" && onClose(true)}
          onHighlight={(at, { event }) => {
            // Opening highlights the first row on its own; that isn't someone choosing it.
            if (!event && !typing && active.current < 0) return;
            setHighlighted(at === null ? undefined : layout.items[at]);
            active.current = at ?? -1;
            // The row may not be mounted yet, so the combobox can't scroll to it itself.
            if (at !== null && event?.type === "keydown") list.current?.reveal(at);
          }}
          autoHighlight
        >
          <ComboboxInput
            ref={inputRef}
            autoFocus
            showTrigger={false}
            placeholder={PLACEHOLDER[choice.placement.mode]}
            aria-label={heading}
            aria-keyshortcuts={typing ? undefined : "Shift+ArrowDown Shift+ArrowUp"}
            className="m-1 h-7 w-auto border-none bg-input/20 font-mono text-xs shadow-none"
            onKeyDown={(e) => {
              // The rows out of sight aren't mounted, so the combobox can't find them itself.
              const move = rail && dockOverRow() >= 0 ? null : listMove(e);
              if (move) {
                takeKey(e);
                if (move === "first" || move === "last") list.current?.edge(move);
                else list.current?.step(move === "nextGroup" ? 1 : -1, active.current);
              } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && e.shiftKey && !typing) {
                e.preventDefault();
                list.current?.step(e.key === "ArrowDown" ? 1 : -1, active.current);
              } else if (
                (e.key === "ArrowDown" || e.key === "ArrowUp") &&
                rail &&
                dockOverRow() >= 0
              ) {
                e.preventDefault();
                onRailKey(e, 0);
              } else if (e.key === "ArrowLeft" && rail) {
                e.preventDefault();
                const inSection =
                  active.current >= 0 ? list.current?.sectionOf(active.current) : -1;
                const shown = rail.findIndex((r) => r.name === inView);
                focusRail(
                  inSection !== undefined && inSection >= 0 ? inSection : Math.max(0, shown),
                );
              } else if (e.key === "Tab") {
                e.preventDefault();
                if (completion) {
                  setQuery(completion);
                  setHighlighted(undefined);
                }
              } else if (e.key === "Enter" && current) {
                // The combobox does nothing when its own highlight is gone, such as after the pointer left.
                e.preventDefault();
                pick(current);
              } else if (
                e.key === "Backspace" &&
                query === "" &&
                addIndex >= 0 &&
                index !== addIndex
              ) {
                choose(addIndex);
              }
            }}
          >
            {/* A single place can't be changed, so it isn't worth the room. */}
            {choices.length > 1 && (
              <InputGroupAddon align="inline-start" className="pr-0">
                <PlacementPicker choices={choices} index={index} onChoose={choose} />
              </InputGroupAddon>
            )}
            <GhostText inputRef={inputRef} query={query} item={current} completion={completion} />
          </ComboboxInput>
          <ComboboxEmpty>No matches</ComboboxEmpty>
          <div className="group/body flex min-h-0 border-t">
            {rail && (
              <ContextMenu>
                <ContextMenuTrigger render={<div className="group/fades relative w-8 shrink-0" />}>
                  <nav
                    ref={dockRail}
                    aria-label="Categories"
                    onPointerMove={dockPointerMove}
                    onPointerLeave={dockPointerLeave}
                    onScroll={dockMark}
                    className={cn(
                      "group/rail peer absolute inset-y-0 left-0 z-20 w-8 overflow-x-hidden border-r bg-popover transition-[width] duration-(--motion-enter) ease-(--motion-ease) focus-within:w-36 data-over:w-36",
                      dockOn ? "overflow-y-hidden" : "overflow-y-auto",
                    )}
                  >
                    <div
                      ref={dockColumn}
                      className="sp-dock flex flex-col gap-px p-1 will-change-transform"
                    >
                      {rail.map((section, s) => {
                        const first = section.rows[0]?.item;
                        return (
                          <button
                            key={section.name}
                            type="button"
                            ref={(el) => {
                              railItems.current[s] = el;
                            }}
                            tabIndex={-1}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => list.current?.jump(s)}
                            onKeyDown={(e) => onRailKey(e, s)}
                            aria-current={inView === section.name || undefined}
                            className={cn(
                              "sp-dock-item relative flex shrink-0 items-center rounded px-1.5 text-left text-[11px] whitespace-nowrap text-muted-fg outline-none hover:bg-accent/60 hover:text-fg focus:text-fg focus:ring-2 focus:ring-ring focus:ring-inset aria-current:bg-accent aria-current:font-medium aria-current:text-accent-fg",
                              s === firstExtension &&
                                "mt-3 before:absolute before:inset-x-0 before:-top-1.75 before:h-px before:bg-border",
                            )}
                          >
                            <span className="sp-dock-face flex min-w-0 items-center gap-1.5">
                              <span
                                aria-hidden
                                className="size-2.5 shrink-0 rounded-full border border-black/20"
                                style={{
                                  background:
                                    section.name === SUGGESTED
                                      ? "var(--block-comment)"
                                      : (first?.color ?? `var(--block-${first?.category})`),
                                }}
                              />
                              <span className="truncate opacity-0 -translate-x-1 transition-[opacity,translate] duration-(--motion-enter) ease-(--motion-ease) group-focus-within/rail:translate-x-0 group-focus-within/rail:opacity-100 group-data-over/rail:translate-x-0 group-data-over/rail:opacity-100">
                                {section.name}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </nav>
                  <div
                    aria-hidden
                    className={cn(
                      RAIL_FADE,
                      "top-0 bg-linear-to-b group-data-above/fades:opacity-100 group-data-above/fades:transition-[width]",
                    )}
                  />
                  <div
                    aria-hidden
                    className={cn(
                      RAIL_FADE,
                      "bottom-0 bg-linear-to-t group-data-below/fades:opacity-100 group-data-below/fades:transition-[width]",
                    )}
                  />
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuCheckboxItem
                    checked={suggesting}
                    onCheckedChange={(on) => setSetting("blocks.suggested", on)}
                  >
                    Show Suggestions
                  </ContextMenuCheckboxItem>
                </ContextMenuContent>
              </ContextMenu>
            )}
            <MenuContext value={context}>
              <BlockList
                handle={list}
                rows={rows}
                layout={layout}
                wide={!!rail}
                reduceMotion={reduceMotion}
                onInView={setInView}
                onEnter={(at) => {
                  setHighlighted(layout.items[at]);
                  active.current = at;
                }}
                onDragOut={onDragOut}
              />
            </MenuContext>
          </div>
        </Combobox>
        <DetailStrip>{described && plainDoc(described.doc)}</DetailStrip>
      </PopoverContent>
    </Popover>
  );
}

const RAIL_FADE =
  "pointer-events-none absolute left-0 z-20 h-8 w-[calc(--spacing(8)-1px)] from-popover to-transparent opacity-0 transition-[opacity,width] duration-(--motion-enter) ease-(--motion-ease) peer-focus-within:w-[calc(--spacing(36)-1px)] peer-data-over:w-[calc(--spacing(36)-1px)]";

const MODE = {
  add: { icon: RiAddLine, effect: "Choose where to place it" },
  insert: { icon: RiCornerDownRightLine, effect: "Changes this script" },
  replace: { icon: RiArrowLeftRightLine, effect: "Changes this script" },
} satisfies Record<PlacementMode, { icon: typeof RiAddLine; effect: string }>;

const TONE: Record<PlacementMode, string> = {
  add: "bg-muted text-muted-fg hover:text-fg",
  insert: "bg-primary/15 text-primary hover:bg-primary/25",
  replace: "bg-primary/15 text-primary hover:bg-primary/25",
};

function PlacementPicker({
  choices,
  index,
  onChoose,
}: {
  choices: PopupChoice[];
  index: number;
  onChoose: (index: number) => void;
}) {
  const { placement } = choices[index]!;
  const Icon = MODE[placement.mode].icon;
  const face = (
    <>
      <Icon className="size-3" />
      <span className="truncate">{placement.label}</span>
    </>
  );
  const chip = cn(
    "h-5 max-w-40 gap-1 rounded-sm px-1.5 font-sans text-2xs font-medium",
    TONE[placement.mode],
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" className={chip} />}>
        {face}
        <RiArrowDownSLine className="size-3 opacity-70" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        {choices.map(({ placement: p }, i) => {
          const ItemIcon = MODE[p.mode].icon;
          return (
            <DropdownMenuItem key={i} onClick={() => onChoose(i)} className="items-start gap-2">
              <ItemIcon className={cn("mt-0.5", p.mode !== "add" && "text-primary")} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{p.label}</span>
                <span className="text-2xs text-muted-fg">{MODE[p.mode].effect}</span>
              </span>
              {i === index && <RiCheckLine className="mt-0.5" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface GhostLayout {
  left: number;
  width: number;
  font: string;
  indent: number;
  scrolled: boolean;
}

// The rest of the label or alias the query matched, drawn in the box around what's typed.
function GhostText({
  inputRef,
  query,
  item,
  completion,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  query: string;
  item: Completion | undefined;
  completion: string | null;
}) {
  // Shows what Tab will finish to, when it can.
  const matched = completion
    ? { text: completion, start: 0 }
    : item && query
      ? matchedText(item, query)
      : null;
  const lower = matched?.text.toLowerCase() ?? "";
  const q = query.toLowerCase();
  const at =
    matched && matched.start >= 0 && lower.startsWith(q, matched.start) ? matched.start : -1;
  const before = matched && at > 0 ? matched.text.slice(0, at) : "";
  const after = matched && at >= 0 ? matched.text.slice(at + query.length) : "";
  const spread = matched && at < 0 ? matched.text : "";
  const measure = useRef<HTMLSpanElement>(null);
  const [layout, setLayout] = useState<GhostLayout | null>(null);

  // oxlint-disable-next-line react-hooks/exhaustive-deps -- setLayout keeps the old layout when nothing moved
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const indent = before ? (measure.current?.offsetWidth ?? 0) : 0;
    el.style.textIndent = indent ? `${indent}px` : "";
    const style = getComputedStyle(el);
    const pad = parseFloat(style.paddingLeft);
    const next: GhostLayout = {
      left: el.offsetLeft + pad,
      width: el.clientWidth - pad - parseFloat(style.paddingRight),
      font: style.font,
      indent,
      scrolled: el.scrollLeft > 0,
    };
    setLayout((old) =>
      old &&
      old.left === next.left &&
      old.width === next.width &&
      old.font === next.font &&
      old.indent === next.indent &&
      old.scrolled === next.scrolled
        ? old
        : next,
    );
  });
  useEffect(() => {
    const el = inputRef.current;
    return () => {
      if (el) el.style.textIndent = "";
    };
  }, [inputRef]);

  if (!matched || !layout || (!before && !after && !spread)) return null;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-y-0 flex items-center overflow-hidden whitespace-pre text-muted-fg/60"
      style={{ left: layout.left, width: layout.width, font: layout.font }}
    >
      {layout.scrolled ? null : (
        <>
          <span ref={measure}>{before}</span>
          <span className="invisible">{query}</span>
          {after}
          {spread && <span className="ml-2 truncate"> {spread}</span>}
        </>
      )}
    </span>
  );
}

const LIST_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "Enter",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

/** A click elsewhere in the menu takes focus from its box, so keys go back to the box. */
function keysToBox(e: React.KeyboardEvent<HTMLElement>, box: HTMLInputElement | null) {
  const target = e.target as Element;
  // Menus opened from this one bubble here through React, and a button has its own keys.
  if (!box || target === box || !e.currentTarget.contains(target) || target.closest("button"))
    return;
  if (LIST_KEYS.has(e.key)) {
    e.preventDefault();
    box.focus();
    box.dispatchEvent(new KeyboardEvent("keydown", e.nativeEvent));
  } else if (e.key === "Backspace" || (e.key.length === 1 && !e.ctrlKey && !e.metaKey)) {
    // What was typed goes into whatever has focus after this.
    box.focus();
  }
}

interface ListHandle {
  jump: (section: number, instant?: boolean) => void;
  step: (dir: 1 | -1, active: number) => void;
  /** Highlights a category's first block. */
  enter: (section: number) => void;
  /** Highlights the first or last block of all. */
  edge: (end: "first" | "last") => void;
  sectionOf: (index: number) => number;
  reveal: (index: number) => void;
}

const LINE_HEIGHT: Record<Line["kind"], number> = { section: 28, subgroup: 22, item: 36 };
// Heights outlive the popup, so the next one's scrollbar and jumps start out right.
const measured = new Map<string, number>();

function remember(key: string, size: number) {
  measured.set(key, size);
  if (measured.size > 2000) measured.delete(measured.keys().next().value!);
}

// Only the rows on screen (and a few either side) are mounted; spacers stand in for the rest,
// so rows stay in normal flow inside their groups and the section headings can stick.
function BlockList({
  handle,
  rows,
  layout,
  wide,
  reduceMotion,
  onInView,
  onEnter,
  onDragOut,
}: {
  handle: RefObject<ListHandle | null>;
  rows: ReturnType<typeof createComboboxController<number>>;
  layout: MenuLayout;
  wide: boolean;
  reduceMotion: boolean;
  onInView: (name: string | undefined) => void;
  /** A key went to this row, which the combobox's own highlight doesn't say. */
  onEnter: (index: number) => void;
  onDragOut?: (completion: Completion, from: globalThis.PointerEvent) => void;
}) {
  // The virtualizer changes itself, so the compiler must not memoize around it.
  "use no memo";
  const theme = useStudio((s) => s.blockTheme);
  const context = use(MenuContext);
  const { lines } = layout;
  const scroller = useRef<HTMLDivElement>(null);
  const [pin, setPin] = useState<{ lines: Line[]; at: number }>();
  const [aim, setAim] = useState<{ lines: Line[]; at: number }>();
  const pinned = pin?.lines === lines ? pin.at : -1;
  const sizeKey = (line: Line) =>
    line.kind === "item" ? `${theme}:${wide}:${line.item.key}` : line.kind;
  const sizeOf = (line: Line) => measured.get(sizeKey(line)) || LINE_HEIGHT[line.kind];
  const startOf = (at: number) => {
    let top = 0;
    for (let i = 0; i < at; i++) top += sizeOf(lines[i]!);
    return top;
  };
  const { virtual, items, size } = useVirtual({
    rows: lines,
    estimate: sizeOf,
    key: (line) => line.key,
    overscan: 6,
    // Every heading stays, so the sticky one and each group's label are there.
    keep: () => (pinned < 0 ? layout.headers : [...layout.headers, pinned]),
  });
  useLayoutEffect(() => virtual.connect(scroller.current!), [virtual]);
  const scrollTo = (top: number) => {
    scroller.current!.scrollTop = top;
    virtual.refresh();
  };

  const shown = useRef(lines);
  useLayoutEffect(() => {
    if (shown.current === lines) return;
    shown.current = lines;
    scrollTo(0);
  });

  const [place, setPlace] = useState({ lines, section: 0, atEnd: false });
  const topSection = place.lines === lines ? place.section : 0;
  const { atEnd } = place;
  const onScroll = () => {
    const el = scroller.current!;
    const at = virtual.items().find((v) => v.start + v.size > el.scrollTop + 8);
    const section = at ? lines[at.index]!.section : 0;
    const end = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
    setPlace((old) =>
      old.lines === lines && old.section === section && old.atEnd === end
        ? old
        : { lines, section, atEnd: end },
    );
  };
  // A category near the end can't scroll to the top, so one jumped to stays current there.
  const inView =
    layout.names[aim?.lines === lines && atEnd && aim.at > topSection ? aim.at : topSection];
  useEffect(() => onInView(inView), [inView, onInView]);

  const jump = (section: number, now = false) => {
    const instant = now || reduceMotion;
    setAim({ lines, at: section });
    const top = () => {
      const el = scroller.current!;
      return Math.min(startOf(layout.headers[section]!), el.scrollHeight - el.clientHeight);
    };
    if (instant) scrollTo(top());
    else glide(scroller.current!, top);
  };
  const enter = (to: number) => {
    const line = layout.lineOfItem[layout.firstItem[to] ?? -1];
    if (line === undefined) return;
    jump(to, true);
    highlight(line);
  };
  const highlight = (line: number) => {
    flushSync(() => setPin({ lines, at: line }));
    const row = lines[line];
    if (row?.kind !== "item") return;
    onEnter(row.index);
    rows.highlight(row.index);
  };
  const edge = (end: "first" | "last") => {
    if (end === "first") return enter(0);
    const line = layout.lineOfItem.at(-1);
    if (line === undefined) return;
    virtual.scrollToIndex(line, { align: "end", behavior: "instant" });
    highlight(line);
  };
  const sectionOf = (index: number) => lines[layout.lineOfItem[index]!]?.section ?? -1;
  useImperativeHandle(handle, () => ({
    jump,
    enter,
    edge,
    sectionOf,
    // Shift+Down and Shift+Up go to the next or previous category's first block.
    step(dir, active) {
      const at = active >= 0 ? sectionOf(active) : layout.names.indexOf(inView ?? "");
      const back = dir < 0 && active >= 0 && layout.firstItem[at] !== active;
      enter(Math.max(0, Math.min(back ? at : at + dir, layout.names.length - 1)));
    },
    reveal(index) {
      const line = layout.lineOfItem[index];
      if (line === undefined) return;
      const el = scroller.current!;
      // A row stays clear of the sticky heading.
      const top = startOf(line) - LINE_HEIGHT.section;
      const bottom = startOf(line) + sizeOf(lines[line]!) - el.clientHeight;
      if (top < el.scrollTop) scrollTo(top);
      else if (bottom > el.scrollTop) scrollTo(bottom);
    },
  }));

  const attached = useRef(new Map<HTMLElement, { at?: number; stop?: () => void }>());
  const [measure] = useState(() => (el: HTMLElement | null) => {
    if (!el) return;
    attached.current.set(el, {});
    return () => {
      attached.current.get(el)?.stop?.();
      attached.current.delete(el);
    };
  });
  // All together once every row is in the page: reading each one's height as it goes in lays the page out again each time.
  useLayoutEffect(() => {
    for (const [el, row] of attached.current) {
      const at = Number(el.dataset.index);
      if (row.at === at) continue;
      const line = lines[at];
      if (line && el.offsetHeight) remember(sizeKey(line), el.getBoundingClientRect().height);
      attached.current.set(el, { at, stop: virtual.measure(at, el) });
    }
  });
  const mounted = items;
  let end = 0;
  const placeRow = (v: (typeof items)[number]): ReactNode[] => {
    const space = v.start - end;
    end = v.start + v.size;
    const line = lines[v.index]!;
    return [
      space > 0 && <div key={`gap:${v.key}`} aria-hidden style={{ height: space }} />,
      line.kind === "section" ? (
        <ComboboxLabel
          key={v.key}
          ref={measure}
          data-index={v.index}
          className="sticky top-0 z-10 flex h-7 items-center gap-2 bg-popover py-0 text-xs font-medium text-fg"
        >
          <Separator aria-hidden className="flex-1 data-horizontal:w-auto" />
          {line.name}
          <Separator aria-hidden className="flex-1 data-horizontal:w-auto" />
        </ComboboxLabel>
      ) : line.kind === "subgroup" ? (
        <div
          key={v.key}
          ref={measure}
          data-index={v.index}
          aria-hidden
          className="px-2 pt-1.5 pb-0.5 text-2xs tracking-wide text-muted-fg/70 uppercase"
        >
          {line.name}
        </div>
      ) : (
        <BlockRow
          key={v.key}
          line={line}
          at={v.index}
          measure={measure}
          draggable={!!onDragOut && canDragOut(line.item)}
        />
      ),
    ];
  };
  const groups: ReactNode[] = [];
  for (let i = 0; i < mounted.length;) {
    const section = lines[mounted[i]!.index]!.section;
    const children: ReactNode[] = [];
    while (i < mounted.length && lines[mounted[i]!.index]!.section === section) {
      const first = lines[mounted[i]!.index]!;
      const run = first.kind === "section" ? undefined : first.run;
      if (run === undefined) {
        children.push(...placeRow(mounted[i++]!));
        continue;
      }
      // A subgroup's rows sit in their own group, so a screen reader names it once on the way in.
      const rows: ReactNode[] = [];
      for (let next = first; next.kind !== "section" && next.run === run;) {
        rows.push(...placeRow(mounted[i++]!));
        if (i >= mounted.length) break;
        next = lines[mounted[i]!.index]!;
      }
      const head = lines[run];
      children.push(
        <div
          key={`run:${run}`}
          role="group"
          aria-label={head?.kind === "subgroup" ? head.name : undefined}
        >
          {rows}
        </div>,
      );
    }
    groups.push(<ComboboxGroup key={`s:${section}`}>{children}</ComboboxGroup>);
  }
  const rest = size - end;

  // Waits for the press to move past Blockly's drag radius, so a click still adds the block.
  const pressRow = (down: React.PointerEvent<HTMLDivElement>) => {
    if (!onDragOut || down.button !== 0 || down.pointerType === "touch") return;
    const row = (down.target as Element).closest("[data-index]");
    const line = row ? lines[Number(row.getAttribute("data-index"))] : undefined;
    if (line?.kind !== "item" || !canDragOut(line.item)) return;
    const from = down.nativeEvent;
    const move = (e: globalThis.PointerEvent) => {
      if (!pastDragRadius(from, e, Blockly.config.dragRadius)) return;
      stop();
      if (!builds(line.item, theme, context)) return;
      onDragOut(line.item, e);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", stop, true);
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", stop, true);
  };

  return (
    <ComboboxList
      ref={scroller}
      onScroll={onScroll}
      onPointerDown={pressRow}
      // The virtualizer keeps rows in place itself. The browser doing it too sent the list back and
      // forth between two places when a jump went up, until someone scrolled.
      className="[overflow-anchor:none] max-h-96 min-w-0 flex-1 scroll-fade-b scroll-pt-7 pt-0 transition-opacity duration-(--motion-hover) group-has-[nav[data-over]]/body:opacity-40"
    >
      {groups}
      {rest > 0 && <div aria-hidden style={{ height: rest }} />}
    </ComboboxList>
  );
}

const BlockRow = memo(function BlockRow({
  line,
  at,
  measure,
  draggable,
}: {
  line: Extract<Line, { kind: "item" }>;
  at: number;
  measure: (el: HTMLElement | null) => (() => void) | undefined;
  draggable: boolean;
}) {
  const { item } = line;
  return (
    <ComboboxItem
      ref={measure}
      data-index={at}
      index={line.index}
      label={item.label}
      value={line.index}
      aria-label={spokenLabel(item)}
      aria-description={plainDoc(item.doc) || undefined}
      aria-posinset={line.position}
      aria-setsize={line.of}
      className={cn(
        "min-h-0 items-center gap-2 py-1 font-mono text-[11px] leading-tight",
        draggable && "cursor-grab active:cursor-grabbing",
      )}
    >
      <ItemFace item={item} />
    </ComboboxItem>
  );
});

function ItemFace({ item }: { item: Completion }) {
  const theme = useStudio((s) => s.blockTheme);
  const context = use(MenuContext);
  const svg = useMemo(() => previewOf(item, theme, context), [item, theme, context]);
  return (
    <span className="flex min-h-6 min-w-0 flex-1 items-center gap-2">
      {svg ? (
        <BlockPreview svg={svg} className="min-w-0 shrink overflow-hidden" />
      ) : (
        <>
          <span
            aria-hidden
            className="size-2.5 shrink-0 rounded-full border border-black/20"
            style={{ background: item.color ?? `var(--block-${item.category})` }}
          />
          <span className="flex min-w-0 flex-col">
            <span className="truncate">{item.label}</span>
            {item.requires && (
              <span className="truncate font-sans text-2xs text-muted-fg">
                requires “{item.requires.name}”
              </span>
            )}
          </span>
        </>
      )}
      <span className="ml-auto max-w-32 min-w-12 shrink-0 pl-1 text-right font-sans text-2xs text-balance wrap-anywhere text-muted-fg">
        {item.detail}
      </span>
    </span>
  );
}

// Like the macOS Dock: rows near the pointer grow, and the column slides so the row under the
// pointer stays under it, which brings either end into view instead of scrolling. Only the strip
// of rows tracks the pointer, not the empty rail below it.
function useDock(enabled: boolean, split: number) {
  const rail = useRef<HTMLElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const last = useRef<{ clientX: number; clientY: number } | null>(null);
  const frame = useRef(0);
  const on =
    enabled &&
    typeof matchMedia !== "undefined" &&
    matchMedia("(hover: hover) and (pointer: fine)").matches;
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  // Says which ends have more categories, for the fades over them.
  const mark = (shift?: number, total?: number) => {
    const nav = rail.current;
    const col = column.current;
    if (!nav || !col) return;
    const above = shift === undefined ? nav.scrollTop : -shift;
    const below = (total ?? col.offsetHeight) - above - nav.clientHeight;
    nav.parentElement?.toggleAttribute("data-above", above > 1);
    nav.parentElement?.toggleAttribute("data-below", below > 1);
  };
  const height = useRef<ResizeObserver>(undefined);
  const attach = (nav: HTMLElement | null) => {
    height.current?.disconnect();
    rail.current = nav;
    if (!nav) return;
    height.current = new ResizeObserver(() => pointer.current === null && mark());
    height.current.observe(nav);
    if (column.current) height.current.observe(column.current);
  };
  const apply = () => {
    frame.current = 0;
    const nav = rail.current;
    const col = column.current;
    if (!nav || !col) return;
    const rows = [...col.children] as HTMLElement[];
    const y = pointer.current;
    const at = y === null ? -1 : y - nav.getBoundingClientRect().top;
    const height = nav.clientHeight;
    const dock = dockGrowth(rows.length, at, height, split);
    nav.toggleAttribute("data-over", !!dock);
    if (!dock || !on) {
      for (const row of rows) row.style.removeProperty("--m");
      col.style.transform = "";
      mark();
      return;
    }
    // The column slides instead; the keys may have scrolled it.
    nav.scrollTop = 0;
    const { row: H, grow, gap, pad, split: room } = DOCK;
    const { growth, p, base } = dock;
    let total = 2 * pad - gap;
    let under: number | undefined;
    rows.forEach((row, i) => {
      const start = dockStart(i, split);
      if (split > 0 && i === split) total += room;
      const m = growth[i]!;
      row.style.setProperty("--m", m.toFixed(3));
      const h = H + m * grow;
      if (under === undefined && p < start + H + gap)
        under = total + gap + (Math.min(Math.max(p - start, 0), H) / H) * h;
      total += h + gap;
    });
    total += pad;
    const target = under ?? total - (base - p);
    const shift = Math.min(0, Math.max(Math.min(0, height - total), at - target));
    col.style.transform = `translateY(${shift}px)`;
    mark(shift, total);
  };
  const schedule = () => {
    frame.current ||= requestAnimationFrame(apply);
  };
  const overRow = () => {
    const y = pointer.current;
    if (y === null || !column.current) return -1;
    return [...column.current.children].findIndex((row) => {
      const { top, bottom } = row.getBoundingClientRect();
      return y >= top && y < bottom + DOCK.gap;
    });
  };
  return {
    rail: attach,
    column,
    mark: () => pointer.current === null && mark(),
    on,
    /** The row the pointer is on, or -1. */
    overRow,
    reveal: (at: number) => {
      const nav = rail.current;
      if (nav) nav.scrollTop = railScroll(at, nav.scrollTop, nav.clientHeight, split);
    },
    /** Shrinks the rows back until the pointer moves again, and says which one it was on. */
    settle: () => {
      const row = overRow();
      pointer.current = null;
      schedule();
      return row;
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (!pointerMoved(last.current, e)) return;
      last.current = { clientX: e.clientX, clientY: e.clientY };
      pointer.current = e.clientY;
      schedule();
    },
    onPointerLeave: () => {
      pointer.current = null;
      schedule();
    },
  };
}

const glides = new WeakMap<HTMLElement, number>();
const GLIDE_MS = 180;

// Native smooth scrolling takes its time over long lists; this one is quick at any distance.
// The target is asked for again on every step, because rows measured on the way move it.
function glide(el: HTMLElement, target: () => number) {
  const from = el.scrollTop;
  const start = performance.now();
  glides.set(el, start);
  const step = (now: number) => {
    if (glides.get(el) !== start) return;
    const t = Math.max(0, Math.min(1, (now - start) / GLIDE_MS));
    el.scrollTop = from + (target() - from) * (1 - (1 - t) ** 3);
    if (t < 1) requestAnimationFrame(step);
    else glides.delete(el);
  };
  requestAnimationFrame(step);
}

// Holes read as "blank for key", so a slot's name isn't heard as words on the block.
const spokenLabel = (item: Completion) => {
  let i = 0;
  const label = item.label.replace(/(^|[\s[(,])\(\)/g, (_, before: string) => {
    const slot = item.slots?.[i++];
    return `${before}${slot ? `blank for ${slot}` : "blank"}`;
  });
  return [label, item.detail, item.requires && `requires ${item.requires.name}`]
    .filter(Boolean)
    .join(", ");
};

const plainDoc = (doc: string) =>
  doc.replace(/[`*_]|\[([^\]]*)\]\([^)]*\)/g, (_, text) => text ?? "");
