import { useState } from "react";
import { RiSettingsLine } from "@remixicon/react";
import { Input } from "@sprocket/ui/chrome/input";
import { ValueInput } from "@sprocket/ui/value-input";
import {
  mainScene,
  PROJECT_SETTINGS,
  runnableScenes,
  settingsOf,
  type PropSpec,
} from "../../../project/model.ts";
import { RUNTIME_SETTINGS } from "../../../project/runtimeSettings.ts";
import { APP_DETAILS } from "../../../project/appDetails.ts";
import { parseBus, scriptsOnBus, soundsOnBus } from "../../../project/buses.ts";
import { projectSceneWord } from "../../../project/appProject.ts";
import { store, useStudio } from "../../../project/store.ts";
import { Field } from "./Field.tsx";
import { ArrayPage } from "./ArrayPage.tsx";
import { OpenArrayPage } from "./arrayPage.ts";
import { asItems, isListKind } from "./arrayPage.ts";
import { AppIdSection } from "./AppIdSection.tsx";
import { Section } from "./Section.tsx";
import { SettingField } from "./SettingFields.tsx";

const DETAILS: PropSpec[] = [...APP_DETAILS, ...RUNTIME_SETTINGS];
const DETAIL_SECTIONS = ["App details", "App window", "Advanced"].map(
  (title) => [title, DETAILS.filter((prop) => prop.section === title)] as const,
);

// Sounds and scripts using a removed bus move to Master, so that's worth asking about.
function removeBusAsk(item: string) {
  const { name } = parseBus(item);
  const { project } = store.state;
  const sounds = soundsOnBus(project).get(name) ?? 0;
  const scripts = scriptsOnBus(project, name);
  if (!sounds && !scripts) return undefined;
  const uses = [
    sounds && `${sounds === 1 ? "1 sound plays" : `${sounds} sounds play`} through it`,
    scripts && `${scripts === 1 ? "1 script block names" : `${scripts} script blocks name`} it`,
  ].filter(Boolean);
  return {
    title: `Remove ${name}?`,
    description: `${uses.join(" and ")}. They'll use Master instead.`,
  };
}

export function ProjectInspector() {
  const project = useStudio((s) => s.project);
  const settings = settingsOf(PROJECT_SETTINGS, project.settings);
  const main = mainScene(project);
  const [page, setPage] = useState<string | null>(null);
  const paged = PROJECT_SETTINGS.find((p) => p.name === page && isListKind(p.kind));
  if (paged)
    return (
      <ArrayPage
        owner={project.name}
        type="Project"
        prop={paged.name}
        kind={paged.kind}
        items={asItems(settings[paged.name])}
        set={(items) => store.setProjectSetting(paged.name, items)}
        onBack={() => setPage(null)}
        confirmRemove={paged.name === "buses" ? removeBusAsk : undefined}
      />
    );
  return (
    <OpenArrayPage value={setPage}>
      <div className="flex size-full flex-col text-sm">
        <header className="flex shrink-0 items-start gap-2 border-b px-3 py-2">
          <RiSettingsLine aria-hidden className="size-3.5 shrink-0 text-muted-fg" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{project.name}</div>
            <div className="text-xs text-muted-fg">Project settings</div>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-auto">
          <Section title="Settings">
            <Field label="name" doc="The project's name.">
              {(id) => (
                <Input
                  key={project.name}
                  id={id}
                  defaultValue={project.name}
                  placeholder={project.name}
                  onBlur={(e) =>
                    e.currentTarget.value.trim()
                      ? store.renameProject(e.currentTarget.value)
                      : (e.currentTarget.value = project.name)
                  }
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  className="w-full"
                />
              )}
            </Field>
            {project.scenes.length > 0 && (
              <Field
                label="mainScene"
                doc={`The ${projectSceneWord(project)} that shows first when the project runs.`}
              >
                {(id) => (
                  <ValueInput
                    id={id}
                    value={main?.name ?? ""}
                    options={runnableScenes(project).map((s) => s.name)}
                    inputClassName="font-sans"
                    onCommit={(name) => {
                      const found = project.scenes.find((s) => s.name === name);
                      if (found) store.setMainScene(found.id);
                    }}
                  />
                )}
              </Field>
            )}
            {PROJECT_SETTINGS.map((prop) => (
              <SettingField
                key={prop.name}
                prop={prop}
                value={settings[prop.name]}
                set={(v) => store.setProjectSetting(prop.name, v)}
              />
            ))}
          </Section>
          {DETAIL_SECTIONS.map(([title, props]) => (
            <Section key={title} title={title} defaultOpen={title !== "Advanced"}>
              {props.map((prop) => (
                <SettingField
                  key={prop.name}
                  prop={prop}
                  value={settings[prop.name]}
                  set={(v) => store.setProjectSetting(prop.name, v)}
                />
              ))}
            </Section>
          ))}
          <AppIdSection project={project} />
        </div>
      </div>
    </OpenArrayPage>
  );
}
