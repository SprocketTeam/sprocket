import { Input } from "@sprocket/ui/chrome/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { MONTHS } from "./client.ts";

export function BirthMonth({
  month,
  year,
  onChange,
}: {
  month: string;
  year: string;
  onChange: (change: { month?: string; year?: string }) => void;
}) {
  return (
    <div className="grid grid-cols-[1fr_6rem] gap-2">
      <LabeledField label="Month" htmlFor="birth-month">
        <Select value={month || null} onValueChange={(value) => onChange({ month: value ?? "" })}>
          <SelectTrigger id="birth-month" className="text-sm data-[size=default]:h-8">
            <SelectValue placeholder="Month" />
          </SelectTrigger>
          <SelectContent>
            {MONTHS.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </LabeledField>
      <LabeledField label="Year" htmlFor="birth-year">
        <Input
          id="birth-year"
          inputMode="numeric"
          autoComplete="bday-year"
          maxLength={4}
          className="h-8 text-sm"
          value={year}
          onChange={(event) => onChange({ year: event.target.value.replace(/\D/g, "") })}
        />
      </LabeledField>
    </div>
  );
}
