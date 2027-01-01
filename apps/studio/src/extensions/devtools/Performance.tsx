import { useEffect, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { scriptFile } from "../../editor/panels/scriptRefs.ts";
import { FRAMES_KEPT, frameTimes } from "../../editor/scene/frameTimes.ts";
import { openScript } from "../../editor/shell/dock/dock.ts";
import { useStudio } from "../../project/store.ts";

const EVERY = 500;
/** One frame's time at 60 FPS. */
const BUDGET = 1000 / 60;

const ms = (time: number) => `${time.toFixed(time < 1 ? 2 : 1)} ms`;

/** How long the last frames took, and which scripts ran in them. */
export function Performance() {
  const project = useStudio((s) => s.project);
  const [{ fps, slowestGap, slowestStep, steps, scripts }, setSummary] = useState(() =>
    frameTimes.summary(),
  );
  useEffect(() => {
    const unwatch = frameTimes.watch();
    const timer = setInterval(() => setSummary(frameTimes.summary()), EVERY);
    return () => {
      clearInterval(timer);
      unwatch();
    };
  }, []);
  if (!steps.length)
    return (
      <Empty className="size-full">
        <EmptyDescription>Run the project to see its frame times</EmptyDescription>
      </Empty>
    );
  return (
    <div className="grid gap-4 text-xs">
      <dl className="flex flex-wrap gap-x-6 gap-y-2">
        <Stat label="FPS" value={String(fps)} />
        <Stat label="Slowest frame" value={ms(slowestGap)} />
        <Stat label="Slowest step" value={ms(slowestStep)} />
      </dl>
      <Steps steps={steps} slowest={slowestStep} />
      <table className="w-full text-left">
        <thead className="text-muted-fg">
          <tr className="border-b [&>th]:py-1 [&>th]:pr-4 [&>th]:font-medium">
            <th>Script</th>
            <th>Status</th>
            <th className="text-right">Nodes</th>
            <th className="text-right">Average</th>
            <th className="text-right">Slowest</th>
          </tr>
        </thead>
        <tbody>
          {scripts.map(({ id, nodes, ran, average, slowest }) => (
            <tr
              key={id}
              className={cn(
                "border-b tabular-nums last:border-0 [&>td]:py-1 [&>td]:pr-4",
                !ran && "text-muted-fg",
              )}
            >
              <td>
                <button
                  type="button"
                  onClick={() => openScript(id)}
                  className="underline-offset-2 hover:underline"
                >
                  {scriptFile(project, id)}
                </button>
              </td>
              <td>{ran ? "Running" : "Idle"}</td>
              <td className="text-right">{nodes}</td>
              <td className="text-right">{ms(average)}</td>
              <td className="text-right">{ms(slowest)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-fg">{label}</dt>
      <dd className="text-base font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function Steps({ steps, slowest }: { steps: number[]; slowest: number }) {
  const [at, setAt] = useState<number | null>(null);
  const top = Math.max(BUDGET, slowest) * 1.1;
  const hovered = at === null ? undefined : steps[at];
  return (
    <figure className="grid gap-1">
      <figcaption className="flex justify-between text-muted-fg">
        <span>Step time, last {steps.length} frames</span>
        <span className="tabular-nums">
          {hovered === undefined ? `Line: ${ms(BUDGET)}, 60 FPS` : ms(hovered)}
        </span>
      </figcaption>
      <svg
        role="img"
        aria-label={`Step time of the last ${steps.length} frames, ${ms(slowest)} at most`}
        viewBox={`0 0 ${FRAMES_KEPT} ${top}`}
        preserveAspectRatio="none"
        className="h-24 w-full border-b"
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setAt(Math.floor(((e.clientX - box.left) / box.width) * FRAMES_KEPT));
        }}
        onPointerLeave={() => setAt(null)}
      >
        <rect width={FRAMES_KEPT} height={top} className="fill-transparent" />
        {steps.map((step, i) => (
          <rect
            key={i}
            x={i + 0.15}
            y={top - step}
            width={0.7}
            height={step}
            className={i === at ? "fill-fg" : "fill-primary"}
          />
        ))}
        <line
          x1={0}
          x2={FRAMES_KEPT}
          y1={top - BUDGET}
          y2={top - BUDGET}
          vectorEffect="non-scaling-stroke"
          className="stroke-muted-fg/60 [stroke-dasharray:4_4]"
        />
      </svg>
    </figure>
  );
}
