import { describe, expect, test } from "vite-plus/test";
import { b, printPython, types, type SceneInfo } from "../src/index.ts";
import { crewProgram } from "./crew.ts";

describe("printPython", () => {
  test("prints the Crew program as Python", () => {
    expect(printPython(crewProgram()).code).toBe(`from dataclasses import dataclass
from sprocket import onStart


@dataclass
class Goal:
    name: str
    streak: float
    doneToday: bool


goals: list[Goal] = []


def completeGoal(goal: Goal) -> None:
    if not goal.doneToday:
        goal.doneToday = True
        goal.streak = goal.streak + 1


def describe(goal: Goal) -> str:
    return goal.name + (": " + str(goal.streak))


@onStart
def start():
    goals.append(Goal(name="Run", streak=2, doneToday=False))
    goals.append(Goal(name="Read", streak=0, doneToday=True))
    for goal in goals:
        completeGoal(goal)
    for goal in goals:
        print(describe(goal))
`);
  });

  test("control flow: elif, loops, global, docstrings and comments", () => {
    const tick = b.fn("tick", { n: types.number }, types.void, [
      b.comment("Adds n to the score."),
      b.set("score", b.op(b.v("score"), "+", b.v("n"))),
      b.if(
        b.op(b.v("score"), ">", b.num(10)),
        [b.do(b.call("print", b.text("big")))],
        [
          b.if(
            b.op(b.v("score"), "==", b.num(5)),
            [b.comment("five")],
            [b.do(b.call("print", b.conditional(b.bool(true), b.text("a"), b.text("b"))))],
          ),
        ],
      ),
      b.repeat(b.num(3), [
        b.do(b.call("push", b.v("rolls"), b.call("random", b.num(1), b.num(6)))),
      ]),
      b.repeat(b.v("n"), []),
      b.while(b.op(b.v("n"), ">", b.num(0)), [b.forEach("r", b.v("rolls"), [b.return()])]),
      b.do(
        b.call(
          "print",
          b.not(
            b.op(b.op(b.v("n"), "<", b.num(1)), "and", b.call("contains", b.v("rolls"), b.num(2))),
          ),
        ),
      ),
    ]);
    const program = b.program({
      globals: [
        b.let("score", b.num(0)),
        b.let("rolls", b.list(types.number), types.list(types.number)),
      ],
      functions: [tick],
    });
    expect(printPython(program).code).toBe(`import random


score = 0
rolls: list[float] = []


def tick(n: float) -> None:
    """Adds n to the score."""
    global score
    score = score + n
    if score > 10:
        print("big")
    elif score == 5:
        # five
        pass
    else:
        print("a" if True else "b")
    for _ in range(3):
        rolls.append(random.randint(1, 6))
    for _ in range(int(n)):
        pass
    while n > 0:
        for r in rolls:
            return
    print(not (n < 1 and 2 in rolls))
`);
  });

  test("classes: static fields, constructors, super and static methods", () => {
    const animal = b.class("Animal", [
      b.classField("count", types.number, b.num(0), { static: true }),
      b.classField("name", types.text),
      b.classField("legs", types.number, b.num(4)),
      b.ctor({ name: types.text }, [b.setField(b.this(), "name", b.v("name"))]),
      b.method("speak", {}, types.text, [b.return(b.field(b.this(), "name"))]),
      b.method("make", {}, types.instance("Animal"), [b.return(b.new("Animal", b.text("Rex")))], {
        static: true,
      }),
    ]);
    const dog = b.class("Dog", [b.ctor({}, [b.super(b.text("Rex"))])], "Animal");
    expect(printPython(b.program({ classes: [animal, dog] })).code)
      .toBe(`from typing import ClassVar


class Animal:
    count: ClassVar[float] = 0
    name: str

    def __init__(self, name: str):
        self.legs: float = 4
        self.name = name

    def speak(self) -> str:
        return self.name

    @staticmethod
    def make() -> Animal:
        return Animal("Rex")


class Dog(Animal):
    def __init__(self):
        super().__init__("Rex")
`);
  });

  test("a game's script prints as a class with decorated event methods", () => {
    const scene: SceneInfo = {
      nodes: { Ball: { type: "Sprite", props: {}, signals: { pressed: [] } } },
      self: "Ball",
      game: true,
    };
    const program = b.program({
      globals: [
        { ...b.let("best", b.num(0)), saved: true },
        { ...b.let("lives", b.num(3)), static: true },
      ],
      scripts: [
        b.onStart([b.forever([b.setProp("self", "rotation", b.num(1))])]),
        b.onKey("Space", [b.set("best", b.op(b.v("best"), "+", b.num(1)))]),
        b.on("Ball", "pressed", {}, [b.set("lives", b.num(0)), b.clone()]),
      ],
    });
    expect(printPython(program, undefined, scene, { className: "Ball" }).code)
      .toBe(`from typing import ClassVar
from sprocket import Sprite, nextFrame, on, onKey, storage


class Ball(Sprite):
    lives: ClassVar[float] = 3

    def __init__(self):
        super().__init__()
        self.best = 0
        self.best = storage.get("$saved:Ball.best", self.best)

    async def start(self):
        while True:
            self.rotation = 1
            await nextFrame()

    @onKey("Space")
    def onSpaceKey(self):
        self.best = self.best + 1
        storage["$saved:Ball.best"] = self.best

    @on(Ball.pressed)
    def onBallPressed(self):
        Ball.lives = 0
        self.clone()
`);
  });

  test("maps statements to lines and keeps notes as comments", () => {
    const say = b.do(b.call("print", b.text("hi")));
    const script = b.onStart([say]);
    const program = b.program({ scripts: [script], notes: { [say.id]: "Greets" } });
    const { code, lines } = printPython(program);
    const at = code.split("\n");
    expect(at[lines.get(say.id)! - 1]).toBe('    print("hi")');
    expect(at[lines.get(say.id)! - 2]).toBe("    # Greets");
    expect(at[lines.get(script.id)! - 1]).toBe("def start():");
  });

  test("keeps the learner's names, except Python keywords", () => {
    const program = b.program({
      globals: [b.let("my score", b.num(1)), b.let("lambda", b.text("x"))],
    });
    expect(printPython(program).code).toBe('my_score = 1\nlambda_ = "x"\n');
  });

  test("approximates what Python has no word for", () => {
    const program = b.program({
      stores: [b.store("Scores", types.number)],
      scripts: [
        b.onStart([
          b.let("empty", b.hole()),
          b.do(b.call("storagePut", b.v("Scores"), b.text("best"), b.num(-1))),
          b.tween("self", "position.x", b.num(5), b.num(1), "linear", true),
          b.spawn("Coin", b.num(1), b.num(2)),
          b.ext("sprocket.pacer", "debounce", { WAIT: 300 }, [], [b.comment("nothing yet")]),
          b.ext("missing.ext", "thing"),
        ]),
      ],
    });
    expect(printPython(program).code)
      .toBe(`from sprocket import currentNode, debounce, onStart, spawn, storage, tween
from scenes import Coin


self = currentNode()


Scores = "Scores:"


@onStart
async def start():
    empty = None
    storage[Scores + "best"] = -1
    await tween(self.position, {"x": 5}, 1, "linear")
    spawn(Coin, 1, 2)
    with debounce(wait=300):
        # nothing yet
        pass
    # missing.ext isn't added
`);
  });
});
