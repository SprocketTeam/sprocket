import { Input } from "@sprocket/ui/chrome/input";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { CodeInput } from "#lib/ui/CodeInput.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { Card } from "../Card.tsx";
import { authClient, problemOf } from "../client.ts";
import type { Flow } from "./flow.ts";
import { LinkButton, StepForm } from "./StepForm.tsx";

/** Two-factor sign-in: a code from the authenticator app, or a backup code. */
export function CodeStep({ flow, backup }: { flow: Flow; backup: boolean }) {
  const { fields, set, go, done } = flow;
  const { trustDevice } = fields;

  const submit = async () => {
    const code = fields.code.trim();
    if (!code) return "Enter a code.";
    const { error } = backup
      ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice })
      : await authClient.twoFactor.verifyTotp({ code, trustDevice });
    if (error) return problemOf(error, "Couldn't sign in.");
    done();
  };

  const swap = () => {
    set({ code: "" });
    go(backup ? "code" : "backupCode");
  };

  return (
    <Card
      title={backup ? "Enter a Backup Code" : "Enter Your Code"}
      description={
        backup
          ? "Each backup code works once."
          : "Open your authenticator app to see the code for Sprocket."
      }
    >
      <StepForm
        submit="Sign In"
        busy={flow.busy}
        problem={flow.problem}
        onSubmit={() => void flow.run(submit)}
        other={
          <LinkButton onClick={swap}>
            {backup ? "Use the authenticator app" : "Use a backup code"}
          </LinkButton>
        }
      >
        <LabeledField label={backup ? "Backup code" : "Code"} htmlFor="two-factor-code">
          {backup ? (
            <Input
              id="two-factor-code"
              name="backup-code"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              className="h-8 text-sm"
              value={fields.code}
              onChange={(event) => set({ code: event.target.value })}
            />
          ) : (
            <CodeInput
              id="two-factor-code"
              autoFocus
              value={fields.code}
              onChange={(code) => set({ code })}
            />
          )}
        </LabeledField>
        <LabeledCheckbox
          label="Trust this device for 30 days"
          checked={trustDevice}
          onChange={(checked) => set({ trustDevice: checked })}
        />
      </StepForm>
    </Card>
  );
}
