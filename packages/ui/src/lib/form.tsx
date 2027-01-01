import {
  createErrorVisibility,
  createFormHook,
  createValidator,
  getFormHookHelpers,
  type AnyFieldApi,
  type FieldWithValue,
} from "@tanstack/react-form";
import { createContext, useContext, type ComponentProps, type ReactNode } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "@sprocket/ui/chrome/button";
import { Checkbox } from "@sprocket/ui/chrome/checkbox";
import {
  Field as FieldRoot,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@sprocket/ui/chrome/field";
import { RadioGroup, RadioGroupItem } from "@sprocket/ui/chrome/radio-group";
import { Input } from "@sprocket/ui/chrome/input";
import { NumberField as NumberFieldControl } from "@sprocket/ui/chrome/number-field";

const { fieldComponent } = getFormHookHelpers();

export const errorVisibility = createErrorVisibility(
  ({ state, fieldState }) =>
    (fieldState.meta.isBlurred && fieldState.meta.isDirty) || state.submissionAttempts > 0,
);

export const rewardEarlyPunishLate = createValidator({
  triggers: [
    "blur",
    {
      trigger: "change",
      when: ({ fieldApi }) => fieldApi !== undefined && fieldApi.meta.isInvalid,
    },
  ],
});

const FormScope = createContext("form");
const controlId = (field: AnyFieldApi, scope: string) => `${scope}-${field.name}`;

function useIds(field: AnyFieldApi) {
  const scope = useContext(FormScope);
  const id = controlId(field, scope);
  return { id, descriptionId: `${id}-description`, errorId: `${id}-error` };
}

function FormField({
  field,
  className,
  ...props
}: ComponentProps<typeof FieldRoot> & { field: AnyFieldApi }) {
  return (
    <FieldRoot data-invalid={field.meta.isInvalid || undefined} className={className} {...props} />
  );
}

function FormLabel({
  field,
  ...props
}: ComponentProps<typeof FieldLabel> & { field: AnyFieldApi }) {
  return <FieldLabel htmlFor={useIds(field).id} {...props} />;
}

function FormDescription({
  field,
  ...props
}: ComponentProps<typeof FieldDescription> & { field: AnyFieldApi }) {
  return <FieldDescription id={useIds(field).descriptionId} {...props} />;
}

function FormError({
  field,
  ...props
}: ComponentProps<typeof FieldError> & { field: AnyFieldApi }) {
  return <FieldError id={useIds(field).errorId} errors={field.errors} {...props} />;
}

function useControlProps(field: AnyFieldApi, described: boolean) {
  const { id, descriptionId, errorId } = useIds(field);
  const invalid = field.meta.isInvalid;
  return {
    id,
    name: field.name,
    onBlur: field.handleBlur,
    "aria-invalid": invalid || undefined,
    "aria-describedby":
      [described && descriptionId, invalid && errorId].filter(Boolean).join(" ") || undefined,
  };
}

function Frame({
  field,
  label,
  description,
  orientation,
  children,
}: {
  field: AnyFieldApi;
  label: ReactNode;
  description?: ReactNode;
  orientation?: "vertical" | "horizontal";
  children: ReactNode;
}) {
  if (orientation === "horizontal")
    return (
      <FormField field={field} orientation={orientation}>
        {children}
        <FieldContent>
          <FormLabel field={field}>{label}</FormLabel>
          {description && <FormDescription field={field}>{description}</FormDescription>}
          <FormError field={field} />
        </FieldContent>
      </FormField>
    );
  return (
    <FormField field={field} orientation={orientation}>
      <FormLabel field={field}>{label}</FormLabel>
      {children}
      {description && <FormDescription field={field}>{description}</FormDescription>}
      <FormError field={field} />
    </FormField>
  );
}

type InputProps = Omit<ComponentProps<typeof Input>, "value" | "onChange" | "onBlur" | "id">;

type NumberInputProps = Omit<
  ComponentProps<typeof NumberFieldControl>,
  "value" | "onValueChange" | "onBlur" | "id" | "name" | "invalid"
>;

interface TextProps {
  parse?: (value: string) => string;
  // For values that can't be empty: shows the default and goes back to it when left empty
  restoreWhenEmpty?: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const defaultOf = (field: AnyFieldApi): unknown =>
  String(field.name)
    .split(/[.[\]]+/)
    .filter(Boolean)
    .reduce<unknown>(
      (value, key) => (isRecord(value) ? value[key] : undefined),
      field.form.defaultValues,
    );

function TextInput({
  field,
  describedBy = false,
  parse = (value) => value,
  restoreWhenEmpty = false,
  ...props
}: InputProps & TextProps & { field: FieldWithValue<string>; describedBy?: boolean }) {
  const control = useControlProps(field, describedBy);
  const fallback = restoreWhenEmpty ? defaultOf(field) : undefined;
  const restorable = typeof fallback === "string" && fallback.trim() !== "";
  return (
    <Input
      {...control}
      value={field.value}
      placeholder={restorable ? fallback : undefined}
      onChange={(event) => field.handleChange(parse(event.target.value))}
      onBlur={() =>
        restorable && field.value.trim() === ""
          ? field.form.resetField(field.name)
          : field.handleBlur()
      }
      {...props}
    />
  );
}

function NumberInput({
  field,
  describedBy = false,
  ...props
}: NumberInputProps & { field: FieldWithValue<number>; describedBy?: boolean }) {
  const {
    "aria-invalid": invalid,
    "aria-describedby": describedby,
    ...control
  } = useControlProps(field, describedBy);
  const fallback = defaultOf(field);
  const restorable = typeof fallback === "number" && Number.isFinite(fallback);
  return (
    <NumberFieldControl
      id={control.id}
      name={control.name}
      value={Number.isNaN(field.value) ? null : field.value}
      placeholder={restorable ? String(fallback) : undefined}
      onValueChange={(value) => field.handleChange(value ?? Number.NaN)}
      onBlur={() =>
        restorable && Number.isNaN(field.value)
          ? field.form.resetField(field.name)
          : control.onBlur()
      }
      invalid={invalid}
      aria-describedby={describedby}
      {...props}
    />
  );
}

interface FrameProps {
  label: ReactNode;
  description?: ReactNode;
}

function TextField({
  field,
  label,
  description,
  ...props
}: FrameProps & InputProps & TextProps & { field: FieldWithValue<string> }) {
  return (
    <Frame field={field} label={label} description={description}>
      <TextInput field={field} describedBy={Boolean(description)} {...props} />
    </Frame>
  );
}

function NumberField({
  field,
  label,
  description,
  ...props
}: FrameProps & NumberInputProps & { field: FieldWithValue<number> }) {
  return (
    <Frame field={field} label={label} description={description}>
      <NumberInput field={field} describedBy={Boolean(description)} {...props} />
    </Frame>
  );
}

function CheckboxField({
  field,
  label,
  description,
  disabled,
  disabledWhy,
}: FrameProps & {
  field: FieldWithValue<boolean>;
  disabled?: boolean;
  disabledWhy?: string;
}) {
  const { id, name, onBlur, ...aria } = useControlProps(field, Boolean(description));
  return (
    <Frame field={field} label={label} description={description} orientation="horizontal">
      <Checkbox
        id={id}
        name={name}
        checked={field.value}
        onCheckedChange={(checked) => field.handleChange(checked === true)}
        onBlur={onBlur}
        disabled={disabled}
        disabledWhy={disabledWhy}
        {...aria}
      />
    </Frame>
  );
}

export interface RadioOption {
  value: string;
  label: ReactNode;
  description?: ReactNode;
}

function RadioField({
  field,
  label,
  description,
  options,
}: FrameProps & { field: FieldWithValue<string>; options: RadioOption[] }) {
  const { id, name, onBlur, ...aria } = useControlProps(field, Boolean(description));
  return (
    <FieldSet data-invalid={field.meta.isInvalid || undefined}>
      <FieldLegend variant="label">{label}</FieldLegend>
      {description && <FormDescription field={field}>{description}</FormDescription>}
      <RadioGroup
        name={name}
        value={field.value}
        onValueChange={(value) => field.handleChange(value as string)}
        onBlur={onBlur}
        className="gap-2"
        {...aria}
      >
        {options.map((option, i) => (
          <FieldRoot key={option.value} orientation="horizontal">
            <RadioGroupItem id={`${id}-${i}`} value={option.value} />
            <FieldContent>
              <FieldLabel htmlFor={`${id}-${i}`} className="font-normal">
                {option.label}
              </FieldLabel>
              {option.description && <FieldDescription>{option.description}</FieldDescription>}
            </FieldContent>
          </FieldRoot>
        ))}
      </RadioGroup>
      <FormError field={field} />
    </FieldSet>
  );
}

function Form({ className, children, ...props }: ComponentProps<"form">) {
  const form = useFormContext();
  return (
    <FormScope.Provider value={form.formId}>
      <form
        id={form.formId}
        noValidate
        className={cn("grid gap-4", className)}
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void form.handleSubmit();
        }}
        {...props}
      >
        {children}
      </form>
    </FormScope.Provider>
  );
}

