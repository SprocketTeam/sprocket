import { cn } from "@sprocket/ui/lib/utils";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Chevron } from "./Chevron.tsx";
import { BOX, FOOTER, matches, PickContext, POPUP, type PickList } from "./pick.ts";
import { PickRow } from "./PickRow.tsx";

interface Props {
  /** The node's box: its style, name, and pointer events. */
  box: React.HTMLAttributes<HTMLElement>;
  /** Goes on what takes the focus: the button, or the text box of a Combobox. */
  focus: {
    ref?: (el: HTMLElement | null) => void;
    onFocus?: () => void;
    onBlur?: () => void;
    "data-focusable"?: string;
  };
  /** A Combobox: typing finds an option. */
  searches: boolean;
  options: string[];
  value: string;
  placeholder: string;
  disabled: boolean;
  required: boolean;
  invalid: boolean;
  anyText: boolean;
  /** The texts of the Option nodes inside it that typing filters. */
  inside: string[];
  /** The nodes that show with the options, below them, and instead of them. */
  rows: React.ReactNode;
  footer: React.ReactNode;
  empty: React.ReactNode;
  onPick: (value: string) => void;
  onSearch: (text: string) => void;
  /** Enter while the list is closed. */
  onEnter: () => void;
  onLeave: () => void;
  className?: string;
}

interface Place {
  host: Element;
  style: React.CSSProperties;
}

const GAP = 4;
const MARGIN = 8;
const LIST_MAX = 320;

const seeThrough = (color: string) => color === "transparent" || /, 0\)$|\/ 0\)$/.test(color);

/** The list looks like its box, so styling the box styles both. */
function lookOf(css: CSSStyleDeclaration): React.CSSProperties {
  return {
    fontFamily: css.fontFamily,
    fontSize: css.fontSize,
    ...(!seeThrough(css.backgroundColor) && {
      backgroundColor: css.backgroundColor,
      color: css.color,
    }),
    ...(css.borderTopWidth !== "0px" && { borderColor: css.borderTopColor }),
  };
}

