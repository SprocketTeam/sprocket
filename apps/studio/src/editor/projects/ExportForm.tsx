import {
  RiCloudLine,
  RiComputerLine,
  RiErrorWarningLine,
  RiFileCodeLine,
  RiGamepadLine,
  RiGlobalLine,
  RiLoader4Line,
  type RemixiconComponentType,
} from "@remixicon/react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "@sprocket/ui/chrome/button";
import { DialogFooter } from "@sprocket/ui/chrome/dialog";
import { Field, FieldGroup, FieldLabel } from "@sprocket/ui/chrome/field";
import { Input } from "@sprocket/ui/chrome/input";
import { Switch } from "@sprocket/ui/chrome/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { CLOUD_KIND } from "../../cloud/blocks.ts";
import { catalogEntry, useCatalog } from "../../extensions/installed.ts";
import { keptKinds } from "../../extensions/variables.ts";
import { ALL_DETAILS, appDetails } from "../../project/appDetails.ts";
import { PLATFORMS, readChoices, type PlatformId } from "../../project/export/platforms.ts";
import { exportProblems, type ExportProblem } from "../../project/export/problems.ts";
import { suggestedIdentifier } from "../../project/export/tauri.ts";
import { embedSize } from "../../project/export/website.ts";
import type { Project } from "../../project/model.ts";
import { store, useStudio } from "../../project/store.ts";
import { DocsLink } from "../../ui/DocsLink.tsx";
import { PropInput } from "../panels/inspector/PropInput.tsx";
import { openProjectSettings } from "../shell/commands.ts";
import { showProblems, useProblems } from "../shell/problems.ts";
import { exportedApp, exporting, exportProject, exportRequest } from "./exportAction.ts";

const ICONS: Record<PlatformId, RemixiconComponentType> = {
  html: RiFileCodeLine,
  website: RiGlobalLine,
  itch: RiGamepadLine,
  app: RiComputerLine,
  void: RiCloudLine,
};

const close = () => exportRequest.set(false);

const outsideExtensions = (project: Project) =>
  (project.extensions ?? []).flatMap((id) => {
    const found = catalogEntry(id)?.extension;
    return found?.builtIn ? [] : [found?.name ?? id];
  });

