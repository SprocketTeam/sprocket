import { expect, test } from "vite-plus/test";
import { highlightMarkdownCode } from "../src/ui/highlight.ts";

test("a diff code block marks what was added and removed", () => {
  const html = highlightMarkdownCode(" let a = 1;\n-let b = 2;\n+let b = 3;", "diff");
  expect(html).toMatch(/th-deleted[^>]*>-let b = 2;/);
  expect(html).toMatch(/th-inserted[^>]*>\+let b = 3;/);
});
