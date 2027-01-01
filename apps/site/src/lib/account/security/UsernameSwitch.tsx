import { Label } from "@sprocket/ui/chrome/label";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Switch } from "@sprocket/ui/chrome/switch";
import { useRouter } from "@tanstack/react-router";
import { useId, useState } from "react";
import { errorOf } from "../client.ts";
import { setUsernameSignIn } from "../usernameSignIn.ts";

/** A child has no email, so for them it's always on. */
export function UsernameSwitch({
  on,
  child,
  hasPassword,
  offBy,
}: {
  on: boolean;
  child: boolean;
  hasPassword: boolean;
  /** The organization that turned it off for its people. */
  offBy: string | null;
}) {
  const id = useId();
  const router = useRouter();
  /** Shown while it saves. */
  const [picked, setPicked] = useState<boolean>();
  const [problem, setProblem] = useState<string>();

  async function pick(next: boolean) {
    setPicked(next);
    setProblem(undefined);
    try {
      await setUsernameSignIn({ data: next });
      await router.invalidate();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't save. Try again."));
    }
    setPicked(undefined);
  }

  const why = child
    ? "Your account has no email to sign in with"
    : offBy
      ? `${offBy} doesn't allow signing in with a username`
      : hasPassword
        ? undefined
        : "Needs a password. Add one above first";

  return (
    <div className="grid gap-1 p-4 text-sm">
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor={id} className="text-sm">
          Sign in with my username
        </Label>
        <Switch
          id={id}
          checked={child || (!offBy && (picked ?? on))}
          disabled={picked !== undefined}
          disabledWhy={on && !offBy && !child ? undefined : why}
          onCheckedChange={(next) => void pick(next)}
        />
      </div>
      {why && <p className="text-muted-fg">{why}</p>}
      <FieldError className="text-sm">{problem}</FieldError>
    </div>
  );
}
