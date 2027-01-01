import { PasswordInput } from "@sprocket/ui/chrome/password-input";
import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { BirthMonth } from "#lib/account/BirthMonth.tsx";
import { bornIn, callAccount, errorOf } from "#lib/account/client.ts";
import { Section } from "#lib/account/Section.tsx";
import { TermsLinks } from "#lib/account/signin/TermsLinks.tsx";
import { MAX_USERNAME, tidyUsername, usernameProblem } from "#lib/account/username.ts";
import { LabeledCheckbox } from "#lib/ui/LabeledCheckbox.tsx";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { ChildNotice } from "./ChildNotice.tsx";

export function AddChild({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [born, setBorn] = useState({ month: "", year: "" });
  const [isParent, setIsParent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function add() {
    const when = bornIn(born.month, born.year);
    const wrong =
      usernameProblem(username) ??
      (when ? undefined : "Enter the month and year they were born.") ??
      (isParent ? undefined : "Confirm that you're their parent or guardian.");
    setProblem(wrong);
    if (wrong || !when) return;
    setBusy(true);
    try {
      const { id } = await callAccount<{ id: string }>("/children/add", {
        username: tidyUsername(username),
        password,
        ...when,
        isParent,
      });
      await router.invalidate();
      await navigate({ to: "/dashboard/children/$id", params: { id } });
    } catch (error) {
      setProblem(errorOf(error, "Couldn't make the account."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Add a child">
      <form
        className="grid gap-4 rounded-xl bg-card p-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <LabeledField
            label="Username"
            htmlFor="child-username"
            description="Don't use their real name."
          >
            <Input
              id="child-username"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={MAX_USERNAME}
              autoFocus
              className="h-8 text-sm"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </LabeledField>
          <LabeledField label="Password" htmlFor="child-password">
            <PasswordInput
              id="child-password"
              autoComplete="new-password"
              className="h-8 text-sm"
              value={password}
              onValueChange={(value) => setPassword(value)}
            />
          </LabeledField>
        </div>
        <fieldset className="grid max-w-xs gap-2">
          <legend className="mb-2 text-sm font-medium">When were they born?</legend>
          <BirthMonth
            month={born.month}
            year={born.year}
            onChange={(change) => setBorn((now) => ({ ...now, ...change }))}
          />
        </fieldset>
        <div className="grid gap-3 border-t pt-4 text-sm">
          <ChildNotice />
          <p className="text-muted-fg">
            You can delete the account at any time. Read the <TermsLinks />.
          </p>
        </div>
        <LabeledCheckbox
          label="I'm their parent or guardian, and I allow this account"
          checked={isParent}
          onChange={setIsParent}
        />
        <FieldError className="text-sm">{problem}</FieldError>
        <div className="flex gap-2">
          <Button type="submit" size="lg" disabled={busy}>
            Create Account
          </Button>
          <Button size="lg" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Section>
  );
}
