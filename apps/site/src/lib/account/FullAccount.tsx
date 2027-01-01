import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { callAccount, errorOf } from "./client.ts";
import { Section } from "./Section.tsx";

/** Only for someone who can switch now. Before that nothing mentions it, or it would invite a new account with a made-up age. */
export function FullAccount() {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  function close() {
    setEditing(false);
    setName("");
    setProblem(undefined);
  }

  async function save() {
    if (!name.trim()) return setProblem("Enter a name.");
    setProblem(undefined);
    setBusy(true);
    try {
      await callAccount("/full-account", { name: name.trim() });
      await router.invalidate();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't switch to a full account."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      id="full-account"
      title="Full account"
      description="A full account has a name. Your username and projects stay."
    >
      {editing ? (
        <form
          className="grid gap-3 rounded-xl bg-card p-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <LabeledField label="Name" htmlFor="full-account-name">
            <Input
              id="full-account-name"
              autoComplete="nickname"
              maxLength={80}
              className="h-8 text-sm"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </LabeledField>
          <FieldError className="text-sm">{problem}</FieldError>
          <div className="flex gap-2">
            <Button type="submit" size="lg" variant="outline" disabled={busy}>
              Switch
            </Button>
            <Button size="lg" variant="ghost" onClick={close}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button
          size="lg"
          variant="outline"
          className="justify-self-start"
          onClick={() => setEditing(true)}
        >
          Switch to a Full Account
        </Button>
      )}
    </Section>
  );
}
