import { RiCheckLine, RiErrorWarningLine, RiFileUploadLine } from "@remixicon/react";
import { useState } from "react";
import {
  createFileInputController,
  FileInput,
  FileInputDropzone,
} from "@sprocket/ui/chrome/file-input";
import { Alert, AlertDescription, AlertTitle } from "@sprocket/ui/chrome/alert";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@sprocket/ui/chrome/dialog";
import { FieldGroup, FieldLegend, FieldSet } from "@sprocket/ui/chrome/field";
import { useAppForm } from "@sprocket/ui/form";
import { leaveOnPurpose } from "../editor/projects/onPurpose.ts";
import { isDesktop } from "../desktop/platform.ts";
import { saveFile } from "../ui/saveFile.ts";
import {
  exportSettingsRequest,
  importSettingsFile,
  importSettingsRequest,
  importStep,
  type ImportStep,
} from "./settingsTransferDialogs.ts";
import {
  applyImport,
  exportSettings,
  settingsSections,
  type AppliedSection,
  type ImportPlan,
} from "./sections.ts";

export function SettingsTransferDialogs() {
  const exporting = exportSettingsRequest.useValue();
  const importing = importSettingsRequest.useValue();
  const step = importStep.useValue();
  const setStep = importStep.set;
  return (
    <>
      <Dialog open={exporting} onOpenChange={exportSettingsRequest.set}>
        <DialogContent className="sm:max-w-md">
          <ExportForm />
        </DialogContent>
      </Dialog>
      <Dialog
        open={importing}
        onOpenChange={(next, details) => {
          if (!next && details.reason === "escape-key" && step.kind === "choose") {
            details.cancel();
            setStep({ kind: "pick" });
            return;
          }
          importSettingsRequest.set(next);
        }}
        onOpenChangeComplete={(opened) => {
          if (!opened) setStep({ kind: "pick" });
        }}
      >
        <DialogContent className="sm:max-w-md">
          <ImportFlow step={step} setStep={setStep} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function ExportForm() {
  const [available] = useState(() =>
    settingsSections().map((section) => ({ section, empty: section.read() === null })),
  );
  const form = useAppForm({
    defaultValues: Object.fromEntries(
      available.map(({ section, empty }) => [section.id, !empty]),
    ) as Record<string, boolean>,
    onSubmit: async ({ value }) => {
      const ids = available.filter(({ section, empty }) => !empty && value[section.id]);
      const file = exportSettings(ids.map(({ section }) => section.id));
      const date = new Date().toISOString().slice(0, 10);
      const saved = await saveFile({
        name: `sprocket-settings-${date}.json`,
        contents: `${JSON.stringify(file, null, 2)}\n`,
        mime: "application/json",
        extension: "json",
        kind: "Settings file",
      });
      if (saved) exportSettingsRequest.set(false);
    },
  });
  return (
    <form.AppForm>
      <form.Form>
        <DialogHeader>
          <DialogTitle>Export Settings</DialogTitle>
          <DialogDescription>
            Saves your settings to a file you can import in another browser. Projects aren't
            included.
          </DialogDescription>
        </DialogHeader>
        <FieldSet>
          <FieldLegend variant="label">Include</FieldLegend>
          <FieldGroup className="gap-3">
            {available.map(({ section, empty }) => (
              <form.Field key={section.id} name={section.id}>
                {(field) => (
                  <field.CheckboxField
                    label={section.label}
                    description={`${section.description}${empty ? " (nothing to export)" : ""}`}
                    disabled={empty}
                  />
                )}
              </form.Field>
            ))}
          </FieldGroup>
        </FieldSet>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <form.Subscribe selector={(state) => Object.values(state.values).some(Boolean)}>
            {(any) => <form.Submit disabled={!any}>Export</form.Submit>}
          </form.Subscribe>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
}

function ImportFlow({ step, setStep }: { step: ImportStep; setStep: (step: ImportStep) => void }) {
  if (step.kind === "choose")
    return (
      <ImportForm
        name={step.name}
        plan={step.plan}
        onBack={() => setStep({ kind: "pick" })}
        onDone={(results) => setStep({ kind: "done", results })}
      />
    );
  if (step.kind === "done") return <ImportSummary results={step.results} />;
  return <PickFile error={step.error} />;
}

function PickFile({ error }: { error?: string }) {
  const [files] = useState(createFileInputController);
  const choose = async () => {
    if (!isDesktop()) return files.open();
    const { open } = await import("@tauri-apps/plugin-dialog");
    const path = await open({
      filters: [{ name: "Settings file", extensions: ["json"] }],
      multiple: false,
      directory: false,
    });
    if (!path) return;
    const { readFile } = await import("@tauri-apps/plugin-fs");
    const bytes = await readFile(path);
    await importSettingsFile({
      name: path.split(/[\\/]/).pop() ?? path,
      text: async () => new TextDecoder().decode(bytes),
    });
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>Import Settings</DialogTitle>
        <DialogDescription>
          Import a <code>.json</code> settings file to quickly customize Sprocket. Then, choose
          which settings to apply in the next step.
        </DialogDescription>
      </DialogHeader>
      {error && (
        <Alert variant="destructive">
          <RiErrorWarningLine />
          <AlertTitle>Couldn't read the file</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <FileInput
        controller={files}
        accept=".json,application/json"
        value={[]}
        onValueChange={([file]) => file && void importSettingsFile(file)}
      >
        <FileInputDropzone>
          <Button type="button" variant="outline" onClick={() => void choose()}>
            <RiFileUploadLine /> Choose File…
          </Button>
          or drop it here
        </FileInputDropzone>
      </FileInput>
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
      </DialogFooter>
    </>
  );
}

function ImportForm({
  name,
  plan,
  onBack,
  onDone,
}: {
  name: string;
  plan: ImportPlan;
  onBack: () => void;
  onDone: (results: AppliedSection[]) => void;
}) {
  const form = useAppForm({
    defaultValues: Object.fromEntries(plan.entries.map((e) => [e.section.id, true])) as Record<
      string,
      boolean
    >,
    onSubmit: ({ value }) =>
      onDone(
        applyImport(
          plan,
          plan.entries.map((e) => e.section.id).filter((id) => value[id]),
        ),
      ),
  });
  return (
    <form.AppForm>
      <form.Form>
        <DialogHeader>
          <DialogTitle>Import Settings</DialogTitle>
          <DialogDescription className="truncate">From {name}</DialogDescription>
        </DialogHeader>
        <FieldSet>
          <FieldLegend variant="label">Apply</FieldLegend>
          <FieldGroup className="gap-3">
            {plan.entries.map(({ section, summary }) => (
              <form.Field key={section.id} name={section.id}>
                {(field) => <field.CheckboxField label={section.label} description={summary} />}
              </form.Field>
            ))}
          </FieldGroup>
        </FieldSet>
        {plan.skipped.length > 0 && (
          <p className="text-xs text-muted-fg">
            Skipped (unknown or invalid): {plan.skipped.join(", ")}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onBack}>
            Back
          </Button>
          <form.Subscribe selector={(state) => Object.values(state.values).some(Boolean)}>
            {(any) => <form.Submit disabled={!any}>Import</form.Submit>}
          </form.Subscribe>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
}

function ImportSummary({ results }: { results: AppliedSection[] }) {
  const reload = results.some((r) => r.reload);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Settings Imported</DialogTitle>
        {reload && (
          <DialogDescription>Some layouts take effect after you reload Sprocket.</DialogDescription>
        )}
      </DialogHeader>
      <ul className="grid gap-2 text-sm">
        {results.map((r) => (
          <li key={r.label} className="flex items-start gap-2">
            {r.failed ? (
              <RiErrorWarningLine className="mt-0.5 size-4 shrink-0 text-destructive" />
            ) : (
              <RiCheckLine className="mt-0.5 size-4 shrink-0 text-muted-fg" />
            )}
            <span>
              <span className="font-medium">{r.label}</span>
              <span className="text-muted-fg"> - {r.summary}</span>
            </span>
          </li>
        ))}
      </ul>
      <DialogFooter>
        {reload ? (
          <>
            <DialogClose render={<Button type="button" variant="outline" />}>Later</DialogClose>
            <Button type="button" onClick={() => leaveOnPurpose(() => location.reload())}>
              Reload
            </Button>
          </>
        ) : (
          <DialogClose render={<Button type="button" />}>Done</DialogClose>
        )}
      </DialogFooter>
    </>
  );
}
