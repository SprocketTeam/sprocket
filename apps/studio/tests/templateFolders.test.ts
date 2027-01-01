import { describe, expect, test } from "vite-plus/test";
import { isPrefab } from "../src/project/model.ts";
import { TEMPLATES } from "../src/project/templates.ts";

describe("template folders", () => {
  test.each(TEMPLATES.map((t) => [t.id, t] as const))(
    "%s keeps scenes in Scenes (Pages in an app) and script files in Scripts",
    (_, template) => {
      const project = template.make();
      const named = (name: string) => project.folders?.find((f) => f.name === name)?.id;
      const scenes = template.type === "app" ? "Pages" : "Scenes";
      for (const scene of project.scenes) {
        if (scene.parent) continue;
        if (isPrefab(project, scene))
          expect(scene.folder, scene.name).toBe(
            named(template.type === "app" ? "Components" : "Prefabs"),
          );
        else expect(scene.folder, scene.name).toBe(named(scenes));
      }
      for (const file of project.files ?? []) expect(file.folder, file.name).toBe(named("Scripts"));
      const ids = new Set(project.folders?.map((f) => f.id));
      for (const f of project.folders ?? []) if (f.parent) expect(ids.has(f.parent)).toBe(true);
    },
  );

  test("the Platformer's Menu and Game are in Scenes, with Pictures and Sounds folders", () => {
    const project = TEMPLATES.find((t) => t.id === "platformer")!.make();
    const scenes = project.folders!.find((f) => f.name === "Scenes")!;
    for (const name of ["Menu", "Game"])
      expect(project.scenes.find((s) => s.name === name)!.folder).toBe(scenes.id);
    expect(project.folders!.some((f) => f.name === "Pictures")).toBe(true);
    expect(project.folders!.some((f) => f.name === "Sounds")).toBe(true);
  });
});
