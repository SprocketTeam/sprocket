import * as Blockly from "blockly/core";
import { b, types, type SceneInfo } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { registerBlocks, setEditorHooks } from "../src/blocks/definitions.ts";
import { switchesFor } from "../src/blocks/switching.ts";

registerBlocks();

function tween(type: string) {
  const workspace = new Blockly.Workspace();
  const block = Blockly.serialization.blocks.append(
    {
      type,
      fields: { NODE: "Hero", PROP: "x", EASE: "linear" },
      inputs: { TO: { block: { type: "sp_number", fields: { NUM: 5 } } } },
    },
    workspace,
  ) as Blockly.BlockSvg;
  return { workspace, block };
}

describe("tween switching", () => {
  test("a tween offers its and-wait form and back", () => {
    const { block } = tween("sp_tween");
    expect(switchesFor(block).map((s) => [s.label, s.type])).toEqual([
      ["tween … secs and wait", "sp_tween_wait"],
    ]);
    const wait = tween("sp_tween_wait").block;
    expect(switchesFor(wait).map((s) => s.type)).toEqual(["sp_tween"]);
  });
});

describe("what a block can change to", () => {
  const on = (state: Blockly.serialization.blocks.State) =>
    switchesFor(
      Blockly.serialization.blocks.append(state, new Blockly.Workspace()) as Blockly.BlockSvg,
    ).map((s) => s.type);

  test("an event offers only the one that's like it", () => {
    expect(on({ type: "sp_when_started" })).toEqual(["sp_when_subscene_starts"]);
    expect(on({ type: "sp_when_key" })).toEqual([]);
    expect(on({ type: "sp_when_frame" })).toEqual([]);
  });

  test("nothing repeats a block's own dropdown", () => {
    expect(on({ type: "sp_binary" })).toEqual([]);
    expect(on({ type: "sp_boolean" })).toEqual([]);
  });
});

describe("sounds, scenes, and prefabs", () => {
  const scene: SceneInfo = {
    self: "Hero",
    game: true,
    scenes: ["Main"],
    prefabs: ["Enemy"],
    spawnValues: { Enemy: { width: types.number, angry: types.boolean } },
    nodes: { Hero: { type: "Group2D", props: {}, signals: {}, methods: ["clear"] } },
  };
  const labels = (state: Blockly.serialization.blocks.State, info = scene) => {
    const workspace = new Blockly.Workspace();
    const program = b.program({});
    setEditorHooks(workspace, {
      fillSlot: () => {},
      openDropdown: () => {},
      program: () => program,
      scene: () => info,
    });
    return switchesFor(
      Blockly.serialization.blocks.append(state, workspace) as Blockly.BlockSvg,
    ).map((s) => s.label);
  };
  const at = (x: object, y: object = { shadow: { type: "sp_number" } }) => ({
    type: "sp_spawn",
    fields: { SCENE: "Enemy" },
    inputs: { X: x, Y: y },
  });
  const zero = { shadow: { type: "sp_number", fields: { NUM: 0 } } };

  test("a sound block offers the other two", () => {
    expect(labels({ type: "sp_start_sound" })).toEqual([
      "play sound ( ) until done",
      "stop sound ( )",
    ]);
    expect(labels({ type: "sp_play_sound" })).toEqual(["start sound ( )", "stop sound ( )"]);
  });

  test("a scene change offers its transition and back", () => {
    expect(labels({ type: "sp_change_scene" })).toEqual([
      "change scene to ( ) with ( ) transition",
    ]);
    expect(labels({ type: "sp_change_scene_with" })).toEqual(["change scene to ( )"]);
  });

  test("a spawn offers each of the prefab's variables, and going in a node", () => {
    expect(labels(at(zero))).toEqual([
      "spawn prefab ( ) at x: ( ) y: ( ) width: ( )",
      "spawn prefab ( ) at x: ( ) y: ( ) angry: ( )",
      "spawn prefab ( ) in ( )",
    ]);
    expect(labels({ ...at(zero), extraState: { values: ["width"] } })).toEqual([
      "spawn prefab ( ) at x: ( ) y: ( )",
      "spawn prefab ( ) at x: ( ) y: ( ) width: ( ) angry: ( )",
      "spawn prefab ( ) in ( ) width: ( )",
    ]);
  });

  test("a spawn stays at its point when a block is in it, or no node can hold it", () => {
    const random = { block: { type: "sp_call", extraState: { name: "random", arity: 2 } } };
    const inside = "spawn prefab ( ) in ( )";
    expect(labels(at(random))).not.toContain(inside);
    expect(labels(at(zero), { ...scene, nodes: {} })).not.toContain(inside);
  });
});
