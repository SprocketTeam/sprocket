import { Field, FieldDescription, FieldLabel } from "@sprocket/ui/chrome/field";
import type { ReactNode } from "react";

/** A label over a control, which has the id `htmlFor`. */
export function LabeledField({
  label,
  htmlFor,
  description,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  description?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Field className={className}>
      <FieldLabel htmlFor={htmlFor}>{label}</FieldLabel>
      {children}
      {description && <FieldDescription>{description}</FieldDescription>}
    </Field>
  );
}
