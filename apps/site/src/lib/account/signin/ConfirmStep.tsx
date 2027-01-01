import { RiBuildingLine, RiFingerprintLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Card } from "../Card.tsx";
import { PROVIDERS } from "../providers.ts";
import { noWay, type Flow } from "./flow.ts";
import { organizationSignIn, socialSignIn } from "./otherSites.ts";
import { LinkButton } from "./StepForm.tsx";

/** For someone who's signed in: only the ways that their account has. */
export function ConfirmStep({
  flow,
  passkeys,
  onPasskey,
}: {
  flow: Flow;
  /** Whether this browser can use them. */
  passkeys: boolean;
  onPasskey: () => Promise<string | void>;
}) {
  const { data, fields, busy, problem, run, go } = flow;
  const ways = data.confirm!;
  return (
    <Card title="Confirm It's You" description="Sign in again to continue.">
      <div className="grid gap-2">
        {ways.providers.map((provider) => {
          const { name, Icon } = PROVIDERS[provider];
          return (
            <Button
              key={provider}
              variant="outline"
              size="lg"
              disabled={busy}
              onClick={() => void run(() => socialSignIn(provider))}
            >
              <Icon /> Continue with {name}
            </Button>
          );
        })}
        {ways.organization && (
          <Button
            variant="outline"
            size="lg"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                if (!(await organizationSignIn(fields.email)))
                  return "Couldn't sign in with your organization.";
              })
            }
          >
            <RiBuildingLine /> Continue with Your Organization
          </Button>
        )}
        {ways.passkeys && (
          <Button
            variant="outline"
            size="lg"
            disabled={busy || !passkeys}
            disabledWhy={passkeys ? undefined : "This browser can't use passkeys"}
            onClick={() => void run(onPasskey)}
          >
            <RiFingerprintLine /> Use Passkey
          </Button>
        )}
      </div>
      {problem && <FieldError className="text-sm">{problem}</FieldError>}
      {ways.password && (
        <div>
          <LinkButton onClick={() => go("password")}>Use password</LinkButton>
        </div>
      )}
      {/* Someone whose organization closed can still set one. */}
      {noWay(ways) && (
        <div>
          <LinkButton onClick={() => go("forgot")}>Forgot password?</LinkButton>
        </div>
      )}
    </Card>
  );
}
