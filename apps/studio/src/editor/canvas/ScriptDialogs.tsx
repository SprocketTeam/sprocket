import {
  codeName,
  isTextLike,
  sameType,
  tidyName,
  types,
  type Program,
  type Type,
} from "@sprocket/lang";
import { useState } from "react";
import { RiAddLine, RiCloseLine, RiDeleteBinLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import { FieldLegend, FieldSet } from "@sprocket/ui/chrome/field";
import {
  rewardEarlyPunishLate,
  useAppForm,
  useFieldControlId,
  type RadioOption,
} from "@sprocket/ui/form";
import { variableKinds } from "../../extensions/variableKinds.ts";
import type { AnyFieldApi } from "@tanstack/react-form";
import { findScript } from "../../project/model.ts";
import { typeKey } from "../../project/refactor.ts";
import {
  deleteRecord,
  deleteStore,
  deleteVariable,
  saveRecord,
  saveStore,
  saveVariable,
} from "../../project/refactor.ts";
import { store, useStudio, type Dialog as DialogState } from "../../project/store.ts";
import { copySaved } from "../projects/storage.ts";
import { ColorEdit } from "../../ui/ColorEdit.tsx";
import { TypePicker } from "../../ui/TypePicker.tsx";
import { newId } from "../../id";
import { blockDoc } from "../../blocks/descriptions.ts";
import { nameProblem } from "./scriptDialogs.ts";

function topLevelNames(program: Program, except?: string) {
  return [
    ...program.globals.map((g) => g.name),
    ...(program.stores ?? []).map((s) => s.name),
    ...program.functions.map((f) => f.name),
    ...program.records.map((r) => r.name),
  ].filter((n) => n !== except);
}

export function ScriptDialogs() {
  const current = useStudio((s) => s.dialog);
  const project = useStudio((s) => s.project);
  // Keep showing the last dialog while it animates out.
  const [last, setLast] = useState(current);
  if (current && current !== last) setLast(current);
  const dialog = current ?? last;
  const scriptId = dialog?.scriptId;
  const script = scriptId ? findScript(project, scriptId)?.script.program : undefined;
  const open = Boolean(current && script);

  const close = () => store.openDialog(null);
  const save = (program: Program) => {
    if (scriptId) store.rewriteScript(scriptId, program);
    close();
  };
  // Keyed so reopening for a different item starts from a fresh draft.
  const key = dialog ? `${dialog.kind}:${dialog.name ?? "new"}` : "";
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && close()}
      onOpenChangeComplete={(next) => !next && setLast(null)}
    >
      <DialogContent className="sm:max-w-md">
        {dialog && script && dialog.kind === "variable" && (
          <VariableForm key={key} dialog={dialog} script={script} onSave={save} />
        )}
        {dialog && script && dialog.kind === "storage" && (
          <StorageForm key={key} dialog={dialog} script={script} onSave={save} />
        )}
        {dialog && script && dialog.kind === "record" && (
          <RecordForm key={key} dialog={dialog} script={script} onSave={save} />
        )}
      </DialogContent>
    </Dialog>
  );
}

interface FormProps {
  dialog: DialogState;
  script: Program;
  onSave: (program: Program) => void;
}

// A trailing space is kept so the next word can be typed; saving tidies it.
const typedName = (value: string) => value.replace(/^\s+/, "").replace(/\s+/g, " ");

function Footer({
  name,
  onDelete,
  children,
}: {
  name?: string;
  onDelete?: () => void;
  children: React.ReactNode;
}) {
  return (
    <DialogFooter className="sm:justify-between">
      {onDelete ? (
        <Button
          type="button"
          variant="destructive"
          confirm={{
            title: `Delete ${name}?`,
            description: "Blocks that use it stop working. You can restore it from Timeline.",
            action: "Delete",
          }}
          onClick={onDelete}
        >
          <RiDeleteBinLine /> Delete
        </Button>
      ) : (
        <span />
      )}
      {children}
    </DialogFooter>
  );
}

const typeOf = (key: string) => JSON.parse(key) as Type;

