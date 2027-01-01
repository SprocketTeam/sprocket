import { renderMarkdownReact, type MarkdownComponents } from "@tanstack/markdown/react";
import { createElement } from "react";

const components = {
  // The page's title is the only h1.
  h1: "h2",
  img: ({ src, alt = "" }) => (src ? createElement("img", { src, alt, loading: "lazy" }) : alt),
} satisfies MarkdownComponents;

/** The renderer shows raw HTML as text and drops script links. Never turn `allowHtml` on here. */
export const renderPost = (body: string) => renderMarkdownReact(body, { components });
