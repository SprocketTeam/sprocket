import type { OrgRole } from "@sprocket/course";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { roleOptions } from "../org.ts";

export function RoleSelect({
  id,
  label,
  value,
  allowOwner = false,
  onChange,
}: {
  id?: string;
  /** For one without a label beside it. */
  label?: string;
  value: OrgRole;
  allowOwner?: boolean;
  onChange: (role: OrgRole) => void;
}) {
  const options = roleOptions(allowOwner);
  return (
    <Select items={options} value={value} onValueChange={(role) => role && onChange(role)}>
      <SelectTrigger id={id} aria-label={label} className="w-28 text-sm data-[size=default]:h-8">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
