import { b, types } from "@sprocket/lang";
import { SCHEMA, type Project, type SceneNode } from "./model.ts";

const Goal = types.record("Goal");

export function crewScript() {
  return b.program({
    records: [
      b.record("Goal", { name: types.text, streak: types.number, doneToday: types.boolean }),
    ],
    globals: [b.let("goals", b.list(Goal), types.list(Goal))],
    functions: [
      b.fn("completeGoal", { goal: Goal }, types.void, [
        b.if(b.not(b.field(b.v("goal"), "doneToday")), [
          b.setField(b.v("goal"), "doneToday", b.bool(true)),
          b.setField(b.v("goal"), "streak", b.op(b.field(b.v("goal"), "streak"), "+", b.num(1))),
        ]),
      ]),
      b.fn("describe", { goal: Goal }, types.text, [
        b.return(
          b.op(
            b.field(b.v("goal"), "name"),
            "+",
            b.op(b.text(": "), "+", b.call("toText", b.field(b.v("goal"), "streak"))),
          ),
        ),
      ]),
    ],
    scripts: [
      b.onStart([
        b.do(
          b.call(
            "push",
            b.v("goals"),
            b.rec("Goal", { name: b.text("Run"), streak: b.num(2), doneToday: b.bool(false) }),
          ),
        ),
        b.forEach("goal", b.v("goals"), [
          b.do(b.call("completeGoal", b.v("goal"))),
          b.do(b.call("print", b.call("describe", b.v("goal")))),
        ]),
      ]),
    ],
  });
}

// The Crew template: crewScript plus the scripts that run its form and list.
function crewApp() {
  const program = crewScript();
  const showGoals = b.fn("showGoals", {}, types.void, [
    b.setProp("GoalList", "items", b.list(types.text)),
    b.forEach("goal", b.v("goals"), [
      b.do(b.call("push", b.prop("GoalList", "items"), b.call("describe", b.v("goal")))),
    ]),
  ]);
  return {
    ...program,
    functions: [...program.functions, showGoals],
    scripts: [
      ...program.scripts.map((script) => ({
        ...script,
        body: [...script.body, b.do(b.call("showGoals"))],
      })),
      b.on("GoalForm", "submitted", {}, [
        b.do(
          b.call(
            "push",
            b.v("goals"),
            b.rec("Goal", {
              name: b.prop("GoalInput", "value"),
              streak: b.num(0),
              doneToday: b.bool(false),
            }),
          ),
        ),
        b.do(b.call("showGoals")),
      ]),
      b.on("GoalList", "itemPressed", { index: types.number }, [
        b.do(b.call("completeGoal", b.at(b.v("goals"), b.v("index")))),
        b.do(b.call("showGoals")),
      ]),
    ],
  };
}

export function sampleProject(): Project {
  return {
    schema: SCHEMA,
    name: "Crew",
    type: "app",
    scenes: [
      {
        id: "home",
        name: "Home",
        root: crewRoot(),
        settings: { title: "Crew" },
      },
    ],
    files: [{ id: "root", name: "Crew", program: crewApp(), extends: "Container" }],
    settings: {},
  };
}

function crewRoot(): SceneNode {
  return {
    id: "root",
    type: "Container",
    name: "Crew",
    props: { direction: "column", gap: 12, maxWidth: 480, paddingX: 16, paddingY: 16 },
    scripts: ["root"],
    children: [
      {
        id: "title",
        type: "Heading",
        name: "Title",
        props: { text: "My crew", level: "2" },
        children: [],
      },
      {
        id: "goal-form",
        type: "Form",
        name: "GoalForm",
        props: { gap: 8, clearOnSubmit: true },
        children: [
          {
            id: "goal-field",
            type: "Field",
            name: "GoalField",
            props: {
              label: "New goal",
              hint: "Press a goal in the list to mark it done today.",
              "validator.maxLength": 40,
              "validator.message": "Keep it under 40 characters.",
            },
            modifiers: ["Validator"],
            children: [
              {
                id: "goal-row",
                type: "Container",
                name: "GoalRow",
                props: { direction: "row", gap: 8 },
                children: [
                  {
                    id: "goal-input",
                    type: "TextInput",
                    name: "GoalInput",
                    props: {
                      placeholder: "Read every day",
                      value: "",
                      required: true,
                      expand: true,
                    },
                    children: [],
                  },
                  {
                    id: "add",
                    type: "SubmitButton",
                    name: "AddButton",
                    props: { text: "Add goal" },
                    children: [],
                  },
                ],
              },
            ],
          },
        ],
      },
      { id: "goals", type: "List", name: "GoalList", props: { items: [] }, children: [] },
    ],
  };
}
