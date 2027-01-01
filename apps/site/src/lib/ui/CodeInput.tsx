import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@sprocket/ui/chrome/input-otp";

const SLOT = "text-sm tabular-nums";

/** A code of six digits, from an email or an authenticator app. It's one real field. */
export function CodeInput({
  id,
  value,
  onChange,
  autoFocus,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <InputOTP
      id={id}
      name="code"
      autoFocus={autoFocus}
      value={value}
      onValueChange={(next) => onChange(next)}
    >
      <InputOTPGroup>
        <InputOTPSlot index={0} className={SLOT} />
        <InputOTPSlot index={1} className={SLOT} />
        <InputOTPSlot index={2} className={SLOT} />
      </InputOTPGroup>
      <InputOTPSeparator />
      <InputOTPGroup>
        <InputOTPSlot index={3} className={SLOT} />
        <InputOTPSlot index={4} className={SLOT} />
        <InputOTPSlot index={5} className={SLOT} />
      </InputOTPGroup>
    </InputOTP>
  );
}
