import { ToggleGroup, ToggleGroupItem } from "@sprocket/ui/chrome/toggle-group";

/** A row of choices where one is always picked. */
export function Choices<T extends string>({
  label,
  options,
  picked,
  onPick,
}: {
  label: string;
  options: readonly { id: T; name: string }[];
  picked: T;
  onPick: (picked: T) => void;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      spacing={1}
      className="flex-wrap"
      value={[picked]}
      // Pressing the picked one again would leave nothing picked.
      onValueChange={([next]) => next && onPick(next as T)}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.id}
          value={option.id}
          className="h-8 px-3 text-sm font-normal text-muted-fg aria-pressed:bg-secondary aria-pressed:text-fg"
        >
          {option.name}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
