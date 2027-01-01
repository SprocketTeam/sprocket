import { PasswordInput } from "@sprocket/ui/chrome/password-input";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { Card } from "../Card.tsx";
import { onlyPassword, validEmail, type Flow } from "./flow.ts";
import { passwordSignIn } from "./passwordSignIn.ts";
import { LinkButton, StepForm } from "./StepForm.tsx";

export function PasswordStep({ flow }: { flow: Flow }) {
  const { data, fields, set, go, done } = flow;
  const { email, password } = fields;
  const username = !validEmail(email);

  const submit = async () => {
    if (!password) return "Enter your password.";
    const answer = await passwordSignIn(email, password);
    if ("problem" in answer) return answer.problem;
    if (answer.code) return go("code");
    done();
  };

  return (
    <Card title={data.confirm ? "Confirm It's You" : "Welcome back"} description={email.trim()}>
      <StepForm
        submit="Sign In"
        busy={flow.busy}
        problem={flow.problem}
        onSubmit={() => void flow.run(submit)}
        other={<LinkButton onClick={() => go("forgot")}>Forgot password?</LinkButton>}
        after={
          <>
            {!(data.confirm && onlyPassword(data.confirm)) && (
              <div className="flex justify-start">
                <LinkButton onClick={() => go(data.confirm ? "confirm" : "email")}>
                  {data.confirm ? "Use another method" : "Use another account"}
                </LinkButton>
              </div>
            )}
            {username && data.childAccounts && (
              <p className="text-xs text-muted-fg">
                If a parent or guardian allowed your account and you forgot the password, they can
                set a new one from their email.
              </p>
            )}
          </>
        }
      >
        <input hidden readOnly name="email" autoComplete="username" value={email} />
        <LabeledField label="Password" htmlFor="password">
          <PasswordInput
            id="password"
            autoComplete="current-password"
            autoFocus
            className="h-8 text-sm"
            value={password}
            onValueChange={(value) => set({ password: value })}
          />
        </LabeledField>
      </StepForm>
    </Card>
  );
}
