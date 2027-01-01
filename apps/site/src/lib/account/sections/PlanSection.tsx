import { RiCheckLine } from "@remixicon/react";
import { FEATURE_NAMES, PLANS, planOf } from "@sprocket/course";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Progress, ProgressLabel } from "@sprocket/ui/chrome/progress";
import { useRouter, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ErrorNotice } from "#lib/ErrorNotice.tsx";
import { useSiteLinks } from "#lib/site.ts";
import { Section } from "../Section.tsx";

const MB = 1024 * 1024;

interface Usage {
  projects: number;
  bytes: number;
  /** Missing from an older Studio. */
  teams?: number;
  trash?: number;
}

export function PlanSection({
  plan: planId,
  child,
  failed,
}: {
  plan: string | null;
  child: boolean;
  /** The error's id, when the plan didn't load. */
  failed?: string;
}) {
  const router = useRouter();
  const { studio } = useSiteLinks();
  const plan = planOf(planId);

  // Sprocket Cloud is the studio's, so it counts what's there.
  const [usage, setUsage] = useState<Usage | null>(null);
  useEffect(() => {
    fetch(`${studio}/api/account/usage`, { credentials: "include" })
      .then((response) => (response.ok ? (response.json() as Promise<Usage>) : null))
      .then(setUsage)
      .catch(() => {});
  }, [studio]);

  if (failed)
    return (
      <Section id="plan" title="Plan">
        <ErrorNotice
          title="Couldn't load your plan"
          id={failed}
          onRetry={() => void router.invalidate()}
        />
      </Section>
    );
  return (
    <Section
      id="plan"
      title="Plan"
      description={
        plan.id === "organization" ? "You have this plan through your organization." : plan.summary
      }
    >
      <div className="grid gap-4 rounded-xl bg-card p-4">
        <div className="flex items-center gap-2">
          <span className="text-lg font-semibold">{plan.name}</span>
          <Badge variant="secondary">Current Plan</Badge>
        </div>
        {usage && (
          <div className="grid gap-1.5">
            <Progress
              value={Math.min(100, (usage.bytes / (plan.limits.storageMb * MB)) * 100)}
              className="justify-between gap-1.5"
            >
              <ProgressLabel className="text-sm font-normal">Sprocket Cloud</ProgressLabel>
              <span className="text-sm text-muted-fg tabular-nums">
                {(usage.bytes / MB).toFixed(1)} MB of {plan.limits.storageMb} MB
              </span>
            </Progress>
            <Link
              to="/dashboard/cloud"
              className="flex flex-wrap gap-x-3 justify-self-start text-sm text-muted-fg tabular-nums link-quiet"
            >
              <span>{usage.projects === 1 ? "1 project" : `${usage.projects} projects`}</span>
              {!!usage.teams && <span>{(usage.teams / MB).toFixed(1)} MB in your teams</span>}
              {!!usage.trash && <span>{(usage.trash / MB).toFixed(1)} MB in the trash</span>}
            </Link>
          </div>
        )}
      </div>
      {!child && (
        <div className="grid gap-3 sm:grid-cols-3">
          {Object.values(PLANS).map((other) => (
            <div key={other.id} className="grid content-start gap-3 rounded-xl bg-card p-4">
              <div className="grid gap-0.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{other.name}</span>
                  {other.id === plan.id && <Badge variant="outline">Current</Badge>}
                </div>
                <span className="text-sm text-muted-fg">
                  {other.price ?? (other.available ? "Ask us" : "Coming later")}
                </span>
              </div>
              <ul className="grid gap-1.5 text-sm">
                {[...other.highlights, ...other.features.map((f) => FEATURE_NAMES[f])].map(
                  (item) => (
                    <li key={item} className="flex gap-1.5">
                      <RiCheckLine className="mt-0.5 size-4 shrink-0 text-muted-fg" />
                      {item}
                    </li>
                  ),
                )}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}
