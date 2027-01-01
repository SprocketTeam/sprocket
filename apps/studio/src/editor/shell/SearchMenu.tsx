import { RiCheckLine } from "@remixicon/react";
import { useState } from "react";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@sprocket/ui/chrome/combobox";
import { Popover, PopoverContent } from "@sprocket/ui/chrome/popover";
import type { DropdownRequest } from "../../blocks/definitions.ts";
import { useAssetUrl } from "../../ui/assetImg.ts";
import { blockColorStyle } from "../canvas/blockColors.ts";

type Option = DropdownRequest["options"][number];

function Thumbnail({ src }: { src: string }) {
  const url = useAssetUrl(src);
  return (
    <span className="flex size-4 shrink-0 items-center justify-center">
      {url && <img src={url} alt="" className="max-h-full max-w-full object-contain" />}
    </span>
  );
}

export function SearchMenu({
  request,
  onClose,
}: {
  request: DropdownRequest;
  onClose: (restore: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const { match } = request;
  const shown = !q
    ? request.options
    : match
      ? request.options
          .map((option, i) => {
            const score = option.label.toLowerCase().includes(q) ? 0 : match(option.value, q);
            return { option, i, score };
          })
          .filter((r): r is typeof r & { score: number } => r.score !== null)
          .sort((a, b) => a.score - b.score || a.i - b.i)
          .map((r) => r.option)
      : request.options.filter((o) => o.label.toLowerCase().includes(q));
  return (
    <Popover
      open
      onOpenChange={(open, details) => !open && onClose(details.reason !== "outside-press")}
    >
      <PopoverContent
        anchor={request.anchor}
        align="start"
        className="w-56 gap-0 p-0"
        style={blockColorStyle(request.colors)}
      >
        <Combobox<Option>
          open
          items={shown.map((option) => ({ value: option, label: option.label }))}
          itemToValue={(option) => option.value}
          filter={false}
          value={null}
          query={query}
          onQueryChange={(value, details) => {
            if (details.reason === "input-change") setQuery(value);
          }}
          onValueChange={(option) => {
            if (!option) return;
            request.pick(option.value);
            onClose(true);
          }}
          onOpenChange={(_, { reason }) => reason === "escape-key" && onClose(true)}
          autoHighlight
        >
          <ComboboxInput
            autoFocus
            showTrigger={false}
            placeholder="Search…"
            className="m-1 h-7 w-auto border-none bg-input/20 text-xs shadow-none"
          />
          <ComboboxEmpty>No matches</ComboboxEmpty>
          <ComboboxList className="max-h-64">
            {shown.map((option) => (
              <ComboboxItem key={option.value} value={option} label={option.label}>
                <RiCheckLine
                  className={option.value === request.value ? "opacity-100" : "opacity-0"}
                />
                {option.image && <Thumbnail src={option.image} />}
                {option.label}
                {option.detail !== undefined && (
                  <span className="ml-auto max-w-32 truncate pl-3 font-mono text-muted-fg">
                    {option.detail}
                  </span>
                )}
              </ComboboxItem>
            ))}
          </ComboboxList>
        </Combobox>
      </PopoverContent>
    </Popover>
  );
}
