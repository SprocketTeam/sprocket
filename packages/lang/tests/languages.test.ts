import { describe, expect, test } from "vite-plus/test";
import {
  b,
  getLanguage,
  languages,
  printTypeScript,
  python,
  registerLanguage,
  typescript,
  viewLanguages,
  type ViewLanguage,
} from "../src/index.ts";

describe("languages", () => {
  test("TypeScript is registered as a view language", () => {
    expect(getLanguage("typescript")).toBe(typescript);
    expect(viewLanguages().map((l) => l.id)).toContain("typescript");
    expect(typescript.extension).toBe(".ts");
    expect(typescript.parse).toBeTypeOf("function");
  });

  test("Python is a read-only view language", () => {
    expect(getLanguage("python")).toBe(python);
    expect(viewLanguages().map((l) => l.id)).toEqual(["typescript", "python"]);
    expect(python.parse).toBeUndefined();
  });

  test("TypeScript prints with the existing printer", () => {
    const program = b.program({ scripts: [b.onStart([b.do(b.call("print", b.text("hi")))])] });
    expect(typescript.print(program).code).toBe(printTypeScript(program).code);
  });

  test("a language registers once and can be removed", () => {
    const ruby: ViewLanguage = {
      ...typescript,
      id: "ruby",
      name: "Ruby",
      extension: ".rb",
    };
    const remove = registerLanguage(ruby);
    expect(getLanguage("ruby")).toBe(ruby);
    expect(() => registerLanguage(ruby)).toThrow();
    remove();
    expect(getLanguage("ruby")).toBeUndefined();
    expect(languages()).toContain(typescript);
  });

  test("machine languages aren't views", () => {
    const remove = registerLanguage({
      kind: "machine",
      id: "asm",
      name: "Assembly",
      extension: ".asm",
      highlight: { grammar: "plaintext", words: {}, calls: {} },
      *run() {},
    });
    expect(viewLanguages().map((l) => l.id)).not.toContain("asm");
    remove();
  });
});
