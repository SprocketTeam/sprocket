type Press = Pick<React.KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey"> & {
  currentTarget: Element;
  preventDefault: () => void;
};

/** Up, Down, Home, and End go between the inspector's section headings. Each section is an accordion of one. */
export function moveBetweenSections(e: Press) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const all = [
    ...(e.currentTarget
      .closest("[data-inspector]")
      ?.querySelectorAll<HTMLElement>("[data-section]") ?? []),
  ];
  const at = all.indexOf(e.currentTarget as HTMLElement);
  const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: all.length - 1 }[e.key];
  if (at < 0 || to === undefined) return;
  e.preventDefault();
  all[(to + all.length) % all.length]?.focus();
}
