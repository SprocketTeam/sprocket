import { describe, expect, it } from "vite-plus/test";
import { isOlderVersion, versionInRange } from "../src/extensions/versions.ts";

describe("isOlderVersion", () => {
  it("compares each part as a number", () => {
    expect(isOlderVersion("1.0.0", "1.2.0")).toBe(true);
    expect(isOlderVersion("1.10.0", "1.9.0")).toBe(false);
    expect(isOlderVersion("2.0.0", "1.99.99")).toBe(false);
    expect(isOlderVersion("1.0.0", "1.0.0")).toBe(false);
  });

  it("puts a prerelease before its release", () => {
    expect(isOlderVersion("1.0.0-beta", "1.0.0")).toBe(true);
    expect(isOlderVersion("1.0.0", "1.0.0-beta")).toBe(false);
    expect(isOlderVersion("1.0.0-beta.2", "1.0.0-beta.10")).toBe(true);
  });
});

describe("versionInRange", () => {
  const fits = (range: string, ...versions: string[]) =>
    versions.filter((version) => versionInRange(version, range));

  it("takes only that version without an operator", () => {
    expect(fits("1.2.3", "1.2.3", "1.2.4", "1.2.3-beta")).toEqual(["1.2.3"]);
  });

  it("^ keeps the first part that isn't 0", () => {
    expect(fits("^1.2.3", "1.2.2", "1.2.3", "1.9.0", "2.0.0")).toEqual(["1.2.3", "1.9.0"]);
    expect(fits("^0.2.3", "0.2.9", "0.3.0", "1.2.3")).toEqual(["0.2.9"]);
    expect(fits("^0.0.3", "0.0.3", "0.0.4")).toEqual(["0.0.3"]);
    expect(fits("^0.0.0", "0.0.0", "0.0.1")).toEqual(["0.0.0"]);
  });

  it("~ keeps the first two parts, and >= takes everything after", () => {
    expect(fits("~1.2.3", "1.2.9", "1.3.0")).toEqual(["1.2.9"]);
    expect(fits(">=1.2.3", "1.2.2", "1.2.3", "3.0.0")).toEqual(["1.2.3", "3.0.0"]);
  });

  it("takes a prerelease only from a range that starts at one", () => {
    expect(fits("^1.2.3", "1.3.0-beta", "2.0.0-beta")).toEqual([]);
    expect(fits("^1.2.3-beta.2", "1.2.3-beta.1", "1.2.3-beta.3", "1.2.3", "1.3.0-beta")).toEqual([
      "1.2.3-beta.3",
      "1.2.3",
    ]);
  });
});
