import { Label } from "@sprocket/ui/chrome/label";
import { FieldError } from "@sprocket/ui/chrome/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { useId, useState } from "react";
import { STARTS, type Start } from "./home.ts";
import { useSaveHome } from "./saveHome.ts";

export function StartPage({ start }: { start: Start }) {
  const id = useId();
  const saveHome = useSaveHome();
  /** Shown while it saves. */
  const [picked, setPicked] = useState<Start | null>(null);
  const [problem, setProblem] = useState<string>();

  async function pick(value: Start | null) {
    if (!value) return;
    setPicked(value);
    setProblem(await saveHome({ start: value }));
    setPicked(null);
  }

  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-4 text-sm">
        <Label htmlFor={id} className="text-sm font-normal">
          Start page
        </Label>
        <Select items={STARTS} value={picked ?? start} onValueChange={(value) => void pick(value)}>
          <SelectTrigger id={id} className="text-sm data-[size=default]:h-8">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STARTS.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <FieldError className="text-sm">{problem}</FieldError>
    </div>
  );
}
