import { describe, expect, test } from "vite-plus/test";
import {
  commandAllowed,
  extensionAllowed,
  isProjectExtension,
  menuAllowed,
  mergeFeatures,
  panelAllowed,
  parseFeatures,
  parseWorkspaceOptions,
  qualifyFeatures,
  trustedWorkspace,
  validateManifest,
  withGrants,
  defineExtension,
} from "../src/index.ts";

const manifest = (workspaces: unknown[], permissions = ["workspaces", "panels"]) => ({
  id: "test.views",
  name: "Views",
  version: "1.0.0",
  publisher: "Test",
  description: "",
  permissions,
  contributes: { workspaces },
});

describe("contributed workspaces", () => {
  test("a manifest adds workspaces behind the workspaces permission", () => {
    const result = validateManifest(
      manifest([
        {
          id: "pixel",
          title: "Pixel Art",
          icon: "palette",
          layout: { preset: "game", side: ["palette", "inspector"] },
          panels: ["scene", "game", "palette"],
          hideCommands: ["git"],
          locked: true,
          junk: 1,
        },
      ]),
    );
    expect(result.ok && result.value.contributes.workspaces).toEqual([
      {
        id: "pixel",
        title: "Pixel Art",
        icon: "palette",
        layout: { preset: "game", side: ["palette", "inspector"] },
        panels: ["scene", "game", "palette"],
        hideCommands: ["git"],
        locked: true,
      },
    ]);
    const without = validateManifest(manifest([{ id: "pixel", title: "Pixel Art" }], ["panels"]));
    expect(without.ok).toBe(false);
  });

  test("a workspace needs an id and a title", () => {
    expect(validateManifest(manifest([{ title: "No id" }])).ok).toBe(false);
    expect(validateManifest(manifest([{ id: "x" }])).ok).toBe(false);
  });

  test("they're left out until the permission is granted", () => {
    const result = validateManifest(manifest([{ id: "pixel", title: "Pixel Art" }]));
    if (!result.ok) throw new Error(result.error);
    const extension = defineExtension({ ...result.value, behaviors: {} });
    expect(withGrants(extension, ["panels"]).contributes.workspaces).toBeUndefined();
    expect(withGrants(extension, ["workspaces"]).contributes.workspaces).toHaveLength(1);
  });

  test("bare panel names are the extension's own", () => {
    const qualified = qualifyFeatures(
      { panels: ["scene", "palette", "other.ext/list"], layout: { side: ["palette"] } },
      "test.views",
    );
    expect(qualified.panels).toEqual(["scene", "test.views/palette", "other.ext/list"]);
    expect(qualified.layout?.side).toEqual(["test.views/palette"]);
  });
});

describe("trust", () => {
  const unverified = {};
  const trusted = { trusted: true };
  const builtIn = { builtIn: true };

  test("an unverified extension can't lock or force a workspace", () => {
    const { workspace, problems } = trustedWorkspace(unverified, {
      title: "Lesson",
      locked: true,
      force: true,
      panels: ["scene"],
    });
    expect(workspace).toEqual({ title: "Lesson", panels: ["scene"] });
    expect(problems).toHaveLength(2);
  });

  test("built-in and trusted extensions keep lock and force", () => {
    for (const extension of [trusted, builtIn]) {
      const { workspace, problems } = trustedWorkspace(extension, { locked: true, force: true });
      expect(workspace).toEqual({ locked: true, force: true });
      expect(problems).toEqual([]);
    }
  });
});

describe("workspace.open", () => {
  const options = { id: "intro", title: "Intro", project: { nodes: [] } };

  test("takes a workspace inline or by id", () => {
    expect(
      parseWorkspaceOptions({
        ...options,
        workspace: { title: "Intro", panels: ["scene"], force: true, locked: true, bad: 1 },
      })?.workspace,
    ).toEqual({ title: "Intro", panels: ["scene"], force: true, locked: true });
    expect(parseWorkspaceOptions({ ...options, workspace: "pixel" })?.workspace).toBe("pixel");
    expect(parseWorkspaceOptions({ ...options, workspace: "../x" })?.workspace).toBeUndefined();
  });
});

