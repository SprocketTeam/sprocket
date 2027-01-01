/** How long a panel may take to open and focus a field in itself. */
const OPENING = 500;

/**
 * Keeps the arrow keys on a list of tabs. A field with `autoFocus` in the panel that they open
 * would take them, and the next arrow would move its cursor. A click or Tab may still go there.
 */
export function keepTabFocus(key: string, tab: HTMLElement) {
  if (!/^(Arrow(Left|Right|Up|Down)|Home|End)$/.test(key)) return;
  const list = tab.closest<HTMLElement>("[role=tablist]");
  if (!list) return;
  const page = list.ownerDocument;
  const listening = new AbortController();
  const options = { capture: true, signal: listening.signal };
  const stop = () => listening.abort();
  page.addEventListener(
    "focusin",
    (e) => {
      if (list.contains(e.target as Node)) return;
      stop();
      list.querySelector<HTMLElement>("[role=tab][aria-selected=true]")?.focus();
    },
    options,
  );
  page.addEventListener("keydown", stop, options);
  page.addEventListener("pointerdown", stop, options);
  setTimeout(stop, OPENING);
}
