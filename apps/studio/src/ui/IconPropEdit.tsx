import { RiArrowDownSLine, RiCloseLine } from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useDeferredValue, useEffect, useState } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@sprocket/ui/chrome/combobox";
import { InputGroup, InputGroupAddon, InputGroupButton } from "@sprocket/ui/chrome/input-group";
import { allIcons } from "../project/icons.ts";
import { findIcons } from "./findIcons.ts";
import { Hint } from "./Hint.tsx";
import { IconMark } from "./IconMark.tsx";

/** One box for an icon: search every one by name, or clear it. */
export function IconPropEdit({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [names, setNames] = useState<readonly string[]>();
  const query = useDeferredValue(search);
  useEffect(() => {
    if (!open || names) return;
    let gone = false;
    void allIcons().then((icons) => !gone && setNames([...icons.keys()]));
    return () => {
      gone = true;
    };
  }, [open, names]);

  return (
    <InputGroup>
      <Combobox<string>
        items={findIcons(names ?? [], query)}
        filter={false}
        value={value || null}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setSearch("");
        }}
        query={search}
        onQueryChange={setSearch}
        onValueChange={(name) => name !== null && onChange(name)}
        autoHighlight
      >
        <ComboboxTrigger
          id={id}
          chevron={false}
          data-field-control=""
          className="flex h-full min-w-0 flex-1 cursor-default items-center gap-1.5 bg-transparent pl-2 text-left text-xs/relaxed outline-none"
        >
          {value && <IconMark name={value} className="size-4" />}
          <span className={cn("min-w-0 flex-1 truncate", !value && "text-muted-fg")}>
            {value || "None"}
          </span>
          <span className="mr-0.5 flex size-6 shrink-0 items-center justify-center text-muted-fg">
            <RiArrowDownSLine className="size-3.5" />
          </span>
        </ComboboxTrigger>
        <ComboboxContent className="w-64">
          <ComboboxInput showTrigger={false} placeholder="Search icons…" className="text-xs" />
          <ComboboxEmpty>{names ? "No matches" : "Loading…"}</ComboboxEmpty>
          <ComboboxList>
            {(name: string) => (
              <ComboboxItem key={name} value={name} className="gap-2 text-xs">
                <IconMark name={name} className="size-4" />
                <span className="truncate">{name}</span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {value && (
        <InputGroupAddon align="inline-end">
          <Hint label="Clear" side="top">
            <InputGroupButton
              size="icon-xs"
              aria-label="Clear icon"
              className="text-muted-fg"
              onClick={() => onChange("")}
            >
              <RiCloseLine />
            </InputGroupButton>
          </Hint>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}
