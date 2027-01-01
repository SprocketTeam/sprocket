import { asMarkdown, renderToMarkdown } from "fumadocs-core/server";
import { createElement, type ElementType } from "react";

// Without a Markdown form, a component stays as JSX, with its code escaped into one line.
const components: Record<string, ElementType> = {
  Kbd: ({ keys }: { keys: string }) => asMarkdown() && createElement("code", null, keys),
  Playground: ({ code }: { code: string }) =>
    asMarkdown() &&
    createElement(
      "pre",
      null,
      createElement("code", { className: "language-ts" }, `${code.trim()}\n`),
    ),
};

export const pageMarkdown = (page: ElementType) =>
  renderToMarkdown(createElement(page, { components }));
