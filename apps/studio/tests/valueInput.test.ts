import { completionFor, matching } from "@sprocket/ui/value-input";
import { describe, expect, test } from "vite-plus/test";

describe("value input", () => {
  test("typing completes the first option that starts with it", () => {
    const options = ["auto", "fit-content", "100%"];
    expect(completionFor("au", options)).toBe("auto");
    expect(completionFor("AU", options)).toBe("auto");
    expect(completionFor("f", options)).toBe("fit-content");
    expect(completionFor("auto", options)).toBeUndefined();
    expect(completionFor("12", options)).toBeUndefined();
    expect(completionFor("", options)).toBeUndefined();
  });

  test("the option with the fewest letters left wins", () => {
    const options = ["bottom-left", "bottom", "bottom-right"];
    expect(completionFor("botto", options)).toBe("bottom");
    expect(completionFor("bottom", options)).toBeUndefined();
    expect(matching("bot", options)[0]).toBe("bottom");
    expect(completionFor("bottom-", options)).toBe("bottom-left");
    expect(matching("Bottom", options)).toEqual(["bottom", "bottom-left", "bottom-right"]);
  });

  test("the list puts options starting with the query first", () => {
    expect(matching("t", ["auto", "top", "fit"])).toEqual(["top", "fit", "auto"]);
    expect(matching("", ["b", "a"])).toEqual(["b", "a"]);
  });
});
