import { FieldError } from "@sprocket/ui/chrome/field";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { Textarea } from "@sprocket/ui/chrome/textarea";
import { useRouter } from "@tanstack/react-router";
import { useId, useState } from "react";
import { LabeledField } from "#lib/ui/LabeledField.tsx";
import { callAccount, errorOf } from "../client.ts";
import { appProblem, MAX_APP_NAME } from "./rules.ts";

export function AppForm({
  clientId,
  name: startName = "",
  project: startProject = "",
  redirects: startRedirects = [],
  onDone,
}: {
  /** Changes this app instead of making one. */
  clientId?: string;
  name?: string;
  project?: string;
  redirects?: string[];
  onDone: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState(startName);
  const [project, setProject] = useState(startProject);
  const [addresses, setAddresses] = useState(startRedirects.join("\n"));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function save() {
    const details = { name, redirects: addresses.split("\n") };
    const made = { ...details, project: project.trim() };
    const wrong = appProblem(clientId ? details : made);
    setProblem(wrong);
    if (wrong) return;
    setBusy(true);
    try {
      if (clientId) await callAccount("/apps/update", { ...details, clientId });
      else await callAccount("/apps/create", made);
      await router.invalidate();
      onDone();
    } catch (error) {
      setProblem(errorOf(error, "Couldn't save the app."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="grid gap-3 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <LabeledField label="Name" htmlFor={`${id}-name`}>
          <Input
            id={`${id}-name`}
            className="h-8 text-sm"
            autoComplete="off"
            maxLength={MAX_APP_NAME}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </LabeledField>
        {!clientId && (
          <LabeledField
            label="Project ID"
            htmlFor={`${id}-project`}
            description="Copy it from the project's settings in Sprocket Studio. You can't change it later."
          >
            <Input
              id={`${id}-project`}
              className="h-8 font-mono text-sm"
              autoComplete="off"
              spellCheck={false}
              value={project}
              onChange={(event) => setProject(event.target.value)}
            />
          </LabeledField>
        )}
      </div>
      <LabeledField
        label="Web addresses"
        htmlFor={`${id}-addresses`}
        description="The full address of the page people open, one on each line."
      >
        <Textarea
          id={`${id}-addresses`}
          rows={3}
          className="font-mono text-sm"
          placeholder="https://example.com/tasks/"
          spellCheck={false}
          value={addresses}
          onChange={(event) => setAddresses(event.target.value)}
        />
      </LabeledField>
      <FieldError className="text-sm">{problem}</FieldError>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {clientId ? "Save" : "Create App"}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
