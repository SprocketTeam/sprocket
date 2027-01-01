import { Label } from "@sprocket/ui/chrome/label";
import { FieldError } from "@sprocket/ui/chrome/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { useRouter } from "@tanstack/react-router";
import { useId, useState } from "react";
import { errorOf } from "../client.ts";
import { setUnused } from "../setUnused.ts";
import { UNUSED_YEARS, WARN_DAYS } from "../unused.ts";

const CHOICES = [
  { value: 0, label: "Never" },
  ...UNUSED_YEARS.map((value) => ({ value, label: value === 1 ? "1 year" : `${value} years` })),
];

export function UnusedAccount({ years, verified }: { years: number | null; verified: boolean }) {
  const id = useId();
  const router = useRouter();
  /** Shown while it saves. */
  const [picked, setPicked] = useState<number>();
  const [problem, setProblem] = useState<string>();

  async function pick(value: number | null) {
    if (value === null) return;
    setPicked(value);
    setProblem(undefined);
    try {
      await setUnused({ data: { years: value || null } });
      await router.invalidate();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't save. Try again."));
    }
    setPicked(undefined);
  }

  return (
    <div className="grid gap-1.5 rounded-xl bg-card p-4 text-sm">
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor={id} className="text-sm font-normal">
          Delete my account if I don't use it for
        </Label>
        <Select
          items={CHOICES}
          value={picked ?? years ?? 0}
          onValueChange={(value) => void pick(value)}
        >
          <SelectTrigger
            id={id}
            className="text-sm data-[size=default]:h-8"
            disabledWhy={!verified && !years ? "Verify your email first" : undefined}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CHOICES.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p className="text-muted-fg">
        {verified || years
          ? `We email you ${WARN_DAYS} days before we delete anything.`
          : "Verify your email to turn this on."}
      </p>
      <FieldError className="text-sm">{problem}</FieldError>
    </div>
  );
}
