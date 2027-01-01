import { describe, expect, test } from "vite-plus/test";
import { check } from "@sprocket/lang";
import { appWords } from "../src/blocks/descriptions.ts";
import { eventLabel } from "../src/blocks/eventLabel.ts";
import { completionsAt, rank } from "../src/blocks/completion.ts";
import { isAppProject, previewTitle, runsLive } from "../src/project/appProject.ts";
import { sceneInfo } from "../src/project/model.ts";
import { crewScript } from "../src/project/sample.ts";
import { TEMPLATES } from "../src/project/templates.ts";

describe("app projects", () => {
  test.each(TEMPLATES.map((t) => [t.id, t] as const))("%s has its template's type", (_, t) => {
    const project = t.make();
    expect(project.type).toBe(t.type);
    expect(previewTitle(project)).toBe(t.type === "app" ? "App" : "Game");
    // The Empty App is a sandbox: its main file waits for Run.
    expect(runsLive(project)).toBe(t.type === "app" && t.id !== "empty");
  });

  test.each(TEMPLATES.map((t) => [t.id, t] as const))("%s marks block text for apps", (_, t) => {
    const project = t.make();
    const info = sceneInfo(project, project.scenes[0]);
    expect(info.app === true).toBe(isAppProject(project));
  });

  test("block text says page and subpage in an app only", () => {
    expect(appWords("switch to subscene", true)).toBe("switch to subpage");
    expect(appWords("Show the next subscene of this scene", true)).toBe(
      "Show the next subpage of this page",
    );
    expect(appWords("switch to subscene", false)).toBe("switch to subscene");
    const program = crewScript();
    const labels = (app: boolean, query: string) =>
      rank(
        completionsAt(
          program,
          check(program),
          { kind: "top" },
          {
            nodes: {},
            scenes: ["Home"],
            pages: ["Home"],
            ...(app && { app }),
          },
        ),
        query,
        [],
      ).map((c) => c.label);
    expect(labels(true, "change")).toContain("change page to Home");
    expect(labels(true, "subpage")).toEqual(
      expect.arrayContaining(["next subpage", "switch to subpage ()"]),
    );
    expect(labels(false, "open")).toContain("open page Home");
    expect(labels(false, "subscene")).toEqual(
      expect.arrayContaining(["next subscene", "switch to subscene ()"]),
    );
  });
});

test("an event's name says subpage in an app", () => {
  expect(eventLabel({ kind: "subsceneStarted" }, true)).toBe("when subpage starts");
  expect(eventLabel({ kind: "subsceneStarted" })).toBe("when subscene starts");
});
