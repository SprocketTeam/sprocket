import { readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import { nodeDocsPage } from "../src/editor/panels/inspector/nodeDocs.ts";
import {
  MODIFIERS,
  NODE_CLASSES,
  type ModifierName,
  type NodeClassName,
} from "../src/project/model.ts";

test("every node type and modifier links to a section the docs have", () => {
  const names = [...Object.keys(NODE_CLASSES), ...Object.keys(MODIFIERS)] as (
    | NodeClassName
    | ModifierName
  )[];
  const missing = names.filter((name) => {
    const [page, id] = nodeDocsPage(name).split("#");
    const text = readFileSync(
      new URL(`../../docs/content/docs/${page}.mdx`, import.meta.url),
      "utf8",
    );
    return !text.includes(`id="${id}"`);
  });
  expect(missing).toEqual([]);
});
