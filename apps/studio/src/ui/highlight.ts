import { createHighlighter } from "@tanstack/highlight/core";
import { diff } from "@tanstack/highlight/languages/diff";
import { python } from "@tanstack/highlight/languages/python";
import { ts } from "@tanstack/highlight/languages/ts";
import { createTanStackMarkdownHighlighter } from "@tanstack/highlight/markdown";
import { createThemeCss } from "@tanstack/highlight/theme";
import { githubDarkTheme } from "@tanstack/highlight/themes/github-dark";
import { githubLightTheme } from "@tanstack/highlight/themes/github-light";

export const highlighter = createHighlighter({ languages: [ts, python, diff] });

export const highlightMarkdownCode = createTanStackMarkdownHighlighter(highlighter);

export const markdownHighlightCss = createThemeCss({
  light: githubLightTheme,
  dark: githubDarkTheme,
  lightSelector: ".markdown",
  darkSelector: ".dark .markdown",
  codeBlockSelector: ".markdown pre",
});
