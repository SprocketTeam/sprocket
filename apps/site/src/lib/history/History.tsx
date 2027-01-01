import { RiCloseLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Label } from "@sprocket/ui/chrome/label";
import { Switch } from "@sprocket/ui/chrome/switch";
import type { ShownProject } from "#lib/explore/picks.ts";
import { SharedTile } from "#lib/explore/SharedTile.tsx";
import { Pager } from "#lib/people/Pager.tsx";
import { useChange } from "#lib/teams/useChange.ts";
import { changeHistory, type HistoryChange } from "./actions.ts";

export interface HistoryPage {
  keeps: boolean;
  page: number;
  /** Whether anything is kept, also what isn't shared now. */
  any: boolean;
  more: boolean;
  projects: ShownProject[] | null;
}

export function History({ history }: { history: HistoryPage }) {
  const { change, busy, problem } = useChange();
  const { keeps, page, any, more, projects } = history;
  const send = (data: HistoryChange) => void change(() => changeHistory({ data }));
  return (
    <div className="grid gap-6">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Switch
            id="keeps-history"
            checked={keeps}
            disabled={busy}
            onCheckedChange={(on) => send({ do: on ? "keep" : "stop" })}
          />
          <Label htmlFor="keeps-history" className="text-sm font-normal">
            Keep my history
          </Label>
        </div>
        {any && (
          <Button
            variant="outline"
            disabled={busy}
            confirm={{ title: "Clear your history?", action: "Clear" }}
            onClick={() => send({ do: "clear" })}
          >
            Clear History…
          </Button>
        )}
      </div>
      <FieldError className="text-sm">{problem}</FieldError>
      {projects?.length ? (
        <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {projects.map((project) => (
            <div key={project.id} className="relative">
              <SharedTile project={project} />
              <Button
                variant="secondary"
                size="icon"
                className="absolute top-2 right-2 z-10"
                aria-label={`Remove ${project.name} from your history`}
                tooltip="Remove"
                disabled={busy}
                onClick={() => send({ do: "remove", id: project.id })}
              >
                <RiCloseLine />
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-muted-fg">
          {projects ? "No history" : "Couldn't load projects. Try again in a while."}
        </p>
      )}
      <Pager page={page} more={more} search={{ show: "history" }} />
    </div>
  );
}
