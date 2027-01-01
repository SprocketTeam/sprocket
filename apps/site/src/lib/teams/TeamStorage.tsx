import type { TeamStorage as Kept } from "@sprocket/course";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import { Meter, MeterLabel, MeterTrack, MeterPart } from "@sprocket/ui/chrome/meter";
import { useState, type ComponentProps } from "react";
import { Section } from "#lib/account/Section.tsx";
import { size } from "#lib/dashboard/format.ts";
import { reserveStorage } from "./actions.ts";
import { reserveOf } from "./rules.ts";
import { useChange } from "./useChange.ts";

const MB = 1024 * 1024;

export const ReserveInput = (props: ComponentProps<typeof Input>) => (
  <div className="flex items-center gap-2">
    <Input
      inputMode="numeric"
      autoComplete="off"
      className="h-8 w-24 text-right text-sm tabular-nums"
      {...props}
    />
    <span className="text-sm">MB</span>
  </div>
);

/** What a team uses, for everyone in it. Its owner sets the reserve. */
export function TeamStorage({
  teamId,
  storage: { used, trash, reserve },
  owns,
}: {
  teamId: string;
  storage: Kept;
  owns: boolean;
}) {
  const now = reserve === null ? "" : String(Math.floor(reserve / MB));
  const [typed, setTyped] = useState(now);
  const { change, busy, problem, setProblem } = useChange();
  const save = (mb: number | null) => change(() => reserveStorage({ data: { teamId, mb } }));
  const said = reserve === null ? size(used) : `${size(used)} of ${size(reserve)}`;
  return (
    <Section title="Storage">
      <div className="grid gap-4 rounded-xl bg-card p-4 text-sm">
        {reserve === null ? (
          <div className="flex justify-between gap-4">
            <span>Used</span>
            <span className="text-muted-fg tabular-nums">{said}</span>
          </div>
        ) : (
          <Meter value={used} max={Math.max(reserve, used, 1)} getValueLabel={() => said}>
            <MeterLabel className="text-sm">Used</MeterLabel>
            <span aria-hidden="true" className="ml-auto text-muted-fg tabular-nums">
              {said}
            </span>
            <MeterTrack className="h-3 rounded-md">
              <MeterPart share={used / Math.max(reserve, used, 1)} className="bg-chart-4" />
            </MeterTrack>
          </Meter>
        )}
        {trash > 0 && (
          <div className="flex justify-between gap-4 text-muted-fg">
            <span>In the trash</span>
            <span className="tabular-nums">{size(trash)}</span>
          </div>
        )}
        {owns && (
          <form
            className="grid gap-2 border-t pt-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              const mb = reserveOf(typed);
              if (mb === undefined) setProblem("Enter a whole number of MB.");
              else void save(mb);
            }}
          >
            <label htmlFor="team-reserve">Reserve</label>
            <div className="flex flex-wrap items-center gap-2">
              <ReserveInput
                id="team-reserve"
                aria-describedby="team-reserve-now"
                value={typed}
                onChange={(event) => setTyped(event.target.value.trim())}
              />
              <Button
                type="submit"
                size="lg"
                variant="secondary"
                disabled={busy}
                disabledWhy={typed === now ? "The amount didn't change" : undefined}
              >
                Save
              </Button>
            </div>
            <span id="team-reserve-now" className="text-xs text-muted-fg">
              {reserve === null
                ? "Without one, the team shares the rest of your storage."
                : "Only this team can use it, and it can't use more. Clear it to share the rest of your storage."}
            </span>
            <FieldError className="text-sm">{problem}</FieldError>
          </form>
        )}
      </div>
    </Section>
  );
}
