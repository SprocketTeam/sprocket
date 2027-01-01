/** What jsdom lacks for a Blockly canvas. Import this file first. */
function stubCanvas() {
  const box = new DOMRect(0, 0, 800, 600);
  const matrix = () => ({
    a: 1,
    b: 0,
    c: 0,
    d: 1,
    e: 0,
    f: 0,
    inverse: matrix,
    scale: matrix,
    translate: matrix,
    multiply: matrix,
  });
  const list = { matches: false, addEventListener() {}, removeEventListener() {} };
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    matchMedia: () => list,
    CanvasRenderingContext2D: class {
      measureText = (text: string) => ({ width: text.length * 8 });
    },
    ResizeObserver: class {
      constructor(private readonly notify: (entries: unknown[]) => void) {}
      observe(target: Element) {
        if (target instanceof HTMLElement && target.querySelector(".injectionDiv"))
          this.notify([{ target, contentRect: box }]);
      }
      unobserve() {}
      disconnect() {}
    },
  });
  Object.assign(SVGElement.prototype, {
    getBBox: () => ({ x: 0, y: 0, width: 40, height: 20 }),
    getComputedTextLength: () => 40,
    getScreenCTM: matrix,
    getCTM: matrix,
    createSVGMatrix: matrix,
    createSVGPoint: () => ({
      x: 0,
      y: 0,
      matrixTransform() {
        return { x: this.x, y: this.y };
      },
    }),
  });
  Object.defineProperties(HTMLElement.prototype, {
    offsetWidth: { configurable: true, get: () => 800 },
    offsetHeight: { configurable: true, get: () => 600 },
  });
  Element.prototype.getBoundingClientRect = () => box;
  const context = new CanvasRenderingContext2D();
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    return Object.assign(context, { canvas: this });
  } as never;
  document.elementFromPoint = () => null;
}
stubCanvas();
