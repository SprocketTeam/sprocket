import { PasswordInput } from "@sprocket/ui/chrome/password-input";
import { Input } from "@sprocket/ui/chrome/input";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { Card } from "../Card.tsx";
import { authClient } from "../client.ts";
import { MAX_USERNAME, tidyUsername, usernameProblem } from "../username.ts";
import { welcome } from "./otherSites.ts";
import { validEmail, type Flow } from "./flow.ts";
import { LinkButton, StepForm } from "./StepForm.tsx";
import { TermsLinks } from "./TermsLinks.tsx";

export function SignUpStep({ flow }: { flow: Flow }) {
  const { fields, set } = flow;
  const { name, username, email, password } = fields;
  // Their account has a username and no name (ADR 0074).
  const teen = flow.age === "teen";

  const submit = async () => {
    if (!teen && !name.trim()) return "Enter a name.";
    const wrong = usernameProblem(username);
    if (wrong) return wrong;
    if (!validEmail(email)) return "Enter an email address.";
    if (password.length < 8) return "Use at least 8 characters for the password.";
    const { error } = await authClient.signUp.email({
      name: teen ? "" : name.trim(),
      username: tidyUsername(username),
      email: email.trim(),
      password,
    });
    if (error) return error.message ?? "Couldn't make the account.";
    welcome();
  };

  return (
    <Card title="Create Account" description={`Create an account to ${flow.data.to}`}>
      <StepForm
        submit="Create Account"
        busy={flow.busy}
        problem={flow.problem}
        onSubmit={() => void flow.run(submit)}
        other={<LinkButton onClick={() => flow.go("email")}>I have an account</LinkButton>}
      >
        {!teen && (
          <LabeledField label="Name" htmlFor="name">
            <Input
              id="name"
              name="nickname"
              autoComplete="nickname"
              autoFocus
              className="h-8 text-sm"
              value={name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </LabeledField>
        )}
        <LabeledField
          label="Username"
          htmlFor="username"
          description="Other players can see it, so don't use your real name."
        >
          <Input
            id="username"
            name="handle"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={MAX_USERNAME}
            className="h-8 text-sm"
            value={username}
            onChange={(event) => set({ username: event.target.value })}
          />
        </LabeledField>
        <LabeledField label="Email" htmlFor="signup-email">
          <Input
            id="signup-email"
            name="email"
            type="email"
            autoComplete="email"
            className="h-8 text-sm"
            value={email}
            onChange={(event) => set({ email: event.target.value })}
          />
        </LabeledField>
        <LabeledField label="Password" htmlFor="new-password">
          <PasswordInput
            id="new-password"
            autoComplete="new-password"
            className="h-8 text-sm"
            value={password}
            onValueChange={(value) => set({ password: value })}
          />
        </LabeledField>
        <p className="text-xs text-muted-fg">
          By creating an account, you agree to the <TermsLinks guidelines />.
        </p>
      </StepForm>
    </Card>
  );
}