/** A running Dropdown or Combobox. Its list can hold any nodes; the ones to pick are its rows. */
export function GamePicker({
  box,
  focus,
  searches,
  options,
  value,
  placeholder,
  disabled,
  required,
  invalid,
  anyText,
  inside,
  rows,
  footer,
  empty,
  onPick,
  onSearch,
  onEnter,
  onLeave,
  className,
}: Props) {
  const id = useId();
  const root = useRef<HTMLElement | null>(null);
  const control = useRef<HTMLElement | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const active = useRef<HTMLElement | null>(null);
  const shownFor = useRef("");
  const letters = useRef({ text: "", timer: 0 });
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState<string | null>(null);
  const [place, setPlace] = useState<Place | null>(null);

  const isOpen = open && !disabled;
  const query = typing ?? "";
  const shown = options.filter((o) => matches(o, query));
  const nothing = !shown.length && !inside.some((text) => matches(text, query));

  const giveFocusRef = focus.ref;
  const setControl = useCallback(
    (el: HTMLElement | null) => {
      control.current = el;
      if (!searches) root.current = el;
      giveFocusRef?.(el);
    },
    [giveFocusRef, searches],
  );

  const rowsNow = () => [
    ...(list.current?.querySelectorAll<HTMLElement>(
      "[data-row]:not([aria-disabled=true]), button:not(:disabled)",
    ) ?? []),
  ];
  const point = (row: HTMLElement | undefined, scroll = false) => {
    active.current?.removeAttribute("data-active");
    active.current = row ?? null;
    if (!row) return control.current?.removeAttribute("aria-activedescendant");
    row.id ||= `${id}-row-${rowsNow().indexOf(row)}`;
    row.setAttribute("data-active", "");
    control.current?.setAttribute("aria-activedescendant", row.id);
    if (scroll) row.scrollIntoView({ block: "nearest" });
  };
  const show = () => {
    // What was typed last time is over once the list opens again.
    if (searches && !open) onSearch("");
    setOpen(true);
  };
  const close = () => {
    point(undefined);
    setOpen(false);
    setTyping(null);
  };
  const take = (next: string) => {
    if (next !== value) onPick(next);
  };
  /** Leaves what was typed as the value if it can be one. */
  const settle = () => {
    if (typing !== null) {
      const same = [...options, ...inside].find((o) => o.toLowerCase() === typing.toLowerCase());
      if (same !== undefined) take(same);
      else if (anyText || (typing === "" && !required)) take(typing);
    }
    close();
  };
  const picks: PickList = {
    value,
    query,
    point: (row) => row !== active.current && point(row),
    choose: (next) => {
      if (next !== null) take(next);
      close();
    },
  };
  const move = (by: number) => {
    const all = rowsNow();
    if (!all.length) return;
    const at = active.current ? all.indexOf(active.current) : by > 0 ? -1 : 0;
    // Going round is quick in a short search; a plain list stops at its ends.
    const next = searches
      ? (at + by + all.length) % all.length
      : Math.max(0, Math.min(all.length - 1, at + by));
    point(all[next], true);
  };
  const jump = (letter: string) => {
    const typed = letters.current;
    window.clearTimeout(typed.timer);
    typed.text += letter.toLowerCase();
    typed.timer = window.setTimeout(() => (typed.text = ""), 700);
    const all = rowsNow();
    const from =
      (active.current ? all.indexOf(active.current) : 0) + (typed.text.length === 1 ? 1 : 0);
    const found = all
      .map((_, n) => all[(from + n) % all.length]!)
      .find((row) => row.textContent?.trim().toLowerCase().startsWith(typed.text));
    if (found) point(found, true);
  };

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  useLayoutEffect(() => {
    keys.current = (e) => {
      if (disabled || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
      const handled = () => {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      };
      const k = e.key;
      if (!isOpen) {
        const opens = k === "ArrowDown" || k === "ArrowUp";
        if (opens || (!searches && (k === "Enter" || k === " "))) {
          handled();
          if (!e.repeat || opens) show();
        } else if (searches && k === "Enter") {
          handled();
          onEnter();
        }
        return;
      }
      // Leaving the box settles it.
      if (k === "Tab") return typing === null ? close() : undefined;
      if (k === "Escape") {
        handled();
        close();
      } else if (k === "ArrowDown" || k === "ArrowUp") {
        handled();
        move(k === "ArrowDown" ? 1 : -1);
      } else if (k === "Enter" || (k === " " && !searches)) {
        handled();
        if (active.current) active.current.click();
        else settle();
      } else if (searches) return;
      else if (k === "Home" || k === "End") {
        handled();
        point(rowsNow().at(k === "Home" ? 0 : -1), true);
      } else if (k.length === 1) {
        handled();
        jump(k);
      } else if (k.startsWith("Arrow") || k === "PageUp" || k === "PageDown") handled();
    };
  });

  // Capture on the element itself so it runs before the game's own handlers on the same node.
  useEffect(() => {
    const el = control.current;
    if (!el) return;
    const typed = letters.current;
    const down = (e: KeyboardEvent) => keys.current(e);
    const up = (e: KeyboardEvent) => {
      if (!searches && e.key === " ") e.preventDefault();
    };
    el.addEventListener("keydown", down, true);
    el.addEventListener("keyup", up, true);
    return () => {
      el.removeEventListener("keydown", down, true);
      el.removeEventListener("keyup", up, true);
      window.clearTimeout(typed.timer);
    };
  }, [searches]);

  useLayoutEffect(() => {
    const el = root.current;
    const view = el?.ownerDocument.defaultView;
    if (!isOpen || !el || !view) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const below = view.innerHeight - r.bottom - GAP - MARGIN;
      const above = r.top - GAP - MARGIN;
      const flip = below < 180 && above > below;
      // Only what's inside a fullscreen element shows.
      const full = el.ownerDocument.fullscreenElement;
      setPlace({
        host: full?.contains(el) ? full : el.ownerDocument.body,
        style: {
          position: "fixed",
          left: Math.max(MARGIN, Math.min(r.left, view.innerWidth - r.width - MARGIN)),
          minWidth: r.width,
          maxWidth: Math.max(r.width, Math.min(360, view.innerWidth - 2 * MARGIN)),
          ...(flip ? { bottom: view.innerHeight - r.top + GAP } : { top: r.bottom + GAP }),
          maxHeight: Math.max(80, Math.min(LIST_MAX, flip ? above : below)),
          ...lookOf(view.getComputedStyle(el)),
        },
      });
    };
    measure();
    view.addEventListener("scroll", measure, true);
    view.addEventListener("resize", measure);
    return () => {
      view.removeEventListener("scroll", measure, true);
      view.removeEventListener("resize", measure);
    };
  }, [isOpen]);

  // The list's rows come and go as it's typed in, so the highlight is checked after every draw.
  useLayoutEffect(() => {
    if (!isOpen || !place) return;
    const all = rowsNow();
    if (active.current && all.includes(active.current) && shownFor.current === query) return;
    shownFor.current = query;
    if (query && anyText) return point(undefined);
    const picked = query ? undefined : all.find((r) => r.getAttribute("aria-selected") === "true");
    point(picked ?? all[0], true);
  });

  const popup = isOpen && place && (
    <PickContext value={picks}>
      {createPortal(
        // Pressing in the list leaves the focus on the box, except in a text box inside it.
        <div
          ref={list}
          id={`${id}-list`}
          role="listbox"
          onPointerDown={(e) => {
            e.stopPropagation();
            if (!(e.target as Element).closest("input, textarea")) e.preventDefault();
          }}
          onMouseDown={(e) => {
            if (!(e.target as Element).closest("input, textarea")) e.preventDefault();
          }}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => {
            const to = e.relatedTarget;
            if (to !== control.current && !e.currentTarget.contains(to)) settle();
          }}
          style={place.style}
          className={cn("z-[1000]", POPUP)}
        >
          <div className="min-h-0 flex-1 overflow-y-auto p-1 empty:hidden">
            {shown.map((o) => (
              <PickRow key={o} text={o} value={o} />
            ))}
            {rows}
            {nothing && (empty ?? <p className="px-3 py-1.5 opacity-60">No matches</p>)}
          </div>
          {footer && <div className={FOOTER}>{footer}</div>}
        </div>,
        place.host,
      )}
    </PickContext>
  );

  const aria = {
    role: "combobox",
    "aria-haspopup": "listbox" as const,
    "aria-expanded": isOpen,
    "aria-controls": isOpen ? `${id}-list` : undefined,
    "aria-required": required || undefined,
    "aria-invalid": invalid || undefined,
    disabled,
    "data-focusable": focus["data-focusable"],
    onFocus: focus.onFocus,
    onBlur: (e: React.FocusEvent) => {
      if (list.current?.contains(e.relatedTarget)) return;
      focus.onBlur?.();
      if (isOpen || typing !== null) settle();
      onLeave();
    },
  };
  const look = cn(BOX, "aria-invalid:border-red-500", disabled && "opacity-50", className);

  if (!searches)
    return (
      <>
        <button
          {...box}
          {...aria}
          ref={setControl}
          type="button"
          onClick={(e) => {
            box.onClick?.(e);
            if (isOpen) close();
            else show();
          }}
          className={cn(look, "flex items-center gap-2 py-2 pr-2.5 pl-3 text-left")}
        >
          <span className={cn("min-w-0 flex-1 truncate", !value && "opacity-50")}>
            {value || placeholder || " "}
          </span>
          <Chevron />
        </button>
        {popup}
      </>
    );
  return (
    <>
      <div
        {...box}
        ref={(el) => {
          root.current = el;
        }}
        className={cn(
          look,
          "flex items-center gap-1 py-2 pr-2.5 pl-3 has-aria-invalid:border-red-500",
        )}
      >
        <input
          {...aria}
          ref={setControl}
          type="text"
          autoComplete="off"
          spellCheck={false}
          aria-autocomplete="list"
          value={typing ?? value}
          placeholder={placeholder}
          // Typing starts over, so the keyboard doesn't have to clear the box first.
          onFocus={(e) => {
            focus.onFocus?.();
            if (typing === null) e.currentTarget.select();
          }}
          onClick={(e) => {
            if (isOpen) return;
            show();
            e.currentTarget.select();
          }}
          onChange={(e) => {
            const text = e.target.value;
            if (!isOpen) setOpen(true);
            setTyping(text);
            onSearch(text);
          }}
          className="w-full min-w-0 flex-1 cursor-text bg-transparent outline-hidden placeholder:text-current/50"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Show options"
          disabled={disabled}
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            control.current?.focus({ preventScroll: true });
            if (isOpen) close();
            else show();
          }}
          className="flex-none cursor-interactive"
        >
          <Chevron />
        </button>
      </div>
      {popup}
    </>
  );
}
