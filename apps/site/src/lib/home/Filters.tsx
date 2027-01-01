import { Label } from "@sprocket/ui/chrome/label";
import { RiSearchLine } from "@remixicon/react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@sprocket/ui/chrome/input-group";
import { useId } from "react";
import { Choices } from "#lib/ui/Choices.tsx";

export function Filters<T extends string>({
  options,
  picked,
  onPick,
  search,
  onSearch,
  label,
}: {
  options: { id: T; name: string }[];
  picked: T;
  onPick: (picked: T) => void;
  search: string;
  onSearch: (search: string) => void;
  label: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Choices label="Show" options={options} picked={picked} onPick={onPick} />
      <InputGroup className="ml-auto h-8 w-auto max-sm:w-full">
        <InputGroupAddon>
          <RiSearchLine className="size-4" />
        </InputGroupAddon>
        <Label htmlFor={id} className="sr-only">
          {label}
        </Label>
        <InputGroupInput
          id={id}
          type="search"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder={label}
          className="text-sm sm:w-52"
        />
      </InputGroup>
    </div>
  );
}