function Submit({ children, ...props }: Omit<ComponentProps<typeof Button>, "type" | "form">) {
  const form = useFormContext();
  return (
    <form.Subscribe selector={(state) => state.isSubmitting}>
      {(submitting) => (
        <Button type="submit" form={form.formId} disabled={submitting} {...props}>
          {children}
        </Button>
      )}
    </form.Subscribe>
  );
}

function FormAlert() {
  const form = useFormContext();
  return (
    <form.Subscribe selector={(state) => state.errors}>
      {(errors) => {
        const own = errors.filter(
          (error) => !("path" in error && Array.isArray(error.path) && error.path.length),
        );
        return own.length ? <FieldError errors={own} /> : null;
      }}
    </form.Subscribe>
  );
}

const app = createFormHook({
  fieldComponents: {
    Field: fieldComponent.loose(FormField, "field"),
    Label: fieldComponent.loose(FormLabel, "field"),
    Description: fieldComponent.loose(FormDescription, "field"),
    Error: fieldComponent.loose(FormError, "field"),
    TextInput: fieldComponent.strict(TextInput, "field"),
    NumberInput: fieldComponent.strict(NumberInput, "field"),
    TextField: fieldComponent.strict(TextField, "field"),
    NumberField: fieldComponent.strict(NumberField, "field"),
    CheckboxField: fieldComponent.strict(CheckboxField, "field"),
    RadioField: fieldComponent.strict(RadioField, "field"),
  },
  formComponents: { Form, Submit, FormAlert },
  defaultFormOptions: { errorVisibility },
});

export const { useAppForm, useFormContext, appFormOptions } = app;

export function useFieldControlId(field: AnyFieldApi) {
  return useIds(field).id;
}
