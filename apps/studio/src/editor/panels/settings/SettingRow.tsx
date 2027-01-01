import { RiResetLeftLine } from "@remixicon/react";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@sprocket/ui/chrome/alert-dialog";
import { Button } from "@sprocket/ui/chrome/button";
import { Checkbox } from "@sprocket/ui/chrome/checkbox";
import { SegmentedControl, SegmentedControlItem } from "@sprocket/ui/chrome/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@sprocket/ui/chrome/tooltip";
import { Matched } from "@sprocket/ui/chrome/matched";
import { cn } from "@sprocket/ui/lib/utils";
import type { Choice, Setting } from "./settingsTypes.ts";
import { useSettingLock, type SettingId } from "../../../settings.ts";
import { settingsScope, type SettingsScope } from "../../../settings/category.ts";
import { useScoped } from "./scopedSetting.ts";

/** Up to four short choices show side by side, and the rest in a list. */
const fitInRow = (choices: Choice[]) =>
  choices.length <= 4 && choices.reduce((sum, { label }) => sum + label.length + 2, 0) <= 46;

export function SettingRow({
  setting,
  query = "",
  scope = "user",
}: {
  setting: Setting;
  query?: string;
  scope?: SettingsScope;
}) {
  const { value, set, reset, modified: changed, inProject } = useScoped(setting, scope);
  const lock = useSettingLock(setting.id as SettingId);
  const [asking, setAsking] = useState(false);
  const modified = !lock && changed;
  const resetLabel = scope === "project" ? "Clear for this project" : "Reset setting";
  const id = `setting-${setting.id}`;
  return (
    <div
      data-setting={id}
      className={cn(
        "group relative -ml-3 rounded-sm py-2.5 pr-2 pl-3 hover:bg-accent/40",
        modified &&
          "before:absolute before:inset-y-3 before:left-0 before:w-0.5 before:rounded-full before:bg-primary",
      )}
    >
      <div className="flex min-h-6 flex-wrap items-center gap-x-1 text-sm">
        <span className="text-muted-fg">{setting.category}:</span>
        <span className={cn("font-semibold", modified && "italic")}>
          <Matched text={setting.title} query={query} />
        </span>
        {modified && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={resetLabel}
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  onClick={reset}
                />
              }
            >
              <RiResetLeftLine />
            </TooltipTrigger>
            <TooltipContent>{resetLabel}</TooltipContent>
          </Tooltip>
        )}
        {inProject && scope === "user" && (
          <Button size="xs" variant="outline" onClick={() => settingsScope.set("project")}>
            Set by This Project
          </Button>
        )}
      </div>
      {typeof value === "boolean" ? (
        <>
          <label htmlFor={id} className="mt-1 flex items-start gap-2 text-xs text-muted-fg">
            <Checkbox
              id={id}
              className="mt-px"
              aria-label={setting.description ? undefined : setting.title}
              checked={value}
              disabledWhy={lock?.why}
              onCheckedChange={(checked) =>
                checked && setting.confirm ? setAsking(true) : set(checked)
              }
            />
            {setting.description && <Matched text={setting.description} query={query} />}
          </label>
          {setting.control && <setting.control id={id} value={value} set={set} />}
          {setting.confirm && (
            <AlertDialog open={asking} onOpenChange={setAsking}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{setting.confirm.title}</AlertDialogTitle>
                  <AlertDialogDescription>{setting.confirm.description}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={() => {
                      setAsking(false);
                      set(true);
                    }}
                  >
                    {setting.confirm.action ?? "Continue"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted-fg">
            {setting.description && <Matched text={setting.description} query={query} />}
          </p>
          {setting.control ? (
            <setting.control id={id} value={value} set={set} />
          ) : setting.choices && fitInRow(setting.choices) ? (
            <SegmentedControl
              id={id}
              aria-label={setting.title}
              className="mt-2 max-w-full"
              value={value}
              onValueChange={(next) => next !== null && set(next)}
              disabledWhy={lock?.why}
            >
              {setting.choices.map((choice) => (
                <SegmentedControlItem key={choice.value} value={choice.value}>
                  {choice.label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
          ) : (
            <Select value={value} onValueChange={(v) => v !== null && set(v)}>
              <SelectTrigger
                id={id}
                disabledWhy={lock?.why}
                size="sm"
                className="mt-2 w-full max-w-56"
                aria-label={setting.title}
              >
                <SelectValue>
                  {(v: string) => setting.choices?.find((c) => c.value === v)?.label ?? v}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {setting.choices?.map((choice) => (
                  <SelectItem key={choice.value} value={choice.value}>
                    {choice.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </>
      )}
    </div>
  );
}
