import { lazy, Suspense, type ComponentType } from "react";
import { StillLoading } from "./StillLoading.tsx";

const whenIdle = (run: () => void) =>
  typeof requestIdleCallback === "function"
    ? requestIdleCallback(run, { timeout: 10_000 })
    : setTimeout(run, 3000);

/**
 * A panel that isn't in the studio's first download. It's fetched once the studio is up and idle,
 * so it opens at once, and also without a connection later on.
 */
export function loadLater<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  const Panel = lazy(() => load().then((panel) => ({ default: panel })));
  // Opening the panel tries again and shows its own error.
  if (typeof window !== "undefined") whenIdle(() => void load().catch(() => {}));
  return function LoadedLater(props: Props) {
    return (
      <Suspense fallback={<StillLoading />}>
        <Panel {...props} />
      </Suspense>
    );
  };
}
