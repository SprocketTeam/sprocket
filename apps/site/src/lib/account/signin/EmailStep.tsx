import { RiFingerprintLine } from "@remixicon/react";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { Card } from "../Card.tsx";
import { lookUpEmail } from "../client.ts";
import { accountName } from "@sprocket/course";
import { UserAvatar } from "#lib/ui/UserAvatar.tsx";
import { switchTo } from "../switching.ts";
import { PROVIDERS } from "../providers.ts";
import { usernameProblem } from "../username.ts";
import { ageStep, validEmail, type Flow } from "./flow.ts";
import { organizationSignIn, socialSignIn } from "./otherSites.ts";
import { LinkButton, StepForm } from "./StepForm.tsx";

export function EmailStep({
  flow,
  passkeys,
  onPasskey,
}: {
  flow: Flow;
  passkeys: boolean;
  onPasskey: () => Promise<string | void>;
}) {
  const { data, fields, set, age, go, run } = flow;
  const toSignUp = ageStep(age, data.childAccounts);

  const submit = async () => {
    const typed = fields.email.trim();
    if (!validEmail(typed)) {
      if (usernameProblem(typed)) return "Enter an email or username.";
      // Every username gets a password step, so nobody learns which ones there are.
      return go("password");
    }
    const found = await lookUpEmail(typed);
    if (found.password) return go("password");
    if (data.organizations && (await organizationSignIn(typed))) return;
    if (found.exists)
      return data.providers.length
        ? "This email has no password. Use Google, GitHub, or a passkey."
        : "This email has no password. Use a passkey.";
    go(toSignUp);
  };

  return (
    <Card
      title={data.adding ? "Add Account" : "Sign In"}
      description={data.adding ? undefined : `Sign in to ${data.to}`}
    >
      {data.providers.length + data.kept.length > 0 && (
        <>
          <div className="grid gap-2">
            {data.kept.map((account) => (
              <Button
                key={account.id}
                variant="outline"
                size="lg"
                disabled={flow.busy}
                onClick={() =>
                  void run(async () => {
                    await switchTo({ data: account.id });
                    flow.done();
                  })
                }
              >
                <UserAvatar name={accountName(account)} image={account.image} className="size-5" />
                <span className="truncate">Continue as {accountName(account)}</span>
              </Button>
            ))}
            {data.providers.map((provider) => {
              const { name, Icon } = PROVIDERS[provider];
              return (
                <Button
                  key={provider}
                  variant="outline"
                  size="lg"
                  onClick={() => void run(() => socialSignIn(provider))}
                >
                  <Icon /> Continue with {name}
                </Button>
              );
            })}
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-fg">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>
        </>
      )}
      <StepForm
        submit="Continue"
        busy={flow.busy}
        problem={flow.problem}
        onSubmit={() => void run(submit)}
        other={data.adding && <LinkButton onClick={flow.done}>Cancel</LinkButton>}
        beside={
          passkeys && (
            <Button
              variant="secondary"
              size="icon-lg"
              aria-label="Use Passkey"
              tooltip="Use Passkey"
              disabled={flow.busy}
              onClick={() => void run(onPasskey)}
            >
              <RiFingerprintLine />
            </Button>
          )
        }
        after={
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <LinkButton onClick={() => go(toSignUp)}>Create an account</LinkButton>
            <LinkButton onClick={() => go("forgot")}>Forgot password?</LinkButton>
          </div>
        }
      >
        <LabeledField label="Email or username" htmlFor="email">
          <Input
            id="email"
            name="email"
            autoComplete="username webauthn"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            className="h-8 text-sm"
            value={fields.email}
            onChange={(event) => set({ email: event.target.value })}
          />
        </LabeledField>
      </StepForm>
    </Card>
  );
}