describe("features", () => {
  test("parsing keeps only what it can read", () => {
    expect(
      parseFeatures({
        views: { output: false, sideViews: ["explorer", "nope"], junk: true },
        panels: ["scene", 3, "bad name!"],
        menus: ["File", ""],
        settings: { "editor.splitViews": true, nope: 1, "a.b": { x: 1 } },
        extensions: ["sprocket.cloud", "Bad"],
      }),
    ).toEqual({
      views: { output: false, sideViews: ["explorer"] },
      panels: ["scene"],
      menus: ["File"],
      settings: { "editor.splitViews": true },
      extensions: ["sprocket.cloud"],
    });
  });

  test("keeping open editors is on, off, or not said", () => {
    expect(parseFeatures({ keepOpenEditors: true })).toEqual({ keepOpenEditors: true });
    expect(parseFeatures({ keepOpenEditors: "yes" })).toEqual({});
    expect(mergeFeatures({ keepOpenEditors: true }, {})).toEqual({ keepOpenEditors: true });
    expect(mergeFeatures({ keepOpenEditors: true }, { keepOpenEditors: false })).toEqual({
      keepOpenEditors: false,
    });
  });

  test("a project extension only adds blocks and variable kinds", () => {
    const block = { opcode: "x" } as never;
    expect(isProjectExtension({ contributes: { blocks: [block] } })).toBe(true);
    expect(isProjectExtension({ contributes: { blocks: [block], panels: [] } })).toBe(true);
    expect(
      isProjectExtension({ contributes: { blocks: [block], commands: [{ id: "a", title: "A" }] } }),
    ).toBe(false);
    expect(isProjectExtension({ contributes: {} })).toBe(false);
  });

  test("anything left out is allowed", () => {
    expect(panelAllowed({}, "mixer")).toBe(true);
    expect(menuAllowed({}, "File")).toBe(true);
    expect(commandAllowed({}, "git.commit")).toBe(true);
    expect(extensionAllowed({}, "sprocket.cloud")).toBe(true);
  });

  test("lists narrow what's allowed", () => {
    const features = {
      panels: ["scene", "game"],
      menus: ["file"],
      hideCommands: ["git", "file.new"],
      extensions: [],
    };
    expect(panelAllowed(features, "mixer")).toBe(false);
    expect(panelAllowed(features, "game")).toBe(true);
    expect(menuAllowed(features, "File")).toBe(true);
    expect(menuAllowed(features, "Edit")).toBe(false);
    expect(commandAllowed(features, "git.commit")).toBe(false);
    expect(commandAllowed(features, "github.open")).toBe(true);
    expect(commandAllowed(features, "file.new")).toBe(false);
    expect(commandAllowed(features, "file.open")).toBe(true);
    expect(commandAllowed({ hideCommands: ["ext:sprocket.cloud"] }, "ext:sprocket.cloud:go")).toBe(
      false,
    );
    expect(extensionAllowed(features, "sprocket.cloud")).toBe(false);
    expect(extensionAllowed(features, "sprocket.academy", "sprocket.academy")).toBe(true);
  });

  test("merging keeps only what both allow", () => {
    expect(
      mergeFeatures(
        {
          views: { output: false, sideViews: ["explorer", "search"] },
          panels: ["scene", "game", "output"],
          hideCommands: ["git"],
          settings: { "editor.splitViews": true },
        },
        {
          views: { html: false, sideViews: ["explorer"] },
          panels: ["scene", "inspector"],
          hideCommands: ["file.new"],
          blocks: ["event"],
          settings: { "editor.splitViews": false },
        },
      ),
    ).toEqual({
      views: { output: false, html: false, sideViews: ["explorer"] },
      panels: ["scene"],
      hideCommands: ["git", "file.new"],
      blocks: ["event"],
      settings: { "editor.splitViews": false },
    });
  });
});
