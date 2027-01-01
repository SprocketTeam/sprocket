import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { useRouter, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Details } from "#lib/ui/Details.tsx";
import { removePickedProject } from "./managePicks.ts";
import { PickDialog } from "./PickDialog.tsx";
import { SHELVES, type ManagedPick } from "./picks.ts";

const STATES: Record<ManagedPick["state"], string | null> = {
  shown: null,
  unlisted: "Not public, so Explore doesn't show it",
  gone: "Not shared anymore, so Explore doesn't show it",
  unknown: null,
};

/** Explore's projects, for elevated staff. */
export function ManagePicks({ picks }: { picks: ManagedPick[] }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string>();

  async function remove(id: string) {
    const result = await removePickedProject({ data: { id } }).catch(() => ({
      problem: "Something went wrong",
    }));
    setProblem(result.problem);
    await router.invalidate();
  }

  return (
    <div className="grid gap-3">
      <FieldError className="text-sm">{problem}</FieldError>
      {!picks.length && <p className="text-sm text-muted-fg">No projects yet</p>}
      {picks.length > 0 && (
        <ul className="divide-y rounded-lg border bg-card">
          {picks.map((pick) => (
            <li key={pick.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <div className="grid min-w-0 flex-1 gap-0.5">
                <Link
                  to="/projects/id/$id"
                  params={{ id: pick.id }}
                  className="font-medium wrap-anywhere link-quiet"
                >
                  {pick.name ?? pick.id}
                </Link>
                <Details className="text-xs wrap-anywhere text-muted-fg">
                  <span>
                    {SHELVES.find((s) => s.value === pick.shelf)?.label}
                    {pick.featured && " (Featured!)"}
                  </span>
                  <span>{pick.summary}</span>
                </Details>
                {STATES[pick.state] && (
                  <span className="text-xs text-destructive">{STATES[pick.state]}</span>
                )}
              </div>
              <PickDialog pick={pick} />
              <Button
                size="lg"
                variant="outline"
                confirm={{
                  title: `Remove ${pick.name ?? "this project"} from Explore?`,
                  description: "It stays shared, and it keeps its likes.",
                  action: "Remove",
                }}
                onClick={() => void remove(pick.id)}
              >
                Remove…
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
