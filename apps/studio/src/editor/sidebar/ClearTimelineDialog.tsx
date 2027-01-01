import { plural } from "@sprocket/lang";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import { FieldGroup } from "@sprocket/ui/chrome/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { useAppForm, useFieldControlId } from "@sprocket/ui/form";
import type { AnyFieldApi } from "@tanstack/react-form";
import { store, useStudio } from "../../project/store.ts";
import { clearTimelineRequest } from "../shell/commands.ts";

const HOUR = 60 * 60 * 1000;

const SPANS = {
  all: "Everything",
  hour: "Older than an hour",
  day: "Older than a day",
  week: "Older than a week",
  range: "Custom range",
} as const;

type Span = keyof typeof SPANS;

function rangeOf(span: Span, from: string, to: string, now: number) {
  switch (span) {
    case "all":
      return {};
    case "hour":
      return { to: now - HOUR };
    case "day":
      return { to: now - 24 * HOUR };
    case "week":
      return { to: now - 7 * 24 * HOUR };
    case "range":
      return { from: from ? Date.parse(from) : undefined, to: to ? Date.parse(to) : undefined };
  }
}

function localInput(time: number) {
  const d = new Date(time - new Date(time).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
}

export function ClearTimelineDialog() {
  const open = useSyncExternalStore(clearTimelineRequest.subscribe, clearTimelineRequest.get);
  return (
    <Dialog open={open} onOpenChange={clearTimelineRequest.set}>
      <DialogContent className="sm:max-w-md">
        <ClearTimelineForm />
      </DialogContent>
    </Dialog>
  );
}

function ClearTimelineForm() {
  const timeline = useStudio((s) => s.timeline);
  const [openedAt] = useState(Date.now);
  const oldest = timeline[0]?.time ?? openedAt;
  const form = useAppForm({
    defaultValues: {
      span: "all" as Span,
      from: localInput(oldest),
      to: localInput(openedAt),
    },
    onSubmit: ({ value }) => {
      store.clearTimeline(rangeOf(value.span, value.from, value.to, Date.now()));
      clearTimelineRequest.set(false);
    },
  });

  return (
    <form.AppForm>
      <form.Form>
        <DialogHeader>
          <DialogTitle>Clear Timeline</DialogTitle>
          <DialogDescription>
            Removes code history from the Timeline view. Your project is not affected.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <form.Field name="span">
            {(field) => (
              <field.Field>
                <field.Label>Entries</field.Label>
                <SpanSelect field={field} />
              </field.Field>
            )}
          </form.Field>
          <form.Subscribe selector={(state) => state.values.span}>
            {(span) =>
              span === "range" && (
                <div className="grid grid-cols-2 gap-3">
                  <form.Field
                    name="from"
                    validators={[
                      {
                        triggers: ["blur", "change"],
                        run: ({ value }) => (value ? undefined : "Enter a start"),
                      },
                    ]}
                  >
                    {(field) => <field.TextField label="From" type="datetime-local" />}
                  </form.Field>
                  <form.Field
                    name="to"
                    validators={[
                      {
                        triggers: ["blur", "change"],
                        watchFields: ["from"],
                        run: ({ value, formApi }) => {
                          if (!value) return "Enter an end";
                          const from = formApi.getFieldValue("from");
                          return from && Date.parse(value) < Date.parse(from)
                            ? "Ends before it starts"
                            : undefined;
                        },
                      },
                    ]}
                  >
                    {(field) => <field.TextField label="To" type="datetime-local" />}
                  </form.Field>
                </div>
              )
            }
          </form.Subscribe>
          <form.Subscribe selector={(state) => state.values}>
            {({ span, from, to }) => {
              const { from: start = -Infinity, to: end = Infinity } = rangeOf(
                span,
                from,
                to,
                openedAt,
              );
              const count = timeline.filter((e) => e.time >= start && e.time <= end).length;
              return (
                <p className="text-xs text-muted-fg">
                  {plural(count, "entry")} of {timeline.length}
                </p>
              );
            }}
          </form.Subscribe>
        </FieldGroup>
        <form.FormAlert />
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <form.Submit variant="destructive">Clear</form.Submit>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
}

function SpanSelect({ field }: { field: AnyFieldApi }) {
  const id = useFieldControlId(field);
  return (
    <Select
      value={field.value as Span}
      onValueChange={(value) => {
        if (value === null) return;
        field.handleChange(value);
        field.handleBlur();
      }}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue>{(value: Span) => SPANS[value]}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(SPANS) as Span[]).map((span) => (
          <SelectItem key={span} value={span}>
            {SPANS[span]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