export default function ExportForm() {
  const project = useStudio((s) => s.project);
  const scripts = useProblems().length;
  const busy = exporting.useValue();
  const [choices, setChoices] = useState(() => readChoices(project.export));
  const [failed, setFailed] = useState("");
  useCatalog();

  // Kept however the dialog closes, so a trip to Project Settings doesn't lose them.
  const latest = useRef(choices);
  useEffect(() => {
    latest.current = choices;
  }, [choices]);
  useEffect(
    () => () => {
      const saved = readChoices(store.state.project.export);
      if (JSON.stringify(saved) !== JSON.stringify(latest.current))
        store.setExportChoices(latest.current);
    },
    [],
  );

  const change = (next: Partial<typeof choices>) => {
    setFailed("");
    setChoices((now) => ({ ...now, ...next }));
  };
  const details = appDetails(project);
  const problems = exportProblems({
    project,
    details,
    choices,
    scripts,
    extensions: outsideExtensions(project),
    cloud: keptKinds(project).has(CLOUD_KIND),
    signIn: !!exportedApp(project),
  });
  const blocked = problems.some((p) => p.level === "error");

  const run = async () => {
    setFailed("");
    try {
      if (await exportProject(choices)) close();
    } catch (error) {
      setFailed(error instanceof Error ? error.message : String(error));
    }
  };

  const { width, height } = embedSize(project);
  return (
    <div className="flex min-h-0 flex-col gap-4">
      <Tabs
        orientation="vertical"
        value={choices.platform}
        onValueChange={(platform) => change({ platform: platform as PlatformId })}
        className="min-h-0 flex-1 flex-col gap-4 sm:min-h-80 sm:flex-row"
      >
        <TabsList
          variant="line"
          aria-label="Platform"
          className="w-full p-0 sm:w-52 [&_[data-slot=tabs-indicator]]:hidden"
        >
          {PLATFORMS.map(({ id, name, result }) => {
            const Icon = ICONS[id];
            return (
              <TabsTrigger
                key={id}
                value={id}
                disabled={busy}
                className="h-auto gap-2 px-2 text-left hover:bg-accent/50 data-[selected]:bg-accent!"
              >
                <Icon />
                <span className="grid">
                  <span>{name}</span>
                  <span className="font-normal text-muted-fg">{result}</span>
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>
        <TabsContent value={choices.platform} className="min-w-0 overflow-auto p-0.5">
          <FieldGroup className="gap-3">
            <Detail name="appName" label="App name" placeholder={project.name} />
            <Detail name="icon" label="Icon" />
            {choices.platform === "html" && (
              <Toggle
                label="Smaller file"
                checked={choices.packed}
                onChange={(packed) => change({ packed })}
              />
            )}
            {choices.platform === "website" && (
              <>
                <Toggle
                  label="Installable and offline"
                  checked={choices.installable}
                  onChange={(installable) => change({ installable })}
                />
                <Detail name="sharePicture" label="Share picture" />
                <Field>
                  <FieldLabel htmlFor="export-address">Web address</FieldLabel>
                  <Input
                    id="export-address"
                    type="url"
                    value={choices.address}
                    placeholder="https://example.com/game/"
                    onChange={(e) => change({ address: e.target.value })}
                  />
                </Field>
              </>
            )}
            {choices.platform === "itch" && (
              <p>
                Upload the file to itch.io, set <b>Kind of project</b> to HTML, and turn on{" "}
                <b>This file will be played in the browser</b>. Set the viewport dimensions to{" "}
                <b className="select-text">
                  {width} × {height}
                </b>
                .
              </p>
            )}
            {choices.platform === "app" && (
              <>
                <Detail
                  name="identifier"
                  label="App identifier"
                  placeholder={suggestedIdentifier(details)}
                />
                <Detail name="version" label="Version" />
                <p>
                  This is a project, not a finished app. Building it needs Rust on your computer, or
                  a GitHub account to build it there. The apps aren't signed, so computers warn
                  people who open them.
                </p>
              </>
            )}
            {choices.platform === "void" && (
              <p>
                This is a project, not a finished website. Running it needs{" "}
                <a
                  href="https://viteplus.dev/guide/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link"
                >
                  Vite+
                </a>
                , and putting it online needs a Cloudflare account. When people sign in with
                Sprocket, it keeps their cloud variables in its own database.
              </p>
            )}
          </FieldGroup>
        </TabsContent>
      </Tabs>
      {(problems.length > 0 || failed) && (
        <ul aria-label="Problems" className="grid max-h-40 gap-1 overflow-auto border-t pt-3">
          {failed && <Problem problem={{ level: "error", text: failed }} />}
          {problems.map((problem) => (
            <Problem key={problem.text} problem={problem} />
          ))}
        </ul>
      )}
      <DialogFooter>
        <DocsLink page="studio-tools/exporting" className="mr-auto self-center">
          Docs
        </DocsLink>
        <Button variant="outline" disabled={busy} onClick={close}>
          Cancel
        </Button>
        <Button
          disabled={busy}
          disabledWhy={blocked ? "Fix the problems above first" : undefined}
          onClick={() => void run()}
        >
          {busy && <RiLoader4Line data-icon="inline-start" className="animate-spin" />}
          {busy ? "Exporting…" : "Export"}
        </Button>
      </DialogFooter>
    </div>
  );
}

/** One of the project's details, kept with the project like in Project Settings. */
function Detail({
  name,
  label,
  placeholder,
}: {
  name: string;
  label: string;
  placeholder?: string;
}) {
  const id = useId();
  const prop = ALL_DETAILS.find((p) => p.name === name)!;
  const value = useStudio((s) => s.project.settings[name]) ?? prop.default;
  const set = (next: typeof value) => store.setProjectSetting(name, next);
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {placeholder === undefined ? (
        <PropInput id={id} prop={prop} value={value} set={set} />
      ) : (
        <Input
          id={id}
          value={String(value)}
          placeholder={placeholder}
          onChange={(e) => set(e.target.value)}
        />
      )}
    </Field>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <Field orientation="horizontal">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </Field>
  );
}

const FIXES = {
  problems: { label: "Show Problems", run: () => showProblems() },
  settings: { label: "Project Settings", run: () => openProjectSettings() },
};

function Problem({ problem: { level, text, fix } }: { problem: ExportProblem }) {
  return (
    <li className="flex min-h-6 items-center gap-2" role={level === "error" ? "alert" : undefined}>
      <RiErrorWarningLine
        aria-label={level === "error" ? "Error" : "Warning"}
        className={cn("size-3.5 shrink-0", level === "error" ? "text-destructive" : "text-warning")}
      />
      <span className="min-w-0 flex-1">{text}</span>
      {fix && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            close();
            FIXES[fix].run();
          }}
        >
          {FIXES[fix].label}
        </Button>
      )}
    </li>
  );
}
