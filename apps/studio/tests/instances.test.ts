import { b, SELF, types } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { attach, lifted } from "./project.ts";
import { expandTree, syncInstances, wouldLoop } from "../src/project/instances.ts";
import {
  addModifier,
  createNode,
  defaultsFor,
  PROJECT_SETTINGS,
  SCENE_SETTINGS,
  type Project,
  type Scene,
  type SceneNode,
} from "../src/project/model.ts";
import { AppSession } from "../src/project/session.ts";

const scene = (id: string, root: SceneNode): Scene => ({
  id,
  name: root.name,
  root,
  settings: defaultsFor(SCENE_SETTINGS["2d"]),
});

const placed = (id: string, name: string, from: string, x: number): SceneNode => ({
  id,
  type: "Sprite",
  name,
  props: { x, y: 100 },
  instance: from,
  overrides: ["x", "y"],
  children: [],
});

// A Star scene (a sprite with a Glow inside and a script) placed twice in a Level.
function project(): Project {
  const star = addModifier(createNode("Sprite", "Star"), "Collider");
  star.props = { ...star.props, image: "asset:star", size: 20 };
  const glow = createNode("Shape2D", "Glow");
  star.children = [glow];
  attach(star, {
    id: "star-script",
    name: "Star",
    program: b.program({
      scripts: [
        b.on("Star", "touched", { other: types.text }, [
          b.setProp("Glow", "visible", b.bool(false)),
          b.setProp(SELF, "position.y", b.num(-100)),
        ]),
      ],
    }),
  });
  const player = addModifier(createNode("Sprite", "Player"), "Collider");
  player.props = { ...player.props, x: 0, y: 300, size: 20 };
  const level = createNode("Group2D", "Level");
  level.children = [player, placed("a", "Star", "star", 100), placed("b", "Star2", "star", 300)];
  return lifted({
    name: "Game",
    scenes: [scene("level", level), scene("star", star)],
    main: "level",
    settings: defaultsFor(PROJECT_SETTINGS),
  });
}

describe("placed scenes", () => {
  test("an instance follows its scene's root, except the props set on it", () => {
    const p = project();
    const synced = syncInstances(p);
    const star2 = synced.scenes[0]!.root!.children[2]!;
    expect(star2.props.image).toBe("asset:star");
    expect(star2.props.x).toBe(300);
    const changed = syncInstances({
      ...synced,
      scenes: synced.scenes.map((s) =>
        s.id === "star"
          ? { ...s, root: { ...s.root!, props: { ...s.root!.props, x: 5, size: 40 } } }
          : s,
      ),
    });
    const after = changed.scenes[0]!.root!.children[2]!;
    expect(after.props.size).toBe(40);
    expect(after.props.x).toBe(300);
  });

  test("expanding copies the scene's tree under each instance with ids of their own", () => {
    const p = syncInstances(project());
    const { root, placed } = expandTree(p, p.scenes[0]!.root);
    const [, star, star2] = root!.children;
    expect(star!.id).toBe("a");
    expect(star!.children[0]!.name).toBe("Glow");
    expect(star2!.children[0]!.id).toMatch(/^b\//);
    expect(placed.get(star2!.children[0]!.id)?.scope).toBe("b");
    expect(star!.scripts).toEqual(["star-script"]);
  });

  test("a scene can't be placed inside itself, even through another", () => {
    const p = project();
    const [level, star] = p.scenes as [Scene, Scene];
    expect(wouldLoop(p, star, level)).toBe(true);
    expect(wouldLoop(p, star, star)).toBe(true);
    expect(wouldLoop(p, level, star)).toBe(false);
  });

  test("script variables set on a scene's root reach its copies, and a copy's values win", () => {
    const p = project();
    const star = p.scenes[1]!.root!;
    star.fields = { "star-script": { points: 5, color: "gold" } };
    const root = p.scenes[0]!.root!;
    const copy = root.children.find((c) => c.id === "b")!;
    copy.fields = { "star-script": { points: 9 } };
    const { children } = expandTree(p, root).root!;
    const fields = (id: string) => children.find((c) => c.id === id)!.fields!["star-script"];
    expect(fields("a")).toEqual({ points: 5, color: "gold" });
    expect(fields("b")).toEqual({ points: 9, color: "gold" });
  });

  test("each instance runs its scene's script on its own nodes", () => {
    const lines: string[] = [];
    const session = new AppSession(syncInstances(project()), {
      print: (_n, _s, text) => lines.push(text),
      error: (_n, _s, message) => lines.push(`error: ${message}`),
      info: (message) => lines.push(`info: ${message}`),
    });
    expect(session.run()).toBe(true);
    const player = session.idOf("Player")!;
    session.setProp(player, "x", 300);
    session.setProp(player, "y", 100);
    session.tick(1 / 60);
    expect(session.prop("b", "y")).toBe(-100);
    expect(session.prop("a", "y")).toBe(100);
    expect(session.prop("b/" + glowId(session), "visible")).toBe(false);
    expect(session.prop("a/" + glowId(session), "visible")).not.toBe(false);
    expect(lines).toEqual([]);
  });
});

const glowId = (session: AppSession) =>
  (session as unknown as { project: Project }).project.scenes[1]!.root!.children[0]!.id;
