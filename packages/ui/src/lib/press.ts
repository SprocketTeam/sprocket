// Node 24 ignores a plain `true` when it removes a listener.
const CAPTURE = { capture: true };

// A right press or a drag that ends elsewhere makes no click; the next press disarms it, so it
// can't eat a later, unrelated click.
export function onPressClick(target: EventTarget, listener: (e: Event) => void) {
  const off = () => {
    target.removeEventListener("click", click, CAPTURE);
    target.removeEventListener("pointerdown", off, CAPTURE);
  };
  const click = (e: Event) => {
    off();
    listener(e);
  };
  target.addEventListener("click", click, CAPTURE);
  target.addEventListener("pointerdown", off, CAPTURE);
  return off;
}
