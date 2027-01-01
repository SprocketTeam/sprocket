import { llms } from "fumadocs-core/source/llms";
import type { ElementType } from "react";
import { pageMarkdown } from "./markdown.ts";
import { source } from "./source.ts";

/** The docs as Markdown for AI tools: `/llms.txt`, `/llms-full.txt`, and each page with `.md` added. */
export const markdown = llms(source, {
  renderPage: async (page) => {
    const { title, description } = page.data;
    const { _exports } = await page.data.load();
    const text = await pageMarkdown(_exports._markdown as ElementType);
    return [`# ${title}`, description && `> ${description}`, text].filter(Boolean).join("\n\n");
  },
});
