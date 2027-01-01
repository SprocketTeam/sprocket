import { expect, it } from "vite-plus/test";
import { readerOf } from "../src/lib/legal/overview.ts";

it("only someone known to be an adult gets the words for older people", () => {
  expect(readerOf("adult")).toBe("older");
  for (const age of ["teen", "child", null, undefined]) expect(readerOf(age)).toBe("younger");
});
