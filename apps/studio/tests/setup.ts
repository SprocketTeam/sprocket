// Node's own localStorage needs a file and warns without one, so tests get one in memory.
const data = new Map<string, string>();
const storage: Storage = {
  get length() {
    return data.size;
  },
  key: (i) => [...data.keys()][i] ?? null,
  getItem: (k) => data.get(k) ?? null,
  setItem: (k, v) => void data.set(k, String(v)),
  removeItem: (k) => void data.delete(k),
  clear: () => data.clear(),
};
Object.defineProperty(globalThis, "localStorage", {
  value: storage,
  configurable: true,
  writable: true,
});

// jsdom has no top layer, so popups would count as hidden (ui-sdk's docs, "Testing in a Framework").
if (typeof HTMLElement !== "undefined") {
  const missing = (prototype: object, methods: Record<string, () => unknown>) => {
    for (const [name, value] of Object.entries(methods))
      if (!(name in prototype))
        Object.defineProperty(prototype, name, { value, configurable: true, writable: true });
  };
  missing(HTMLElement.prototype, { showPopover: () => {}, hidePopover: () => {} });
  missing(Element.prototype, { getAnimations: () => [], scrollIntoView: () => {} });
  // jsdom draws nothing and styles no pseudo-elements, and prints a line each time it's asked.
  HTMLCanvasElement.prototype.getContext = () => null;
  const computed = window.getComputedStyle.bind(window);
  window.getComputedStyle = (element) => computed(element);
  document.head.append(
    Object.assign(document.createElement("style"), {
      textContent: "[popover] { display: block !important }",
    }),
  );
}
