import { b, types } from "../src/index.ts";

const Goal = types.record("Goal");

export function crewProgram() {
  const goals = b.let("goals", b.list(Goal), types.list(Goal));
  const completeGoal = b.fn("completeGoal", { goal: Goal }, types.void, [
    b.if(b.not(b.field(b.v("goal"), "doneToday")), [
      b.setField(b.v("goal"), "doneToday", b.bool(true)),
      b.setField(b.v("goal"), "streak", b.op(b.field(b.v("goal"), "streak"), "+", b.num(1))),
    ]),
  ]);
  const describe = b.fn("describe", { goal: Goal }, types.text, [
    b.return(
      b.op(
        b.field(b.v("goal"), "name"),
        "+",
        b.op(b.text(": "), "+", b.call("toText", b.field(b.v("goal"), "streak"))),
      ),
    ),
  ]);
  const start = b.onStart([
    b.do(
      b.call(
        "push",
        b.v("goals"),
        b.rec("Goal", { name: b.text("Run"), streak: b.num(2), doneToday: b.bool(false) }),
      ),
    ),
    b.do(
      b.call(
        "push",
        b.v("goals"),
        b.rec("Goal", { name: b.text("Read"), streak: b.num(0), doneToday: b.bool(true) }),
      ),
    ),
    b.forEach("goal", b.v("goals"), [b.do(b.call("completeGoal", b.v("goal")))]),
    b.forEach("goal", b.v("goals"), [b.do(b.call("print", b.call("describe", b.v("goal"))))]),
  ]);
  return b.program({
    records: [
      b.record("Goal", { name: types.text, streak: types.number, doneToday: types.boolean }),
    ],
    globals: [goals],
    functions: [completeGoal, describe],
    scripts: [start],
  });
}
