import type { Extension } from "@sprocket/lang";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { renderHtml } from "@tanstack/markdown/html";
import { highlightMarkdownCode, markdownHighlightCss } from "../../../ui/highlight.ts";
import { useColorScheme } from "../../../theme.ts";
import { Markdown, type MarkdownBase } from "../../../ui/Markdown.tsx";
import { absoluteUrl } from "../../../ui/markdown.ts";
import { holdLinks } from "../../../links/frame.ts";
import { TeamLinks, useLinkRule } from "../../../links/rule.ts";

const readmes = new Map<string, Promise<string>>();

function readmeSource(repository: string): (MarkdownBase & { url: string }) | undefined {
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/#?]+)/.exec(repository);
  if (!match) return undefined;
  const [, owner, repo] = match;
  const raw = `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/`;
  return {
    url: `${raw}README.md`,
    images: raw,
    links: `https://github.com/${owner}/${repo}/blob/HEAD/`,
  };
}

export function Readme({ extension }: { extension: Extension }) {
  const source = extension.repository ? readmeSource(extension.repository) : undefined;
  const [readme, setReadme] = useState<{ text?: string; error?: string }>({});
  const scheme = useColorScheme();
  const url = extension.readme === undefined ? source?.url : undefined;
  useEffect(() => {
    if (!url) return;
    let current = true;
    if (!readmes.has(url))
      readmes.set(
        url,
        fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status))))),
      );
    readmes.get(url)!.then(
      (text) => current && setReadme({ text }),
      () => {
        readmes.delete(url);
        if (current) setReadme({ error: "Couldn't load the README." });
      },
    );
    return () => {
      current = false;
    };
  }, [url]);
  if (extension.builtIn && extension.readme !== undefined)
    return <Markdown className="max-w-3xl text-sm">{extension.readme}</Markdown>;
  const text = extension.readme ?? readme.text;
  if (text !== undefined) return <ReadmeFrame html={readmeHtml(text, scheme, source)} />;
  if (!source) return <Markdown>{extension.description}</Markdown>;
  if (readme.error) return <p className="text-sm text-muted-fg">{readme.error}</p>;
  return <p className="text-sm text-muted-fg">Loading…</p>;
}

function readmeHtml(markdown: string, scheme: "light" | "dark", base?: MarkdownBase) {
  const body = renderHtml(markdown, {
    allowHtml: true,
    highlighter: highlightMarkdownCode,
    urlTransform: (url, kind) =>
      absoluteUrl(url, kind === "image" ? base?.images : base?.links) ?? url,
  });
  return `<!doctype html><html class="${scheme}"><head><meta charset="utf-8"><base href="${base?.links ?? ""}" target="_blank">
<style>
:root { color-scheme: light; --text: #262626; --link: oklch(0.54 0.145 242); --code: #0000000d; --line: #0000001a; }
.dark { color-scheme: dark; --text: #e5e5e5; --link: oklch(0.746 0.16 232.661); --code: #ffffff14; --line: #ffffff1a; }
body { margin: 0; font: 14px/1.6 ui-sans-serif, system-ui, sans-serif; color: var(--text); background: transparent; }
body > :first-child { margin-top: 0; }
a { color: var(--link); }
img { max-width: 100%; }
code { font: 12px ui-monospace, monospace; background: var(--code); padding: 1px 4px; border-radius: 4px; }
pre { overflow: auto; padding: 8px; border: 1px solid var(--line); border-radius: 6px; }
pre code { background: none; padding: 0; }
h1, h2 { border-bottom: 1px solid var(--line); padding-bottom: 4px; }
table { border-collapse: collapse; } td, th { border: 1px solid var(--line); padding: 4px 8px; }
${markdownHighlightCss}
</style></head><body class="markdown">${body}</body></html>`;
}

/** READMEs are someone else's HTML, so they get an origin of their own and none of their scripts. */
function ReadmeFrame({ html }: { html: string }) {
  const rule = useLinkRule();
  const ours = useContext(TeamLinks);
  const frame = useRef<HTMLIFrameElement>(null);
  const held = useMemo(() => holdLinks(html, ours ? "open" : rule), [html, ours, rule]);
  useEffect(() => held.listen(frame.current!), [held]);
  return (
    <iframe
      key={rule}
      ref={frame}
      aria-label="README"
      sandbox={held.sandbox}
      srcDoc={held.html}
      className="h-[calc(100dvh-16rem)] min-h-96 w-full max-w-4xl border-0"
    />
  );
}
