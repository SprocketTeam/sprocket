import { describe, expect, test } from "vite-plus/test";
import { gridCsv } from "../src/extensions/csv.ts";

describe("grid CSV", () => {
  test("marks become their status, and quotes, commas and formulas are escaped", () => {
    const csv = gridCsv(
      ["File", "Adds one", "Passed"],
      [
        ["sam", { status: "passed", label: "Adds one: passed" }, "1/1"],
        ['a "b", c', { status: "failed", label: "x" }, "0/1"],
        ["=HYPERLINK(1)", "Not a project"],
      ],
    );
    expect(csv.split("\r\n")).toEqual([
      "File,Adds one,Passed",
      "sam,passed,1/1",
      '"a ""b"", c",failed,0/1',
      "'=HYPERLINK(1),Not a project",
    ]);
  });
});
