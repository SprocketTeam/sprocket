import { emit } from "../../listeners.ts";
const surfaces: HTMLElement[] = [];
const listeners = new Set<() => void>();

const changed = () => {
  emit(listeners);
};

export function appSurface(element: HTMLElement | null) {
  if (!element) return;
  surfaces.push(element);
  changed();
  return () => {
    surfaces.splice(surfaces.indexOf(element), 1);
    changed();
  };
}

export const currentSurfaces = () => [...surfaces];

export function onSurfacesChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** `off` also takes the focus from a control inside the app. */
export function focusApp(off = false) {
  const element = surfaces.at(-1);
  if (!element) return;
  const doc = element.ownerDocument;
  // A Game panel in its own window: bring that window forward when acting from the main one.
  if (doc !== document && document.hasFocus()) doc.defaultView?.focus();
  if (off || !element.contains(doc.activeElement)) element.focus({ preventScroll: true });
}