function TypeField({ field, program }: { field: AnyFieldApi; program: Program }) {
  const id = useFieldControlId(field);
  return (
    <TypePicker
      id={id}
      value={typeOf(field.value as string)}
      onChange={(type) => {
        field.handleChange(typeKey(type));
        field.handleBlur();
      }}
      records={program.records}
      classes={program.classes}
    />
  );
}

function ColorValue({ field }: { field: AnyFieldApi }) {
  const id = useFieldControlId(field);
  return (
    <ColorEdit
      id={id}
      name="value"
      value={field.value as string}
      defaultValue="#000000"
      onChange={(color) => field.handleChange(color)}
    />
  );
}

// Plain and Saved are the language's; the rest come from extensions, like Sprocket Cloud's.
function kindOptions(current?: string): RadioOption[] {
  const kinds = variableKinds();
  const off = current && !kinds.some((k) => k.id === current);
  return [
    { value: "", label: "Variable", description: "Starts over each time the app runs." },
    {
      value: "saved",
      label: "Saved variable",
      description: "Keeps its value the next time the app runs.",
    },
    ...kinds.map((k) => ({
      value: k.id,
      label: k.title,
      description: `${k.description} From ${k.extensionName}.`,
    })),
    ...(off
      ? [
          {
            value: current,
            label: current,
            description: "Its extension is off, so it's only saved on this device.",
          },
        ]
      : []),
  ];
}

function VariableForm({ dialog, script, onSave }: FormProps) {
  const existing = script.globals.find((g) => g.name === dialog.name);
  const start = existing?.value;
  const startValue = start && "value" in start ? start.value : undefined;
  const inferred = useStudio((s) => s.analyses[dialog.scriptId]?.checked.types);
  const startType = existing?.type ?? (start && inferred?.get(start.id)) ?? types.number;
  // A value built from blocks is edited on the canvas or in code, so it stays as it is here.
  const typedIn = !start || startValue !== undefined || start.kind === "hole";
  const editsValue = (type: Type) => typedIn || !sameType(type, startType);
  const taken = topLevelNames(script, existing?.name);

  const form = useAppForm({
    defaultValues: {
      name: existing?.name ?? "",
      type: typeKey(startType),
      number: typeof startValue === "number" ? startValue : 0,
      text: typeof startValue === "string" ? startValue : "",
      color: typeof startValue === "string" && startValue ? startValue : "#000000",
      boolean: typeof startValue === "boolean" ? startValue : false,
      kind: existing?.storage ?? (existing?.saved ? "saved" : ""),
    },
    onSubmit: ({ value }) => {
      const type = typeOf(value.type);
      const typed = type.kind === "number" || type.kind === "boolean" || isTextLike(type);
      const initial =
        type.kind === "color"
          ? value.color
          : isTextLike(type)
            ? value.text
            : type.kind === "boolean"
              ? value.boolean
              : value.number;
      onSave(
        saveVariable(
          script,
          {
            name: tidyName(value.name),
            type,
            initial,
            keepValue: sameType(type, startType) && !(typed && typedIn),
            saved: value.kind !== "",
            storage: value.kind === "saved" ? "" : value.kind,
          },
          existing?.name,
        ),
      );
    },
  });

  return (
    <form.AppForm>
      <form.Form>
        <DialogHeader>
          <DialogTitle>{existing ? "Edit variable" : "Create variable"}</DialogTitle>
          <DialogDescription>
            Every script and function here can use it. In TypeScript it's a top-level{" "}
            <code>let</code>.
          </DialogDescription>
        </DialogHeader>
        <form.Field
          name="name"
          validators={[
            rewardEarlyPunishLate(({ value }: { value: string }) =>
              nameProblem(value, taken, "variable"),
            ),
          ]}
        >
          {(field) => (
            <field.Field>
              <field.Label>Name</field.Label>
              <field.TextInput
                autoFocus
                parse={typedName}
                restoreWhenEmpty
                className="font-mono"
                spellCheck={false}
                autoComplete="off"
              />
              <field.Error />
            </field.Field>
          )}
        </form.Field>
        <form.Field name="type">
          {(field) => (
            <field.Field>
              <field.Label>Type</field.Label>
              <TypeField field={field} program={script} />
            </field.Field>
          )}
        </form.Field>
        <form.Subscribe selector={(state) => state.values.type}>
          {(key) => {
            const type = typeOf(key);
            if (!editsValue(type)) return null;
            return type.kind === "number" ? (
              <form.Field
                name="number"
                validators={[
                  rewardEarlyPunishLate(({ value }: { value: number }) =>
                    Number.isFinite(value) ? undefined : "Enter a number",
                  ),
                ]}
              >
                {(field) => <field.NumberField label="Value" />}
              </form.Field>
            ) : type.kind === "color" ? (
              <form.Field name="color">
                {(field) => (
                  <field.Field>
                    <field.Label>Value</field.Label>
                    <ColorValue field={field} />
                  </field.Field>
                )}
              </form.Field>
            ) : isTextLike(type) ? (
              <form.Field name="text">{(field) => <field.TextField label="Value" />}</form.Field>
            ) : type.kind === "boolean" ? (
              <form.Field name="boolean">
                {(field) => <field.CheckboxField label="Value" description="true when checked" />}
              </form.Field>
            ) : type.kind === "list" ? (
              <p className="text-sm text-muted-fg">Empty list</p>
            ) : null;
          }}
        </form.Subscribe>
        <form.Field name="kind">
          {(field) => <field.RadioField label="Kind" options={kindOptions(existing?.storage)} />}
        </form.Field>
        <form.FormAlert />
        <Footer
          name={existing?.name}
          onDelete={existing ? () => onSave(deleteVariable(script, existing.name)) : undefined}
        >
          <form.Submit>Save</form.Submit>
        </Footer>
      </form.Form>
    </form.AppForm>
  );
}

