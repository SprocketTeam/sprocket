import { b, check, printTypeScript, types } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { HOLE, programToState, stateToProgram } from "../src/blocks/serialize.ts";
import { crewScript } from "../src/project/sample.ts";

describe("block serialization", () => {
  test("round-trips the Crew script unchanged", () => {
    const program = crewScript();
    const { program: read, loose } = stateToProgram(programToState(program), program);
    expect(read).toEqual(program);
    expect(loose).toEqual([]);
  });

  test("round-trips a disabled block, and enabling it drops the flag", () => {
    const off = b.program({
      scripts: [
        b.onStart([
          { ...b.do(b.call("print", b.text("a"))), disabled: true },
          b.do(b.call("print", b.text("b"))),
        ]),
      ],
    });
    const state = programToState(off);
    const first = state.blocks!.blocks[0]!.next!.block!;
    expect(first.disabledReasons).toEqual(["MANUALLY_DISABLED"]);
    expect(first.next!.block!.disabledReasons).toBeUndefined();
    expect(stateToProgram(state, off).program).toEqual(off);
    delete first.disabledReasons;
    expect(stateToProgram(state, off).program.scripts[0]!.body[0]).not.toHaveProperty("disabled");
  });

  test("round-trips an event that's turned off whole", () => {
    const off = b.program({
      scripts: [{ ...b.onStart([b.do(b.call("print", b.text("a")))]), disabled: true }],
    });
    const state = programToState(off);
    expect(state.blocks!.blocks[0]!.disabledReasons).toEqual(["MANUALLY_DISABLED"]);
    expect(state.blocks!.blocks[0]!.next!.block!.disabledReasons).toBeUndefined();
    expect(stateToProgram(state, off).program).toEqual(off);
  });

  test("keeps the text's loose comments, also when what they're by is gone", () => {
    const program = b.program({
      scripts: [b.onStart([b.do(b.call("print", b.text("a")))]), b.onStart([])],
    });
    const [first, second] = program.scripts;
    program.comments = { top: "above", [first!.id]: "one", [second!.id]: "two" };
    const state = programToState(program);
    expect(stateToProgram(state, program).program.comments).toEqual(program.comments);
    state.blocks!.blocks = state.blocks!.blocks.filter((block) => block.id !== second!.id);
    expect(stateToProgram(state, program).program.comments).toEqual({
      top: "above",
      [first!.id]: "one",
      end: "two",
    });
  });

  test("round-trips a saved, public variable", () => {
    const program = b.program({
      globals: [{ ...b.let("best", b.num(0), types.number), saved: true, public: true }],
    });
    const state = programToState(program);
    expect(state.blocks!.blocks[0]!.extraState).toMatchObject({ saved: true, public: true });
    expect(stateToProgram(state, program).program).toEqual(program);
  });

  test("round-trips sound blocks and subscene switches, with names from their dropdowns", () => {
    const program = b.program({
      globals: [b.let("which", b.text("coin"), types.text)],
      scripts: [
        b.onStart([
          b.playSound(b.text("jump")),
          b.playSound(b.v("which"), true),
          b.do(b.call("stopAllSounds")),
          b.switchSubscene(b.text("Menu")),
          b.switchSubscene(b.text("Help"), "slide"),
          b.changeScene("Game", "fade"),
        ]),
      ],
    });
    const state = programToState(program);
    const first = state.blocks!.blocks.at(-1)!.next!.block!;
    expect(first.type).toBe("sp_start_sound");
    expect(first.inputs!.SOUND!.shadow).toMatchObject({
      type: "sp_choice",
      fields: { CHOICE: "jump" },
    });
    expect(first.next!.block!.type).toBe("sp_play_sound");
    expect(stateToProgram(state, program).program).toEqual(program);
  });

  test("a bus named in a Mixer block shows as the bus dropdown and reads back the same", () => {
    const program = b.program({
      globals: [b.let("bus", b.text("Music"), types.text)],
      scripts: [
        b.onStart([
          b.do(b.call("setVolume", b.text("Music"), b.num(50))),
          b.do(b.call("muteBus", b.v("bus"))),
        ]),
      ],
    });
    const state = programToState(program);
    const first = state.blocks!.blocks.at(-1)!.next!.block!;
    expect(first.inputs!.ARG0!.shadow).toMatchObject({
      type: "sp_choice",
      fields: { CHOICE: "Music" },
    });
    expect(stateToProgram(state, program).program).toEqual(program);
  });

  test("round-trips an if then else value", () => {
    const pick = b.conditional(b.op(b.v("score"), ">", b.num(5)), b.text("high"), b.text("low"));
    const program = b.program({
      globals: [b.let("score", b.num(0))],
      scripts: [b.onStart([b.do(b.call("print", pick))])],
    });
    const state = programToState(program);
    expect(state.blocks!.blocks.at(-1)!.next!.block!.inputs!.ARG0!.block!.type).toBe(
      "sp_conditional",
    );
    expect(stateToProgram(state, program).program).toEqual(program);
  });

  test("keeps positions in the layout, not the program", () => {
    const script = b.onStart([]);
    const state = programToState(b.program({ scripts: [script] }), {
      [script.id]: { x: 300, y: 120 },
    });
    expect(state.blocks!.blocks[0]).toMatchObject({ x: 300, y: 120 });
    expect(stateToProgram(state).layout).toEqual({ [script.id]: { x: 300, y: 120 } });
  });

  test("keeps a define block's chosen input layout in the layout, not the program", () => {
    const fn = b.fn("greet", { who: types.text, times: types.number }, types.void, []);
    const program = b.program({ functions: [fn] });
    const state = programToState(program, { [fn.id]: { x: 0, y: 0, inputs: "row" } });
    expect(state.blocks!.blocks[0]!.extraState).toMatchObject({ inputs: "row" });
    const read = stateToProgram(state);
    expect(read.layout[fn.id]).toEqual({ x: 0, y: 0, inputs: "row" });
    expect(read.program).toEqual(program);
  });

  test("turns empty slots into holes the checker reports", () => {
    const say = b.do(b.call("print", b.hole()));
    const state = programToState(b.program({ scripts: [b.onStart([say])] }));
    const block = state.blocks!.blocks[0]!.next!.block!;
    expect(block.inputs!.ARG0).toEqual({ shadow: { type: HOLE, id: expect.any(String) } });

    const { program, aliases } = stateToProgram(state);
    const [diagnostic] = check(program).diagnostics;
    expect(diagnostic!.message).toBe("This slot is empty. Pick a block to put in it.");
    expect(printTypeScript(program).code).toContain("console.log(/* empty */)");
    // The call lives inside the statement block, so errors on it point there.
    expect(aliases.get((say as { expr: { id: string } }).expr.id)).toBe(say.id);
  });

  test("reports stacks outside any script as loose", () => {
    const stray = b.do(b.call("print", b.text("hi")));
    const state = programToState(b.program({ scripts: [b.onStart([stray])] }));
    state.blocks!.blocks.push({ ...state.blocks!.blocks[0]!.next!.block!, x: 0, y: 0 });
    delete state.blocks!.blocks[0]!.next;
    expect(stateToProgram(state).loose).toEqual([stray.id]);
  });

  test("puts shared variables on the canvas as square lets, never record types", () => {
    const program = crewScript();
    const tops = programToState(program).blocks!.blocks.map((block) => block.type);
    expect(tops).toEqual(["sp_global", "sp_function", "sp_function", "sp_when_started"]);
  });

  test("treats a variable dragged out on its own as loose, not as a shared variable", () => {
    const loose = b.let("score", b.num(0));
    const state = programToState(b.program({ scripts: [b.onStart([loose])] }));
    state.blocks!.blocks.push({ ...state.blocks!.blocks[0]!.next!.block!, x: 0, y: 0 });
    delete state.blocks!.blocks[0]!.next;
    const read = stateToProgram(state);
    expect(read.program.globals).toEqual([]);
    expect(read.loose).toEqual([loose.id]);
  });

  test("puts typed-in values in the slot's own shadow, as Scratch does", () => {
    const loop = b.repeat(b.num(10), []);
    const state = programToState(b.program({ scripts: [b.onStart([loop])] }));
    const repeat = state.blocks!.blocks[0]!.next!.block!;
    expect(repeat.inputs!.TIMES).toEqual({
      shadow: { type: "sp_number", id: expect.any(String), fields: { NUM: 10 } },
    });
    // An empty C-block mouth is just empty: no placeholder block.
    expect(repeat.inputs!.BODY).toEqual({});
    expect(stateToProgram(state).program.scripts[0]!.body[0]).toEqual(loop);
  });

  test("stacks a script under its hat instead of inside it", () => {
    const say = b.do(b.call("print", b.text("hi")));
    const state = programToState(b.program({ scripts: [b.onStart([say])] }));
    const hat = state.blocks!.blocks[0]!;
    expect(hat.type).toBe("sp_when_started");
    expect(hat.inputs).toBeUndefined();
    expect(hat.next!.block!.id).toBe(say.id);
  });

  test("round-trips signal scripts and node properties", () => {
    const program = b.program({
      scripts: [
        b.on("NameInput", "submitted", { text: types.text }, [
          b.setProp("Greeting", "text", b.op(b.prop("NameInput", "value"), "+", b.v("text"))),
        ]),
      ],
    });
    const { program: read } = stateToProgram(programToState(program), program);
    expect(read).toEqual(program);
  });

  test("round-trips tweens, with their easing and the 'and wait' form as its own block", () => {
    const program = b.program({
      scripts: [
        b.onStart([
          b.tween("Flash", "opacity", b.num(0), b.num(0.4), "easeOut"),
          b.tween("Frog", "y", b.op(b.num(200), "+", b.num(36)), b.num(1), "backOut", true),
        ]),
      ],
    });
    const state = programToState(program);
    const first = state.blocks!.blocks[0]!.next!.block!;
    expect(first).toMatchObject({
      type: "sp_tween",
      fields: { NODE: "Flash", PROP: "opacity", EASE: "easeOut" },
    });
    expect(first.next!.block!.type).toBe("sp_tween_wait");
    expect(stateToProgram(state, program).program).toEqual(program);
  });
});

describe("change scene blocks", () => {
  const roundTrip = (stmt: ReturnType<typeof b.changeScene>) => {
    const program = b.program({ scripts: [b.onStart([stmt])] });
    const state = programToState(program);
    return { state, read: stateToProgram(state, program).program, program };
  };

  test("a chosen scene stays the plain scene name, in a menu shadow", () => {
    const { state, read, program } = roundTrip(b.changeScene("Level2"));
    const block = state.blocks!.blocks[0]!.next!.block!;
    expect(block.inputs!.SCENE!.shadow).toMatchObject({
      type: "sp_scene_menu",
      fields: { SCENE: "Level2" },
    });
    expect(read).toEqual(program);
  });

  test("a reporter in the input becomes the statement's to", () => {
    const to = b.op(b.text("Level"), "+", b.call("sceneName"));
    const { read, program } = roundTrip(b.changeSceneTo(to));
    expect(read).toEqual(program);
    expect((read.scripts[0]!.body[0] as { to?: unknown }).to).toBeDefined();
  });
});
