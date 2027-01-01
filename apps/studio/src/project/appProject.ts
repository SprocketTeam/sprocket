import { mainFile, PROJECT_TYPES, sceneWord, prefabWord, type Project } from "./model.ts";

export const isAppProject = (project: Project) => project.type === "app";

/** An app runs on its own as you build it, without Run; a sandbox's main file still waits for Run. */
export const runsLive = (project: Project) =>
  PROJECT_TYPES[project.type].runsLive && !mainFile(project);

/** What the preview panel is called: App or Game. */
export const previewTitle = (project: Project) => PROJECT_TYPES[project.type].preview;

/** "page" in an app, "scene" in a game, for UI text that isn't about one scene. */
export const projectSceneWord = (project: Project, options?: Parameters<typeof sceneWord>[1]) =>
  sceneWord(PROJECT_TYPES[project.type].scene, options);

/** "component" in an app, "prefab" otherwise, the way apps say page for scene (ADR 0024). */
export const projectPrefabWord = (project: Project, options?: Parameters<typeof prefabWord>[1]) =>
  prefabWord(isAppProject(project), options);
