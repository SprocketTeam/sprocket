import { Progress, ProgressLabel, ProgressValue } from "@sprocket/ui/chrome/progress";
import { btnClass } from "./errors/buttons.ts";
import { ErrorPage } from "./errors/ErrorPage.tsx";
import { Icon } from "./errors/icons.tsx";
import { useLoadState } from "./loading.ts";

const NOTCH = "c2,0 3,1 4,2 l4,4 c1,1 2,2 4,2 h12 c2,0 3,-1 4,-2 l4,-4 c1,-1 2,-2 4,-2";
const TAB =
  "c-2,0 -3,1 -4,2 l-4,4 c-1,1 -2,2 -4,2 h-12 c-2,0 -3,-1 -4,-2 l-4,-4 c-1,-1 -2,-2 -4,-2";
const WIDTH = 168;
const BOTTOM = `v24 a4,4 0 0 1 -4,4 h-${WIDTH - 56} ${TAB} h-12 a4,4 0 0 1 -4,-4 z`;
const HAT = `M0,16 c25,-22 71,-22 96,0 h${WIDTH - 100} a4,4 0 0 1 4,4 ${BOTTOM}`;
const STACK = `M0,4 a4,4 0 0 1 4,-4 h12 ${NOTCH} h${WIDTH - 56} a4,4 0 0 1 4,4 v8 ${BOTTOM}`;

const BLOCKS = [
  { path: HAT, y: 0 },
  { path: STACK, y: 48 },
  { path: STACK, y: 88 },
] as const;

export function BlockStack({
  className = "h-28",
  still = false,
}: {
  className?: string;
  still?: boolean;
}) {
  return (
    <svg viewBox={`-2 -2 ${WIDTH + 4} 140`} className={`${className} overflow-visible`} aria-hidden>
      {BLOCKS.map(({ path, y }, i) => (
        <g key={i} transform={`translate(0 ${y})`}>
          <path
            className="sp-loader-block"
            data-hat={i === 0 || undefined}
            data-step={still ? undefined : i}
            d={path}
          />
        </g>
      ))}
    </svg>
  );
}

// The boot script in the root sets data-boot before React runs, so Retry can't use onClick.
const retry = (
  <button type="button" className={btnClass("primary", "lg", true)} data-boot-reload>
    <Icon name="refresh" />
    Retry
  </button>
);

export function Loading() {
  const { label, done, total, held } = useLoadState();
  return (
    <>
      <div
        role="status"
        aria-live="polite"
        className="flex h-dvh flex-col items-center justify-center gap-8 bg-background text-fg in-data-boot:hidden"
      >
        <BlockStack />
        {/* One step has no part done to show. */}
        <Progress value={total > 1 ? (done / total) * 100 : null} className="sp-loader w-64">
          <ProgressLabel className="text-muted-fg">
            {held ? "Waiting for Devtools" : label}…
          </ProgressLabel>
          {total > 1 && <ProgressValue />}
        </Progress>
      </div>
      <div className="hidden in-data-[boot=failed]:contents">
        <ErrorPage title="Couldn't load Sprocket" actions={retry}>
          Part of Sprocket didn't download. Check your connection, then reload.
        </ErrorPage>
      </div>
      <div className="hidden in-data-[boot=crashed]:contents">
        <ErrorPage title="Something went wrong" actions={retry}>
          Sprocket ran into a problem while loading. Try reloading the page.
          <code
            data-boot-error
            className="mt-2 block font-mono text-xs wrap-break-word empty:hidden"
          />
        </ErrorPage>
      </div>
    </>
  );
}
