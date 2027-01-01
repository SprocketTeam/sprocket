import { cn } from "@sprocket/ui/lib/utils";
import { useState, type ReactNode } from "react";
import { useIdle } from "#lib/useIdle.ts";
import { Choices } from "#lib/ui/Choices.tsx";

type View = "blocks" | "code";
const VIEWS = [
  { id: "blocks", name: "Blocks" },
  { id: "code", name: "Code" },
] as const;

const WORDS: Record<View, string> = {
  blocks:
    "when Coin touched with other: if other is prefab of Player, then start sound coin, and set visible of myself to false",
  code: 'if (isPrefabOf(other, Player)) { this.audio.play("coin"); this.visible = false; }',
};

/**
 * Sprocket Studio with a game running, and its script in blocks or code. The pictures are screenshots of
 * the Simple Platformer template at 1280 by 640. The script's are only its panel, which is 460 by
 * 545 at 285, 70, and phones show that alone.
 */
export function StudioPicture({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View>("blocks");
  // The other picture comes last, so it doesn't hold up the one that shows.
  const idle = useIdle();
  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-8">
        {children}
        <Choices label="Show the script as" options={VIEWS} picked={view} onPick={setView} />
      </div>
      <figure
        role="img"
        aria-label={`Sprocket Studio, with a platformer running beside the script of its coins: ${WORDS[view]}`}
        className="relative overflow-hidden rounded-xl border bg-card"
      >
        <img
          src="/studio/studio.webp"
          srcSet="/studio/studio-1280.webp 1280w, /studio/studio.webp 2560w"
          sizes="(min-width: 80rem) 77rem, 95vw"
          alt=""
          width="1280"
          height="640"
          // Phones never show it, so they don't load it.
          loading="lazy"
          className="drag-none block h-auto w-full max-sm:hidden"
        />
        {VIEWS.filter(({ id }) => idle || id === view).map(({ id }) => (
          <img
            key={id}
            src={`/studio/coin-${id}.webp`}
            alt=""
            width="460"
            height="545"
            fetchPriority={id === "blocks" ? "high" : "low"}
            className={cn(
              "drag-none object-cover object-top max-sm:aspect-[46/34] max-sm:w-full sm:absolute sm:top-[10.9375%] sm:left-[22.265625%] sm:h-[85.15625%] sm:w-[35.9375%]",
              id !== view && "invisible max-sm:absolute max-sm:inset-0",
            )}
          />
        ))}
      </figure>
    </div>
  );
}
