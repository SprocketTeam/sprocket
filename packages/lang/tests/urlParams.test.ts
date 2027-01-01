import { describe, expect, test } from "vite-plus/test";
import {
  check,
  parseTypeScript,
  printPython,
  printTypeScript,
  Runtime,
  type UrlParams,
} from "../src/index.ts";

const CODE = `onStart(async () => {
  if (urlParams.has("room")) {
    console.log(urlParams.get("room"));
  }
  urlParams.set("level", "2");
  urlParams.delete("room");
  for (const name of urlParams.keys()) {
    console.log(name);
  }
  console.log(urlParams.get("room"));
});`;

function parsed() {
  const result = parseTypeScript(CODE);
  if (result.problem) throw new Error(result.problem.message);
  return result.program;
}

function params(values: Map<string, string>): UrlParams {
  return {
    get: (name) => values.get(name),
    keys: () => [...values.keys()],
    set: (name, value) =>
      void (value === undefined ? values.delete(name) : values.set(name, value)),
  };
}

describe("urlParams", () => {
  test("prints back the same, and as a dictionary in Python", () => {
    expect(printTypeScript(parsed()).code).toContain(CODE);
    const python = printPython(parsed()).code;
    expect(python).toContain('if "room" in urlParams:');
    expect(python).toContain('urlParams["level"] = "2"');
    expect(python).toContain('del urlParams["room"]');
  });

  test("reads and changes the host's, and has none without a host", () => {
    const program = parsed();
    expect(check(program).diagnostics).toEqual([]);
    const run = (urlParams?: UrlParams) => {
      const lines: string[] = [];
      const runtime = new Runtime(program, {
        print: (text) => lines.push(text),
        scene: { urlParams } as never,
      });
      runtime.start();
      runtime.tick(1 / 60);
      expect(runtime.errors).toEqual([]);
      return lines;
    };
    expect(run(params(new Map([["room", "A"]])))).toEqual(["A", "level", ""]);
    expect(run()).toEqual([""]);
  });
});