interface Row {
  key: string;
  name: string;
  type: string;
  from: string | null;
}

function RecordForm({ dialog, script, onSave }: FormProps) {
  const existing = script.records.find((r) => r.name === dialog.name);
  const taken = topLevelNames(script, existing?.name);

  const fields: Row[] = existing?.fields.map((f) => ({
    key: f.name,
    name: f.name,
    type: typeKey(f.type),
    from: f.name,
  })) ?? [{ key: "first", name: "name", type: typeKey(types.text), from: null }];

  const form = useAppForm({
    defaultValues: {
      name: existing?.name ?? "",
      fields,
    },
    validators: [
      {
        triggers: ["change"],
        run: ({ value, createErrorMap }) => {
          const errors = createErrorMap();
          const names = value.fields.map((f) => tidyName(f.name));
          if (!names.length) errors.form = "Add at least one field";
          names.forEach((name, i) => {
            if (name && names.findIndex((n) => codeName(n) === codeName(name)) !== i)
              (errors.fields as Record<string, string>)[`fields[${i}].name`] =
                `Two fields are named “${name}”`;
          });
          return errors;
        },
      },
    ],
    onSubmit: ({ value }) => {
      const spec = {
        name: tidyName(value.name),
        fields: value.fields.map((r) => ({ name: tidyName(r.name), type: typeOf(r.type) })),
        from: value.fields.map((r) => r.from),
      };
      onSave(saveRecord(script, spec, existing?.name));
    },
  });

  return (
    <form.AppForm>
      <form.Form>
        <DialogHeader>
          <DialogTitle>{existing ? "Edit record type" : "Create record type"}</DialogTitle>
          <DialogDescription>
            {blockDoc("create_record")} Renaming a field renames it everywhere.
          </DialogDescription>
        </DialogHeader>
        <form.Field
          name="name"
          validators={[
            rewardEarlyPunishLate(({ value }: { value: string }) =>
              nameProblem(value, taken, "record type"),
            ),
          ]}
        >
          {(field) => (
            <field.TextField
              label="Name"
              autoFocus
              parse={typedName}
              restoreWhenEmpty
              className="font-mono"
              spellCheck={false}
              autoComplete="off"
            />
          )}
        </form.Field>
        <form.ArrayField name="fields">
          {(array) => (
            <FieldSet className="gap-2">
              <FieldLegend variant="label">Fields</FieldLegend>
              {array.value.map((row, i) => (
                <div key={row.key} className="grid grid-cols-[1fr_1fr_auto] items-start gap-2">
                  <form.Field
                    name={`fields[${i}].name`}
                    validators={[
                      rewardEarlyPunishLate(({ value }: { value: string }) =>
                        nameProblem(value, [], "field"),
                      ),
                    ]}
                  >
                    {(field) => (
                      <field.Field>
                        <field.TextInput
                          aria-label={`Field ${i + 1} name`}
                          parse={typedName}
                          className="font-mono"
                          spellCheck={false}
                          autoComplete="off"
                        />
                        <field.Error />
                      </field.Field>
                    )}
                  </form.Field>
                  <form.Field name={`fields[${i}].type`}>
                    {(field) => <TypeField field={field} program={script} />}
                  </form.Field>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove field ${row.name || i + 1}`}
                    onClick={() => array.removeValue(i)}
                  >
                    <RiCloseLine />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                onClick={(e) => {
                  array.pushValue({
                    key: newId(),
                    name: "",
                    type: typeKey(types.number),
                    from: null,
                  });
                  const set = e.currentTarget.closest("fieldset");
                  requestAnimationFrame(() =>
                    set
                      ?.querySelector<HTMLInputElement>(
                        `[aria-label="Field ${array.value.length + 1} name"]`,
                      )
                      ?.focus(),
                  );
                }}
              >
                <RiAddLine /> Add field
              </Button>
            </FieldSet>
          )}
        </form.ArrayField>
        <form.FormAlert />
        <Footer
          name={existing?.name}
          onDelete={existing ? () => onSave(deleteRecord(script, existing.name)) : undefined}
        >
          <form.Submit>Save</form.Submit>
        </Footer>
      </form.Form>
    </form.AppForm>
  );
}

function StorageForm({ dialog, script, onSave }: FormProps) {
  const existing = script.stores?.find((s) => s.name === dialog.name);
  const taken = topLevelNames(script, existing?.name);
  const form = useAppForm({
    defaultValues: {
      name: existing?.name ?? "",
      value: typeKey(existing?.value ?? types.text),
    },
    onSubmit: ({ value }) => {
      const name = tidyName(value.name);
      if (existing && existing.name !== name) copySaved(store.state.workspace, existing.name, name);
      onSave(saveStore(script, { name, value: typeOf(value.value) }, existing?.name));
    },
  });
  return (
    <form.AppForm>
      <form.Form>
        <DialogHeader>
          <DialogTitle>{existing ? "Edit storage" : "Create storage"}</DialogTitle>
          <DialogDescription>
            Data that's still there the next time the app runs, saved in this browser. Each value
            has a text key. In TypeScript it's <code>localStorage</code>, with keys that start with
            the storage's name.
          </DialogDescription>
        </DialogHeader>
        <form.Field
          name="name"
          validators={[
            rewardEarlyPunishLate(({ value }: { value: string }) =>
              nameProblem(value, taken, "storage"),
            ),
          ]}
        >
          {(field) => (
            <field.Field>
              <field.Label>Name</field.Label>
              <field.TextInput
                autoFocus
                parse={typedName}
                restoreWhenEmpty
                className="font-mono"
                spellCheck={false}
                autoComplete="off"
              />
              {existing && <field.Description>Renaming it keeps what's saved.</field.Description>}
              <field.Error />
            </field.Field>
          )}
        </form.Field>
        <form.Field name="value">
          {(field) => (
            <field.Field>
              <field.Label>Type</field.Label>
              <TypeField field={field} program={script} />
            </field.Field>
          )}
        </form.Field>
        <Footer
          name={existing?.name}
          onDelete={existing ? () => onSave(deleteStore(script, existing.name)) : undefined}
        >
          <form.Submit>Save</form.Submit>
        </Footer>
      </form.Form>
    </form.AppForm>
  );
}
