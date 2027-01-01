import { PasswordInput } from "@sprocket/ui/chrome/password-input";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { callAccount, errorOf } from "./client.ts";
import { Section } from "./Section.tsx";

export function TeenAccount() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function save() {
    setProblem(undefined);
    setBusy(true);
    try {
      await callAccount("/child/teen-account", { email, password });
      await router.invalidate();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't switch your account."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      id="teen-account"
      title="You're 13"
      description="Add your own email to share projects. Your username, projects, and progress stay, and your parent's link stops working."
    >
      <form
        className="grid gap-3 rounded-xl bg-card p-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <LabeledField label="Your email" htmlFor="teen-email">
          <Input
            id="teen-email"
            type="email"
            autoComplete="email"
            className="h-8 text-sm"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </LabeledField>
        <LabeledField label="Password" htmlFor="teen-password">
          <PasswordInput
            id="teen-password"
            autoComplete="current-password"
            className="h-8 text-sm"
            value={password}
            onValueChange={(value) => setPassword(value)}
          />
        </LabeledField>
        <FieldError className="text-sm">{problem}</FieldError>
        <div>
          <Button type="submit" size="lg" variant="outline" disabled={busy}>
            Switch Account
          </Button>
        </div>
      </form>
    </Section>
  );
}
