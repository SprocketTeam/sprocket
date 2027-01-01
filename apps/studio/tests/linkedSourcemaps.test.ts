import { expect, test } from "vite-plus/test";
import { linkSourcemap } from "../../../packages/devtools/src/linkedSourcemaps.ts";

const inline = (map: string) => `\n//# sourceMappingURL=data:application/json;base64,${map}`;

test("an inline source map becomes a link, however big it is", () => {
  const code = `let a;${inline("A".repeat(30_000_000))}\n`;
  expect(linkSourcemap(code, "/deps/icons.js?v=1")).toBe(
    "let a;\n//# sourceMappingURL=icons.js?v=1&sprocket-map",
  );
});

test("a script without one at its end stays as it is", () => {
  const code = `let a;${inline("AAAA")}\nlet b;`;
  expect(linkSourcemap(code, "/a.js")).toBe(code);
  expect(linkSourcemap("let a;", "/a.js")).toBe("let a;");
});
