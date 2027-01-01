import { asMarkdown, jsxComponents } from "fumadocs-core/server";
import { createElement, Fragment, type ElementType } from "react";
import { expect, test } from "vite-plus/test";
import { pageMarkdown } from "../src/lib/markdown.ts";

test("shortcuts and examples read as plain Markdown, and other components stay as they are", async () => {
  // What fumadocs-mdx compiles a page's Markdown to.
  const Page = (props: { components: Record<string, ElementType> }) => {
    if (!asMarkdown()) return null;
    const { Kbd, Playground, Card } = jsxComponents(props.components);
    return createElement(
      Fragment,
      null,
      "Press ",
      createElement(Kbd!, { keys: "Mod+P" }),
      ".\n\n",
      createElement(Playground!, { code: '\nlet a = 1;\nconsole.log("a < 2");\n' }),
      "\n\n",
      createElement(Card!, { title: "Next" }),
    );
  };
  expect(await pageMarkdown(Page)).toBe(
    'Press `Mod+P`.\n\n```ts\nlet a = 1;\nconsole.log("a < 2");\n```\n\n<Card title="Next" />',
  );
});
