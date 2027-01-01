import { describe, expect, test } from "vite-plus/test";
import { check, registerExtension } from "@sprocket/lang";
import { cloudBlocks } from "../src/cloud/blocks.ts";
import { createNetworking } from "../src/networking/extension.ts";
import { assetIdOf } from "../src/project/assets.ts";
import { projectLayers } from "../src/project/layers.ts";
import {
  allNodes,
  allScripts,
  isA,
  isPrefab,
  sceneInfo,
  type SceneNode,
} from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";
import { bundledArt } from "../src/project/templateArt.ts";
import { templateArt, templateFile } from "../src/project/templateAssets.ts";
import { TEMPLATES } from "../src/project/templates.ts";
import { templateSoundPath } from "../src/project/templateSounds.ts";

/** Every `asset:` id a project's nodes, scripts and settings name. */
const refsIn = (value: unknown) =>
  new Set([...JSON.stringify(value).matchAll(/asset:([\w-]+)/g)].map((m) => m[1]!));

// Multiplayer templates use both.
registerExtension(cloudBlocks);
registerExtension(
  createNetworking(() => {
    throw new Error("These tests stay offline.");
  }).extension,
);

describe.each(TEMPLATES.map((t) => [t.id, t] as const))("the %s template", (_, template) => {
  const project = { ...template.make(), type: template.type };

  test("its scripts have no problems", () => {
    const problems = allScripts(project).flatMap(({ scene, node, script }) =>
      check(script.program, sceneInfo(project, scene, node)).diagnostics.map(
        (e) => `${script.name}: ${e.message}`,
      ),
    );
    expect(problems.join("\n")).toBe("");
  });

  test("it has every asset it uses, uses every one it has, and the server has them all", () => {
    const { assets = [], ...rest } = project;
    const used = refsIn(rest);
    expect([...used].filter((id) => !assets.some((a) => a.id === id))).toEqual([]);
    expect(assets.filter((a) => !used.has(a.id)).map((a) => a.name)).toEqual([]);
    const served = (id: string) =>
      templateArt(id) ?? bundledArt(id) ?? templateFile(id) ?? templateSoundPath(id);
    expect(assets.filter((a) => !served(a.id)).map((a) => a.name)).toEqual([]);
    expect(assetIdOf(project.settings?.font) === undefined || project.settings?.font).toBeTruthy();
  });

  test("no two nodes in a scene share a name", () => {
    for (const scene of project.scenes) {
      const names = allNodes(scene.root).map((n) => n.name);
      expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    }
  });

  test("nothing see-through on a higher draw layer takes a menu's clicks", () => {
    const layers = projectLayers(project.settings);
    const covered: string[] = [];
    for (const scene of project.scenes) {
      const menus: [name: string, layer: number][] = [];
      let highest = -1;
      // A control inside a 2D node draws with it; any other is on the screen, over every layer.
      const walk = (node: SceneNode, layer?: number) => {
        if (isA(node.type, "Control")) {
          if (layer !== undefined) menus.push([node.name, layer]);
          return;
        }
        const own = isA(node.type, "Node2D")
          ? node.props.layer
            ? layers.indexOf(String(node.props.layer))
            : (layer ?? layers.indexOf("Default"))
          : layer;
        if (node.props.opacity === 0) highest = Math.max(highest, own ?? -1);
        for (const child of node.children) walk(child, own);
      };
      if (scene.root) walk(scene.root);
      for (const [name, layer] of menus) if (layer < highest) covered.push(`${scene.name} ${name}`);
    }
    expect(covered).toEqual([]);
  });

  test("every scene runs for three seconds with nothing going wrong", () => {
    const lines: string[] = [];
    for (const scene of project.scenes.filter((s) => !s.parent && !isPrefab(project, s))) {
      const session = new AppSession(project, {
        print: () => {},
        error: (node, _script, message) => lines.push(`${scene.name} ${node?.name}: ${message}`),
        info: (message) => lines.push(`${scene.name}: ${message}`),
      });
      session.run(scene.id);
      for (let i = 0; i < 180; i++) session.tick(1 / 60);
    }
    expect([...new Set(lines)]).toEqual([]);
  });
});
