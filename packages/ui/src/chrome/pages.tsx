"use client";

import * as React from "react";
import { animateOut, sourceOf } from "@ui-sdk/core";
import { cn } from "@sprocket/ui/lib/utils";

const POPUP = '[role="dialog"],[role="alertdialog"],[role="menu"],[data-slot$="-content"]';

/** Where someone was on a page, for when they come back to it. */
interface Place {
  page: string | number;
  item: number;
  scroll: number;
}

interface Leaving {
  page: string | number;
  rect: DOMRect;
  copy: HTMLElement;
  scrolled: [number, number, number][];
  focused: boolean;
  item: number;
}

interface PagesProps extends Omit<React.ComponentProps<"div">, "onBack"> {
  /** The page that shows. One that was open before slides back the way it came. */
  page: string | number;
  /** Says which way it goes, when the order of the pages doesn't. */
  back?: boolean;
  /** Pages fade in place instead of sliding. */
  fade?: boolean;
  /** Selector for what takes focus on a new page. Going back focuses the one that was used to leave. */
  focus?: string;
  /** Runs instead of moving focus, for a search field that keeps it. */
  onShown?: (back: boolean) => void;
  /** Escape goes back with this instead of closing the menu or dialog. Leave it out on the first page. */
  onBack?: () => void;
}

/** One page at a time, in a dialog, menu, or panel: the new page slides in, the old one slides out, and the box follows its size. */
function Pages({
  page,
  back,
  fade = false,
  focus,
  onShown,
  onBack,
  className,
  children,
  ...props
}: PagesProps) {
  const box = React.useRef<HTMLDivElement>(null);
  const old = React.useRef<HTMLDivElement>(null);
  const now = React.useRef<HTMLDivElement>(null);
  const leaving = React.useRef<Leaving | null>(null);
  const trail = React.useRef<Place[]>([]);
  const hold = React.useCallback(
    (el: HTMLDivElement | null) => {
      now.current = el;
      if (!el) return;
      return () => {
        // The last moment the old page is still laid out. A copy leaves, so its items don't
        // stay in the menu or form.
        leaving.current = el.isConnected ? leave(el, page, focus) : null;
      };
    },
    [page, focus],
  );
  const shown = React.useEffectEvent((goesBack: boolean) => onShown?.(goesBack));
  const keepsFocus = !!onShown;

  React.useLayoutEffect(() => {
    const from = leaving.current;
    leaving.current = null;
    const root = box.current;
    const next = now.current;
    if (!from || !root || !next || from.page === page) return;

    const places = trail.current;
    const at = places.findIndex((place) => place.page === page);
    const goesBack = back ?? at >= 0;
    const place = at >= 0 ? places[at] : undefined;
    const scroller = scrollerOf(root);
    if (at >= 0) places.length = at;
    else if (!goesBack)
      places.push({ page: from.page, item: from.item, scroll: scroller?.scrollTop ?? 0 });
    if (scroller) scroller.scrollTop = goesBack ? (place?.scroll ?? 0) : 0;

    if (focus && from.focused) focusIn(next, focus, goesBack ? place?.item : undefined);
    // The new items register in the next frame.
    const frame = keepsFocus ? requestAnimationFrame(() => shown(goesBack)) : 0;
    const stop = slide(root, old.current!, next, from, goesBack, fade);
    return () => {
      cancelAnimationFrame(frame);
      stop();
    };
    // Only a new page moves; the rest is read as it turns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const goBack = React.useEffectEvent((event: KeyboardEvent) => {
    const popup = box.current?.closest(POPUP) ?? box.current;
    const target = event.target;
    if (!onBack || event.defaultPrevented || event.isComposing) return;
    if (!(target instanceof Element) || !popup?.contains(target)) return;
    const arrow = event.key === "ArrowLeft" && popup.matches('[role="menu"]');
    if (event.key !== "Escape" && !arrow) return;
    event.preventDefault();
    event.stopPropagation();
    onBack();
  });
  const canGoBack = !!onBack;
  React.useEffect(() => {
    const doc = box.current?.ownerDocument;
    if (!canGoBack || !doc) return;
    const listen = (event: KeyboardEvent) => goBack(event);
    doc.addEventListener("keydown", listen, true);
    return () => doc.removeEventListener("keydown", listen, true);
  }, [canGoBack]);

  return (
    <div {...props} ref={box} data-slot="pages">
      <div ref={old} data-slot="pages-old" aria-hidden="true" />
      <div key={page} ref={hold} data-slot="pages-page" className={cn(className)}>
        {children}
      </div>
    </div>
  );
}

