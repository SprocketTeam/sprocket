import { RiCloseLine, RiSearchLine } from "@remixicon/react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@sprocket/ui/chrome/input-group";
import { useRef } from "react";

export function Search({
  value,
  onChange,
  chip,
}: {
  value: string;
  onChange: (value: string) => void;
  /** What the list is limited to. Backspace in the empty box takes it away too. */
  chip?: { label: string; onRemove: () => void };
}) {
  const input = useRef<HTMLInputElement>(null);
  function remove() {
    chip?.onRemove();
    input.current?.focus();
  }
  return (
    <InputGroup className="h-8 flex-1">
      <InputGroupAddon>
        <RiSearchLine />
        {chip && (
          <button
            type="button"
            aria-label={`Remove ${chip.label} from the search`}
            onClick={remove}
            className="motion-hover ml-1 flex h-5.5 items-center gap-1 rounded-md bg-secondary pr-1 pl-2 text-xs text-fg outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {chip.label}
            <RiCloseLine aria-hidden="true" className="size-3.5 text-muted-fg" />
          </button>
        )}
      </InputGroupAddon>
      <InputGroupInput
        ref={input}
        type="search"
        aria-label={chip ? `Search ${chip.label}` : "Search projects"}
        placeholder={chip ? "Search" : "Search projects"}
        className="text-sm"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Backspace" && !value && chip) remove();
        }}
      />
    </InputGroup>
  );
}
