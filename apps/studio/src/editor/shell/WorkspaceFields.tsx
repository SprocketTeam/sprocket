import { useId, useState } from "react";
import { Checkbox } from "@sprocket/ui/chrome/checkbox";
import { Field, FieldLabel, FieldLegend, FieldSet } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { ToggleGroup, ToggleGroupItem } from "@sprocket/ui/chrome/toggle-group";
import type { SettingOverride } from "@sprocket/lang";
import { SETTINGS } from "../panels/settings/settingsList.tsx";
import { Hint } from "../../ui/Hint.tsx";
import { WorkspaceIcon } from "./WorkspaceIcon.tsx";
import { WORKSPACE_SETTINGS } from "./workspaceFeatures.ts";
import { findWorkspaceIcons, WORKSPACE_ICON_CHOICES } from "./workspaceIcons.ts";

export function IconField({
  value,
  onChange,
}: {
  value: string;
  onChange: (icon: string) => void;
}) {
  const [query, setQuery] = useState("");
  const found = findWorkspaceIcons(query);
  return (
    <FieldSet>
      <FieldLegend variant="label">Icon</FieldLegend>
      <Input
        type="search"
        aria-label="Search icons"
        placeholder="Search icons"
        autoComplete="off"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        // Enter here would save the form.
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
      />
      {found.length === 0 ? (
        <p className="text-muted-fg">No matches</p>
      ) : (
        <ToggleGroup
          aria-label="Icon"
          spacing={1}
          className="max-h-34 w-full flex-wrap overflow-y-auto p-0.5"
          value={[value]}
          onValueChange={([next]) => next && onChange(next)}
        >
          {found.map((name) => (
            <Hint key={name} label={WORKSPACE_ICON_CHOICES[name].label}>
              <ToggleGroupItem value={name} aria-label={WORKSPACE_ICON_CHOICES[name].label}>
                <WorkspaceIcon name={name} />
              </ToggleGroupItem>
            </Hint>
          ))}
        </ToggleGroup>
      )}
    </FieldSet>
  );
}

export interface ChecklistItem {
  id: string;
  label: string;
}

export function Checklist({
  legend,
  items,
  isOn,
  onToggle,
  atLeastOne,
}: {
  legend: string;
  items: ChecklistItem[];
  isOn: (id: string) => boolean;
  onToggle: (id: string, on: boolean) => void;
  /** Why the last one that's on can't be turned off. */
  atLeastOne?: string;
}) {
  const scope = useId();
  const last = atLeastOne !== undefined && items.filter((item) => isOn(item.id)).length === 1;
  return (
    <FieldSet>
      <FieldLegend variant="label">{legend}</FieldLegend>
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        {items.map(({ id, label }) => (
          <Field key={id} orientation="horizontal">
            <Checkbox
              id={`${scope}-${id}`}
              checked={isOn(id)}
              disabledWhy={last && isOn(id) ? atLeastOne : undefined}
              onCheckedChange={(checked) => onToggle(id, checked === true)}
            />
            <FieldLabel htmlFor={`${scope}-${id}`} className="min-w-0 font-normal">
              <span className="truncate">{label}</span>
            </FieldLabel>
          </Field>
        ))}
      </div>
    </FieldSet>
  );
}

const UNSET = "unset";
const UNSET_LABEL = "Not set";

const LISTED = WORKSPACE_SETTINGS.flatMap((id) => {
  const setting = SETTINGS.find((s) => s.id === id);
  if (!setting) return [];
  const choices = setting.choices ?? [
    { value: "true", label: "On" },
    { value: "false", label: "Off" },
  ];
  return [{ id, title: setting.title, onOff: !setting.choices, choices }];
});

/** Settings the workspace lays over the person's; one that's not set follows theirs. */
export function SettingsField({
  value,
  onChange,
}: {
  value: Record<string, SettingOverride>;
  onChange: (next: Record<string, SettingOverride>) => void;
}) {
  const scope = useId();
  return (
    <FieldSet>
      <FieldLegend variant="label">Settings</FieldLegend>
      <div className="grid gap-1.5">
        {LISTED.map(({ id, title, onOff, choices }) => {
          const now = value[id] === undefined ? UNSET : String(value[id]);
          const pick = (next: string | null) => {
            const { [id]: _, ...rest } = value;
            if (next === null || next === UNSET) return onChange(rest);
            onChange({ ...rest, [id]: onOff ? next === "true" : next });
          };
          return (
            <div key={id} className="flex items-center justify-between gap-3">
              <FieldLabel htmlFor={`${scope}-${id}`} className="font-normal">
                {title}
              </FieldLabel>
              <Select value={now} onValueChange={pick}>
                <SelectTrigger id={`${scope}-${id}`} size="sm" className="w-32 shrink-0">
                  <SelectValue>
                    {choices.find((c) => c.value === now)?.label ?? UNSET_LABEL}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={UNSET}>{UNSET_LABEL}</SelectItem>
                  {choices.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          );
        })}
      </div>
    </FieldSet>
  );
}
