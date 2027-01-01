import { useEffect, useState } from "react";
import { createTooltipController, Tooltip, TooltipContent } from "./tooltip.tsx";

const DELAY = 300;

/** Shows the hint of whichever element with `hintFor` the pointer or the keyboard is on. Once in each app. */
export function SharedHint() {
  const [controller] = useState(() => createTooltipController<string>());
  useEffect(() => {
    let on: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let watch: ReturnType<typeof setInterval> | undefined;
    const hide = () => {
      clearTimeout(timer);
      clearInterval(watch);
      if (on) void controller.close();
      on = null;
    };
    const show = (target: EventTarget | null) => {
      const el = target instanceof Element ? target.closest<HTMLElement>("[data-hint]") : null;
      if (el === on) return;
      hide();
      if (!el || (el.hasAttribute("data-hint-cut") && el.scrollWidth <= el.clientWidth)) return;
      on = el;
      timer = setTimeout(() => {
        const payload = el.dataset.hint;
        if (!payload || !el.isConnected) return;
        void controller.open({ payload, anchor: el });
        // A menu can close around it without the pointer moving.
        watch = setInterval(() => (el.checkVisibility() && el.dataset.hint) || hide(), 150);
      }, DELAY);
    };
    const over = (event: PointerEvent) => event.pointerType !== "touch" && show(event.target);
    const focus = ({ target }: FocusEvent) => {
      if (target instanceof Element && target.matches(":focus-visible")) show(target);
    };
    // A menu moves focus to the row under the pointer, and that isn't a reason to hide its hint.
    const unfocus = ({ target }: FocusEvent) => {
      if (on && target === on && !on.matches(":hover")) hide();
    };
    const away = ({ target }: Event) => void (target === window && hide());
    const stop = new AbortController();
    const options = { capture: true, signal: stop.signal };
    window.addEventListener("pointerover", over, options);
    window.addEventListener("focusin", focus, options);
    window.addEventListener("focusout", unfocus, options);
    window.addEventListener("blur", away, options);
    for (const type of ["pointerdown", "scroll"]) window.addEventListener(type, hide, options);
    document.documentElement.addEventListener("pointerleave", hide, { signal: stop.signal });
    return () => {
      stop.abort();
      hide();
    };
  }, [controller]);
  return (
    <Tooltip controller={controller}>
      <TooltipContent<string> className="pointer-events-none">
        {({ payload }) => payload}
      </TooltipContent>
    </Tooltip>
  );
}
