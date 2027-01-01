import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import type { ReactNode } from "react";

export function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <Button variant="link" size="lg" className="px-0" onClick={onClick}>
      {children}
    </Button>
  );
}

/** A step's fields, with another way to go on the left and its button on the right. What went wrong is under them. */
export function StepForm({
  submit,
  busy,
  problem,
  onSubmit,
  other,
  beside,
  after,
  children,
}: {
  submit: string;
  busy: boolean;
  problem?: string;
  onSubmit: () => void;
  other?: ReactNode;
  /** Goes just before the button. */
  beside?: ReactNode;
  after?: ReactNode;
  children: ReactNode;
}) {
  return (
    <form
      className="grid gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {children}
      <div className="flex items-center justify-between">
        {other || <span />}
        <div className="flex gap-2">
          {beside}
          <Button type="submit" size="lg" disabled={busy}>
            {submit}
          </Button>
        </div>
      </div>
      {problem && <FieldError className="text-sm">{problem}</FieldError>}
      {after}
    </form>
  );
}
