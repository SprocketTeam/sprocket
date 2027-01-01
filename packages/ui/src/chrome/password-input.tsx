import { RiEyeLine, RiEyeOffLine } from "@remixicon/react";
import {
  PasswordInput as PasswordInputPrimitive,
  PasswordInputControl,
  PasswordInputToggle,
} from "@ui-sdk/react/password-input";
import type * as React from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "@sprocket/ui/chrome/button";
import { Hint } from "@sprocket/ui/chrome/hint";
import { fieldBox, fieldFocus } from "@sprocket/ui/lib/field";

type RootProps = React.ComponentProps<typeof PasswordInputPrimitive>;

/** A password, with a button that shows it. `id`, `autoFocus`, and `aria-*` go to its real input. */
function PasswordInput({
  className,
  id,
  autoFocus,
  placeholder,
  autoComplete = "current-password",
  name = autoComplete,
  "aria-label": label,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  ...props
}: Omit<RootProps, "children" | "className"> &
  Pick<React.ComponentProps<"input">, "placeholder"> & { className?: string }) {
  return (
    <PasswordInputPrimitive
      className={cn(
        fieldBox,
        fieldFocus,
        "flex w-full min-w-0 items-center text-xs/relaxed data-disabled:opacity-50",
        className,
      )}
      name={name}
      autoComplete={autoComplete}
      {...props}
    >
      <PasswordInputControl
        id={id}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label={label}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        autoCapitalize="none"
        spellCheck={false}
        data-field-control=""
        className="h-full min-w-0 flex-1 bg-transparent px-2 text-[length:inherit] outline-none placeholder:text-muted-fg"
      />
      <Hint label="Show password">
        <PasswordInputToggle
          aria-label="Show password"
          className="mr-0.5"
          render={<Button variant="ghost" size="icon-sm" />}
        >
          {({ visible }) => (visible ? <RiEyeOffLine /> : <RiEyeLine />)}
        </PasswordInputToggle>
      </Hint>
    </PasswordInputPrimitive>
  );
}

export { PasswordInput };
