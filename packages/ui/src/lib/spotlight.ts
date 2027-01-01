/** A little less than `sp-spotlight` in motion.css, which has faded by then. */
const SHOWN_MS = 1800;
const timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();

/** Marks what a jump landed on, then lets it fade. */
export function spotlight(el: Element | null | undefined) {
  if (!el) return;
  clearTimeout(timers.get(el));
  el.removeAttribute("data-spotlight");
  // Read, so the same place asked for twice fades from the start again.
  el.getBoundingClientRect();
  el.setAttribute("data-spotlight", "");
  timers.set(
    el,
    setTimeout(() => el.removeAttribute("data-spotlight"), SHOWN_MS),
  );
}
