import { CodeBlockContent, CodeBlockLine } from "@sprocket/ui/chrome/code-block";
import { useHighlightedCode } from "@sprocket/ui/hooks/use-highlighted-code";

/** Code inside a `CodeBlock`, plain until its colors load. */
export function HighlightedCode({
  code,
  language,
  ...props
}: Omit<React.ComponentProps<typeof CodeBlockContent>, "children"> & {
  code: string;
  language: string;
}) {
  const lines = useHighlightedCode(code, language);
  return (
    <CodeBlockContent {...props}>
      {lines.map((line, i) => (
        <CodeBlockLine key={i}>{line}</CodeBlockLine>
      ))}
    </CodeBlockContent>
  );
}
