import { describe, expect, test } from "vite-plus/test";
import { LIMITS, readChanges } from "../src/cloud/changes.ts";

describe("cloud changes", () => {
  test("takes each cloud variable's JSON, and null to remove it", () => {
    expect(
      readChanges({ values: { "$cloud:Store.tasks": "[]", "$cloud:Store.userName": null } }),
    ).toEqual({ "$cloud:Store.tasks": "[]", "$cloud:Store.userName": null });
  });

  test("refuses anything else", () => {
    expect(readChanges(null)).toBe("Send { values }.");
    expect(readChanges({ values: [] })).toBe("Send { values }.");
    expect(readChanges({ values: { "$saved:Store.tasks": "[]" } })).toBe(
      "$saved:Store.tasks isn't a cloud variable's key.",
    );
    expect(readChanges({ values: { "$cloud:": "1" } })).toBe(
      "$cloud: isn't a cloud variable's key.",
    );
    expect(readChanges({ values: { "$cloud:a b": "1" } })).toBe(
      "$cloud:a b isn't a cloud variable's key.",
    );
    expect(readChanges({ values: { "$cloud:x": 1 } })).toBe("Each value is JSON text, or null.");
    expect(readChanges({ values: { "$cloud:x": "{" } })).toBe("$cloud:x isn't JSON.");
    expect(readChanges({ values: { "$cloud:x": `"${"a".repeat(LIMITS.value)}"` } })).toBe(
      "$cloud:x is too big to keep in the cloud.",
    );
  });
});
