import { RiPlayFill } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import { useSiteLinks } from "#lib/site.ts";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";
import { TEMPLATES } from "./catalog.ts";

const DEMOS = ["platformer", "space-shooter", "tasks", "star-rush"].map((id) =>
  TEMPLATES.find((template) => template.id === id)!,
);

export function Demo() {
  const links = useSiteLinks();
  const [chosen, setChosen] = useState(DEMOS[0]!);
  // The runner loads only once someone presses Run.
  const [running, setRunning] = useState(false);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_2.4fr] lg:gap-6">
      <div className="grid content-start gap-4 max-lg:order-last">
        <ul className="grid gap-1 sm:max-lg:grid-cols-2">
          {DEMOS.map((demo) => (
            <li key={demo.id}>
              <button
                type="button"
                aria-pressed={demo === chosen}
                onClick={() => setChosen(demo)}
                className={cn(
                  "motion-hover grid h-full w-full content-start gap-0.5 rounded-xl px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                  demo === chosen ? "bg-accent" : "hover:bg-accent/60",
                )}
              >
                <span className="font-heading font-medium">{demo.name}</span>
                <span className="text-sm text-pretty text-muted-fg">{demo.summary}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="px-4 max-lg:px-0">
          <ButtonAnchor href={links.template(chosen.id!)} variant="secondary">
            Open in Studio
          </ButtonAnchor>
        </div>
      </div>
      <div className="relative self-start overflow-hidden rounded-xl border bg-card">
        {/* 16 by 9, plus the runner's bar. */}
        <div className="aspect-video w-full max-sm:min-h-72" />
        <div className="h-10 border-t" />
        {running ? (
          // The page sandboxes itself. With no origin of its own, it needs each `allow` for any origin.
          <iframe
            key={chosen.id}
            title={chosen.name}
            src={`${links.embed(chosen.id!)}&autoplay`}
            allow="autoplay *; fullscreen *; clipboard-write *; gamepad *"
            className="absolute inset-0 size-full"
          />
        ) : (
          <>
            <button
              type="button"
              aria-label={`Run ${chosen.name}`}
              onClick={() => setRunning(true)}
              className="group absolute inset-x-0 top-0 bottom-10 grid place-items-center outline-offset-[-2px] focus-visible:outline-2"
            >
              <img
                src={`/covers/${chosen.id}.jpg`}
                alt=""
                loading="lazy"
                className="absolute inset-0 size-full object-cover object-top"
              />
              <span className="motion-hover relative grid size-16 place-items-center rounded-full bg-success text-success-fg group-hover:bg-success/90">
                <RiPlayFill className="size-9" />
              </span>
            </button>
            <p className="absolute bottom-0 flex h-10 items-center px-4 text-sm font-medium">
              {chosen.name}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
