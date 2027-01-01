import { RiCheckLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { FEATURE_NAMES, planOf } from "@sprocket/course";
import { Section } from "../Section.tsx";

/** What the organization has, for the people who run it. */
export function OrgPlan({
  plan: planId,
  approved,
  people,
  seats,
  onCancel,
}: {
  plan: string;
  /** Nobody gets the plan before that. */
  approved: boolean;
  people: number;
  seats: number | null;
  /** Goes to where the organization is deleted. Only for owners. */
  onCancel?: () => void;
}) {
  const plan = planOf(planId);
  const facts = [
    { name: "Price", value: plan.price ?? "Ask us" },
    { name: "Members", value: seats ? `${people} of ${seats}` : String(people) },
    { name: "Storage for each member", value: `${plan.limits.storageMb / 1000} GB` },
    { name: "Team size", value: plan.limits.teamPeople ?? "No limit" },
    { name: "Projects in a team", value: plan.limits.teamProjects ?? "No limit" },
  ];
  return (
    <Section
      title="Plan"
      description={
        approved ? undefined : "Members get this plan once the organization is approved."
      }
    >
      <div className="grid gap-4 rounded-xl bg-card p-4">
        <div className="grid gap-0.5">
          <span className="text-lg font-semibold">{plan.name}</span>
          <span className="text-sm text-muted-fg">{plan.summary}</span>
        </div>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          {facts.map(({ name, value }) => (
            <div key={name} className="grid gap-0.5">
              <dt className="text-muted-fg">{name}</dt>
              <dd className="font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <ul className="grid gap-1.5 border-t pt-4 text-sm sm:grid-cols-2">
          {[...plan.highlights, ...plan.features.map((feature) => FEATURE_NAMES[feature])].map(
            (item) => (
              <li key={item} className="flex gap-1.5">
                <RiCheckLine className="mt-0.5 size-4 shrink-0 text-muted-fg" />
                {item}
              </li>
            ),
          )}
        </ul>
        {onCancel && (
          <div className="border-t pt-4">
            <Button size="lg" variant="outline" onClick={onCancel}>
              Cancel Organization…
            </Button>
          </div>
        )}
      </div>
    </Section>
  );
}
