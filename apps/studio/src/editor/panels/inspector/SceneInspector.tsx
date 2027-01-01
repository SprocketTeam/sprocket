import { Badge } from "@sprocket/ui/chrome/badge";
import { Checkbox } from "@sprocket/ui/chrome/checkbox";
import {
  isMainScene,
  isPrefab,
  propShown,
  sceneKind,
  sceneWord,
  settingsOf,
  SCENE_SETTINGS,
  TRANSITION_OPTIONS,
  type Scene,
} from "../../../project/model.ts";
import { projectPrefabWord } from "../../../project/appProject.ts";
import { store, useStudio } from "../../../project/store.ts";
import { SceneIcon } from "../../scene/NodeIcon.tsx";
import { Field } from "./Field.tsx";
import { Section } from "./Section.tsx";
import { SettingField } from "./SettingFields.tsx";
import { SceneNameInput } from "./NameInputs.tsx";
import { TransitionField } from "./TransitionField.tsx";

export function SceneInspector({ scene }: { scene: Scene }) {
  const type = sceneKind(scene);
  const isMain = useStudio((s) => isMainScene(s.project, scene.id));
  const prefab = useStudio((s) => isPrefab(s.project, scene));
  const prefabLabel = useStudio((s) => projectPrefabWord(s.project));
  const sceneLabel = sceneWord(type);
  const settings = settingsOf(SCENE_SETTINGS[type], scene.settings);
  return (
    <div className="flex size-full flex-col text-sm">
      <header className="flex shrink-0 items-start gap-2 border-b px-3 py-2">
        <SceneIcon type={type} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium">{scene.name}</span>
            {isMain && (
              <Badge variant="secondary" className="h-4 px-1">
                Main
              </Badge>
            )}
          </div>
          <div className="text-xs text-muted-fg">{sceneWord(type, { capital: true })}</div>
          <div className="text-xs text-muted-fg/80">
            {type === "2d"
              ? `Its root draws on the game screen, like a level. Only one ${sceneLabel} shows at a time.`
              : `Its root lays out a page of controls, like Home. Only one ${sceneLabel} shows at a time.`}
          </div>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">
        <Section title="Settings">
          <Field label="name" doc={`How scripts go to this ${sceneLabel}.`}>
            {(id) => <SceneNameInput key={scene.id + scene.name} id={id} scene={scene} />}
          </Field>
          {SCENE_SETTINGS[type]
            .filter((prop) => propShown(prop, settings) && !TRANSITION_OPTIONS.has(prop.name))
            .map((prop) =>
              prop.name === "transition" ? (
                <TransitionField
                  key={prop.name}
                  doc={prop.doc}
                  read={(name) => settings[name]}
                  set={(values) =>
                    store.together(() => {
                      for (const [name, v] of Object.entries(values))
                        store.setSceneSetting(scene.id, name, v);
                    })
                  }
                />
              ) : (
                <SettingField
                  key={prop.name}
                  prop={prop}
                  value={settings[prop.name]}
                  set={(v) => store.setSceneSetting(scene.id, prop.name, v)}
                />
              ),
            )}
          <Field label="main" doc={`The ${sceneLabel} that shows first when the project runs.`}>
            {(id) => (
              <Checkbox
                id={id}
                checked={isMain}
                disabled={isMain}
                disabledWhy={
                  isMain
                    ? `Already the main ${sceneLabel}.`
                    : prefab
                      ? `A ${prefabLabel} can't be the main ${sceneLabel}.`
                      : undefined
                }
                onCheckedChange={(c) => c === true && store.setMainScene(scene.id)}
              />
            )}
          </Field>
          <Field
            label={prefabLabel}
            doc={`Made to be placed in other ${sceneWord(type, { plural: true })}, not run on its own. Every placed copy follows its changes.`}
          >
            {(id) => (
              <Checkbox
                id={id}
                checked={prefab}
                disabledWhy={
                  isMain ? `The main ${sceneLabel} can't be a ${prefabLabel}.` : undefined
                }
                onCheckedChange={(c) => store.setPrefab(scene.id, c === true)}
              />
            )}
          </Field>
        </Section>
      </div>
    </div>
  );
}
