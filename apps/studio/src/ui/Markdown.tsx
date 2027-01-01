import { Markdown as MarkdownRenderer, type MarkdownComponents } from "@tanstack/markdown/react";
import { cn } from "@sprocket/ui/lib/utils";
import { OutsideLink } from "../links/OutsideLink.tsx";
import { absoluteUrl } from "./markdown.ts";
import { highlightMarkdownCode, markdownHighlightCss } from "./highlight.ts";

export interface MarkdownBase {
  links: string;
  images: string;
}

type Code = (props: { children?: React.ReactNode }) => React.ReactNode;

function componentsFor(base?: MarkdownBase, inlineCode?: Code) {
  return {
    ...(inlineCode && {
      // Only a block of code has a class, for its language.
      code: (props) =>
        props.className ? <code {...props} /> : inlineCode({ children: props.children }),
    }),
    a: ({ href, ...props }) => {
      const url = absoluteUrl(href, base?.links);
      // A heading of the same text.
      if (url?.startsWith("#")) return <a {...props} href={url} className="link" />;
      return <OutsideLink {...props} address={url ?? ""} className="link" />;
    },
    img: ({ src, alt, ...props }) => (
      <img
        {...props}
        src={absoluteUrl(src, base?.images)}
        alt={alt ?? ""}
        className="inline max-w-full"
      />
    ),
  } satisfies MarkdownComponents;
}

export function Markdown({
  children,
  className,
  base,
  inlineCode,
}: {
  children: string;
  className?: string;
  base?: MarkdownBase;
  /** Draws code inside a sentence. */
  inlineCode?: Code;
}) {
  return (
    <div
      className={cn(
        "markdown grid gap-2",
        "[&_:not(pre)>code]:rounded [&_:not(pre)>code]:bg-muted [&_:not(pre)>code]:px-1 [&_:not(pre)>code]:py-0.5 [&_:not(pre)>code]:font-mono [&_:not(pre)>code]:text-[0.85em]",
        "[&_pre]:overflow-auto [&_pre]:rounded-md [&_pre]:border [&_pre]:p-2 [&_pre]:font-mono [&_pre]:text-xs",
        "[&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5",
        "[&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mt-2 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-medium",
        className,
      )}
    >
      <style>{markdownHighlightCss}</style>
      <MarkdownRenderer
        highlighter={highlightMarkdownCode}
        components={componentsFor(base, inlineCode)}
      >
        {children}
      </MarkdownRenderer>
    </div>
  );
}
