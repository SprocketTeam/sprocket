import { b, printTypeScript, type Program } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import {
  busLevels,
  busOutputs,
  editBuses,
  formatBus,
  outputChoices,
  projectBuses,
  scriptsOnBus,
  soundsOnBus,
  type Bus,
} from "../src/project/buses.ts";
import { addModifier, createNode, type Project } from "../src/project/model.ts";
import { parseSound, soundItem } from "../src/project/sounds.ts";
import { store } from "../src/project/store.ts";
import { oneScene, scriptOn } from "./project.ts";

const bus = (name: string, fields: Partial<Bus> = {}): Bus => ({
  name,
  volume: 100,
  mute: false,
  solo: false,
  output: "Master",
  ...fields,
});
const listOf = (...buses: Bus[]) => buses.map(formatBus);

describe("audio buses", () => {
  test("Master is always first, and blanks, repeats and missing outputs are cleaned up", () => {
    const buses = projectBuses({
      buses: listOf(
        bus("Music"),
        bus(""),
        bus("Master", { volume: 70 }),
        bus("Music"),
        bus("Voice", { output: "Gone" }),
      ),
    });
    expect(buses.map((b) => [b.name, b.output])).toEqual([
      ["Master", ""],
      ["Music", "Master"],
      ["Voice", "Master"],
    ]);
    expect(buses[0]!.volume).toBe(70);
  });

  test("a loop of outputs is broken, and a bus can't pick an output that plays into it", () => {
    const buses = [
      bus("Master", { output: "" }),
      bus("A", { output: "B" }),
      bus("B", { output: "A" }),
    ];
    const outputs = busOutputs(buses);
    expect(outputs.get("A") === "Master" || outputs.get("B") === "Master").toBe(true);
    const chain = [bus("Master", { output: "" }), bus("A", { output: "B" }), bus("B")];
    expect(outputChoices(chain, "B")).toEqual(["Master"]);
    expect(outputChoices(chain, "A")).toEqual(["Master", "B"]);
  });

  test("mute silences a bus, and solo leaves only soloed buses and their path heard", () => {
    const buses = [
      bus("Master", { output: "" }),
      bus("Effects"),
      bus("Steps", { output: "Effects", solo: true }),
      bus("Music", { mute: true }),
    ];
    const levels = busLevels(buses);
    expect(levels.get("Master")).toBe(100);
    expect(levels.get("Effects")).toBe(100);
    expect(levels.get("Steps")).toBe(100);
    expect(levels.get("Music")).toBe(0);
    expect(
      busLevels([bus("Master", { output: "" }), bus("A", { solo: true }), bus("B")]).get("B"),
    ).toBe(0);
  });

  test("a muted bus stays silent when soloed, and its solo still silences the rest", () => {
    const levels = busLevels([
      bus("Master", { output: "" }),
      bus("A", { mute: true, solo: true }),
      bus("B"),
    ]);
    expect(levels.get("A")).toBe(0);
    expect(levels.get("B")).toBe(0);
  });

  test("renaming a bus takes its sounds and outputs along; removing one sends them to Master", () => {
    const player = addModifier(createNode("Sprite", "Hero"), "Audio");
    const root = {
      ...player,
      props: {
        ...player.props,
        "audio.sounds": [
          soundItem({ name: "song", bus: "Music" }),
          soundItem({ name: "hit", bus: "Effects" }),
        ],
      },
    };
    const project: Project = {
      name: "P",
      type: "game",
      scenes: [{ id: "s", name: "Main", root, settings: {} }],
      settings: {},
    };
    const before = projectBuses({
      buses: listOf(
        bus("Master", { output: "" }),
        bus("Music"),
        bus("Effects"),
        bus("Sub", { output: "Music" }),
      ),
    });
    const renamed = editBuses(
      project,
      before,
      listOf(before[0]!, bus("Songs"), before[2]!, before[3]!),
    );
    const sounds = (p: Project) =>
      (p.scenes[0]!.root!.props["audio.sounds"] as string[]).map((s) => parseSound(s).bus);
    expect(sounds(renamed.project)).toEqual(["Songs", "Effects"]);
    expect(projectBuses({ buses: renamed.buses }).find((b) => b.name === "Sub")!.output).toBe(
      "Songs",
    );
    const removed = editBuses(
      renamed.project,
      projectBuses({ buses: renamed.buses }),
      listOf(before[0]!, before[2]!),
    );
    expect(sounds(removed.project)).toEqual(["Master", "Effects"]);
    expect(soundsOnBus(removed.project).get("Master")).toBe(1);
  });
});

let opened = 0;

describe("renames reach scripts", () => {
  const scriptOf = (program: Program) => ({ id: "script", name: "Script", program });
  const open = (program: Program, extra: Record<string, string[]> = {}) => {
    const node = addModifier(createNode("Sprite", "Hero"), "Audio");
    const root = {
      ...node,
      props: {
        ...node.props,
        "audio.sounds": [soundItem({ name: "jump", bus: "Music" }), soundItem({ name: "hit" })],
        ...extra,
      },
      scripts: [scriptOf(program)],
    };
    store.openWorkspace(`rename-refs-${++opened}`, () => oneScene(root));
    return root.id;
  };
  const code = () =>
    printTypeScript(scriptOn(store.state.project, store.state.project.scenes[0]!.root!).program)
      .code;

  test("renaming a sound renames it in the node's scripts", () => {
    const id = open(
      b.program({
        scripts: [
          b.onStart([
            b.playSound(b.text("jump")),
            b.playSound(b.text("jump"), true),
            b.stopSound(b.text("jump")),
            b.playSound(b.text("hit")),
          ]),
        ],
      }),
    );
    const sounds = store.state.project.scenes[0]!.root!.props["audio.sounds"] as string[];
    store.setProp(id, "audio.sounds", [
      soundItem({ ...parseSound(sounds[0]!), name: "leap" }),
      sounds[1]!,
    ]);
    const text = code();
    expect(text).toContain('audio.play("leap")');
    expect(text).toContain('audio.playUntilDone("leap")');
    expect(text).toContain('audio.stop("leap")');
    expect(text).toContain('audio.play("hit")');
    expect(text).not.toContain("jump");
  });

  test("renaming a bus renames it in scripts, and removing one sends them to Master", () => {
    const id = open(
      b.program({
        scripts: [
          b.onStart([
            b.do(b.call("setVolume", b.text("Music"), b.num(50))),
            b.do(b.call("muteBus", b.text("Music"))),
            b.do(b.call("muteBus", b.text("Effects"))),
          ]),
        ],
      }),
    );
    expect(scriptsOnBus(store.state.project, "Music")).toBe(2);
    const [master, music, effects] = projectBuses(store.state.project.settings);
    store.setProjectSetting("buses", listOf(master!, { ...music!, name: "Songs" }, effects!));
    expect(code()).toContain('setVolume("Songs", 50)');
    expect(code()).toContain('muteBus("Songs")');
    expect(code()).toContain('muteBus("Effects")');
    expect(scriptsOnBus(store.state.project, "Songs")).toBe(2);
    store.setProjectSetting("buses", listOf(master!, effects!));
    expect(code()).toContain('muteBus("Master")');
    expect(code()).not.toContain("Songs");
    expect(id).toBeTruthy();
  });
});
