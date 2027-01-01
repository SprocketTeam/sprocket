/** A drag of several items shows the dragged one stacked on cards behind it, with how many. */
export function stackDragImage(e: React.DragEvent<HTMLElement>, count: number) {
  if (count < 2) return;
  const source = e.currentTarget;
  const box = source.getBoundingClientRect();
  const width = Math.min(box.width, 240);

  const ghost = document.createElement("div");
  ghost.style.cssText = `position:fixed;top:-1000px;left:0;width:${width + 10}px;padding:6px 0 8px;pointer-events:none`;
  for (const offset of [8, 4]) {
    const card = document.createElement("div");
    card.className = "absolute rounded-md border bg-card";
    card.style.cssText = `left:${offset}px;top:${6 + offset}px;width:${width}px;height:${box.height}px`;
    ghost.append(card);
  }
  const top = source.cloneNode(true) as HTMLElement;
  top.removeAttribute("data-id");
  top.classList.add("relative", "rounded-md", "border", "bg-card", "text-card-fg");
  top.style.width = `${width}px`;
  top.style.height = `${box.height}px`;
  ghost.append(top);
  const badge = document.createElement("span");
  badge.className =
    "absolute flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-2xs font-medium text-primary-fg tabular-nums";
  badge.style.cssText = `left:${width - 8}px;top:0`;
  badge.textContent = String(count);
  ghost.append(badge);

  document.body.append(ghost);
  const x = Math.max(0, Math.min(width, e.clientX - box.left));
  const y = Math.max(0, Math.min(box.height, e.clientY - box.top));
  e.dataTransfer.setDragImage(ghost, x, y + 6);
  setTimeout(() => ghost.remove());
}