function slide(
  box: HTMLElement,
  old: HTMLElement,
  next: HTMLElement,
  from: Leaving,
  back: boolean,
  fade: boolean,
) {
  const to = { width: next.offsetWidth, height: next.offsetHeight };
  const start = box.getBoundingClientRect();
  const size = (width: number, height: number) => {
    box.style.setProperty("--pages-width", `${width}px`);
    box.style.setProperty("--pages-height", `${height}px`);
  };
  from.copy.style.cssText = `top:${from.rect.top - start.top}px;left:${from.rect.left - start.left}px;width:${from.rect.width}px`;
  old.replaceChildren(from.copy);
  const copies = [from.copy, ...from.copy.querySelectorAll<HTMLElement>("*")];
  for (const [i, top, left] of from.scrolled) copies[i]?.scrollTo(left, top);

  box.style.setProperty("--page-width", `${to.width}px`);
  size(from.rect.width, from.rect.height);
  box.dataset.motion = fade ? "fade" : back ? "back" : "forward";
  void box.offsetHeight;
  box.toggleAttribute("data-moving", true);
  size(to.width, to.height);
  // Items can arrive a frame late.
  const grow = new ResizeObserver(() => size(next.offsetWidth, next.offsetHeight));
  grow.observe(next);

  const finish = () => {
    grow.disconnect();
    old.replaceChildren();
    box.removeAttribute("data-moving");
    delete box.dataset.motion;
    for (const name of ["--pages-width", "--pages-height", "--page-width"])
      box.style.removeProperty(name);
  };
  const stop = animateOut(from.copy, finish);
  return () => {
    stop();
    finish();
  };
}

function leave(el: HTMLElement, page: string | number, focus: string | undefined): Leaving {
  const copy = el.cloneNode(true) as HTMLElement;
  const from = [el, ...el.querySelectorAll<HTMLElement>("*")];
  const to = [copy, ...copy.querySelectorAll<HTMLElement>("*")];
  const scrolled: Leaving["scrolled"] = [];
  from.forEach((source, i) => {
    const made = to[i]!;
    made.removeAttribute("id");
    // Two radios with one name in a form would turn each other off.
    made.removeAttribute("name");
    if (source.scrollTop || source.scrollLeft)
      scrolled.push([i, source.scrollTop, source.scrollLeft]);
    if (source instanceof HTMLInputElement && source.type !== "file")
      (made as HTMLInputElement).value = source.value;
  });
  const active = el.ownerDocument.activeElement;
  const items = focus ? [...el.querySelectorAll(focus)] : [];
  return {
    page,
    rect: el.getBoundingClientRect(),
    copy,
    scrolled,
    focused: !!active && (active === el.ownerDocument.body || !!popupOf(el).contains(active)),
    item: items.findIndex((item) => item.contains(active)),
  };
}

const popupOf = (el: HTMLElement) => el.closest<HTMLElement>(POPUP) ?? el;

function focusIn(page: HTMLElement, focus: string, item: number | undefined) {
  const items = page.querySelectorAll<HTMLElement>(focus);
  const menu = page.closest<HTMLElement>('[role="menu"]');
  // After a press, the menu keeps the focus without a highlighted row.
  const target = menu && sourceOf() !== "keyboard" ? menu : (items[item ?? 0] ?? items[0]);
  target?.focus({ preventScroll: true });
}

function scrollerOf(el: HTMLElement) {
  const popup = el.closest(POPUP);
  for (let at = el.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if ((overflowY === "auto" || overflowY === "scroll") && at.scrollHeight > at.clientHeight)
      return at;
    if (at === popup) break;
  }
  return null;
}

export { Pages };
