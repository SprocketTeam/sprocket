import { describe, expect, test } from "vite-plus/test";
import {
  b,
  check,
  printTypeScript,
  Runtime,
  types,
  type SceneInfo,
  type Value,
} from "../src/index.ts";

const scene: SceneInfo = {
  nodes: {
    Greeting: { type: "Label", props: { text: types.text }, signals: {} },
    HelloButton: { type: "Button", props: { text: types.text }, signals: { pressed: [] } },
    NameInput: {
      type: "TextInput",
      props: { value: types.text },
      signals: { submitted: [{ name: "text", type: types.text }] },
    },
  },
};

function host(props: Record<string, Record<string, Value>>) {
  return {
    info: scene,
    get: (node: string, prop: string) => props[node]![prop],
    set: (node: string, prop: string, value: Value) => {
      props[node]![prop] = value;
    },
  };
}

describe("scene", () => {
  test("a signal starts its connected script, which changes a property", () => {
    const props = { Greeting: { text: "" }, HelloButton: { text: "Hi" }, NameInput: { value: "" } };
    const program = b.program({
      scripts: [
        b.on("HelloButton", "pressed", {}, [
          b.setProp("Greeting", "text", b.op(b.prop("HelloButton", "text"), "+", b.text("!"))),
        ]),
      ],
    });
    const runtime = new Runtime(program, { scene: host(props) });
    runtime.start();
    runtime.tick(1 / 60);
    expect(runtime.state).toBe("running");
    expect(props.Greeting.text).toBe("");
    runtime.emit("HelloButton", "pressed");
    runtime.tick(1 / 60);
    expect(props.Greeting.text).toBe("Hi!");
  });

  test("a signal's payload is a variable in its script", () => {
    const props = { Greeting: { text: "" }, HelloButton: { text: "" }, NameInput: { value: "" } };
    const program = b.program({
      scripts: [
        b.on("NameInput", "submitted", { text: types.text }, [
          b.setProp("Greeting", "text", b.op(b.text("Hello, "), "+", b.v("text"))),
        ]),
      ],
    });
    const runtime = new Runtime(program, { scene: host(props) });
    runtime.start();
    runtime.emit("NameInput", "submitted", ["Ada"]);
    runtime.tick(1 / 60);
    expect(props.Greeting.text).toBe("Hello, Ada");
  });

  test("reports unknown nodes, properties, signals, and mismatched types", () => {
    const program = b.program({
      scripts: [
        b.on("Nope", "pressed", {}, []),
        b.on("Greeting", "pressed", {}, [
          b.setProp("Greeting", "color", b.text("red")),
          b.setProp("Greeting", "text", b.num(1)),
        ]),
      ],
    });
    expect(check(program, scene).diagnostics.map((d) => d.message)).toEqual([
      "There's no node called `Nope`.",
      "A Label doesn't send `pressed`. It sends no signals.",
      "A Label has no property called `color`.",
      "`text` needs a text, but this is a number.",
    ]);
  });

  test("prints signals as connected handlers", () => {
    const program = b.program({
      scripts: [
        b.on("NameInput", "submitted", { text: types.text }, [
          b.setProp("Greeting", "text", b.v("text")),
        ]),
      ],
    });
    expect(printTypeScript(program).code).toBe(
      `NameInput.submitted.listen((text: string) => {\n  Greeting.text = text;\n});\n`,
    );
  });
});
