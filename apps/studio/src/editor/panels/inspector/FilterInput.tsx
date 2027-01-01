import { RiSearchLine } from "@remixicon/react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@sprocket/ui/chrome/input-group";

export function FilterInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <InputGroup className="h-7">
      <InputGroupAddon>
        <RiSearchLine />
      </InputGroupAddon>
      <InputGroupInput
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Filter properties"
        aria-label="Filter properties"
        className="text-xs"
      />
    </InputGroup>
  );
}
