import type { ClassDecl, RecordDecl, Type } from "@sprocket/lang";
import { Button } from "@sprocket/ui/chrome/button";
import type { CSSProperties } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@sprocket/ui/chrome/combobox";
import { typeChoices, typeKey, typeLabel, typeMatches } from "../project/refactor.ts";

interface Props {
  value: Type;
  onChange: (type: Type) => void;
  records: RecordDecl[];
  classes?: ClassDecl[];
  allowNothing?: boolean;
  id?: string;
  contentStyle?: CSSProperties;
}

export function TypePicker({
  value,
  onChange,
  records,
  classes,
  allowNothing,
  id,
  contentStyle,
}: Props) {
  const options: Type[] = [
    ...(allowNothing ? [{ kind: "void" } as Type] : []),
    ...typeChoices(records, value, classes),
  ];
  const label = typeLabel;
  const keys = options.map(typeKey);
  const byKey = new Map(options.map((t) => [typeKey(t), t]));
  const labelOf = (key: string) => label(byKey.get(key) ?? value);
  return (
    <Combobox<string>
      items={keys}
      value={typeKey(value)}
      onValueChange={(key) => {
        const type = key && byKey.get(key);
        if (type) onChange(type);
      }}
      itemToLabel={labelOf}
      filter={({ value: key }, query) => typeMatches(byKey.get(key) ?? value, query)}
      autoHighlight
    >
      <ComboboxTrigger
        render={
          <Button
            id={id}
            variant="outline"
            className="w-full justify-between pr-1.75 font-normal"
          />
        }
      >
        {label(value)}
      </ComboboxTrigger>
      <ComboboxContent className="w-56" style={contentStyle}>
        <ComboboxInput showTrigger={false} placeholder="Search types…" className="text-xs" />
        <ComboboxEmpty>No matches</ComboboxEmpty>
        <ComboboxList>
          {(key: string) => (
            <ComboboxItem key={key} value={key} className="text-xs">
              {labelOf(key)}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
