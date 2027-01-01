import { RiArrowGoBackLine, RiErrorWarningLine, RiPlayFill, RiStopFill } from "@remixicon/react";
import {
  check,
  parseTypeScript,
  printPython,
  Runtime,
  type Program,
  type TextSpans,
} from "@sprocket/lang";
import { Button } from "@sprocket/ui/chrome/button";
import { createHighlighter } from "@tanstack/highlight/core";
import { python as pythonGrammar } from "@tanstack/highlight/languages/python";
import { ts } from "@tanstack/highlight/languages/ts";
import { createThemeCss } from "@tanstack/highlight/theme";
import { githubDarkTheme } from "@tanstack/highlight/themes/github-dark";
import { githubLightTheme } from "@tanstack/highlight/themes/github-light";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

const highlighter = createHighlighter({ languages: [ts, pythonGrammar] });

// The GitHub themes, as the docs' own code blocks use.
const themeCss = createThemeCss({
  light: githubLightTheme,
  dark: githubDarkTheme,
  lightSelector: ".playground-code",
  darkSelector: ".dark .playground-code",
  includeBaseStyles: false,
});

function Highlighted({ code, lang }: { code: string; lang: "ts" | "python" }) {
  return highlighter.tokenize(code, { lang }).tokens.map((token, i) =>
    token.className ? (
      <span key={i} style={{ color: `var(--th-${token.className})` }}>
        {token.value}
      </span>
    ) : (
      token.value
    ),
  );
}

const codeText =
  "font-mono text-[0.8125rem] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]";

interface Problem {
  message: string;
  line?: number;
}

type Read = { program: Program; spans: TextSpans } | { problem: Problem };

/** The interpreter's messages mark code with backticks. */
const withCode = (message: string) =>
  message.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));

const lineAt = (text: string, offset: number) => text.slice(0, offset).split("\n").length;

/** Parses and type checks, as the studio's TypeScript view does. */
function read(text: string): Read {
  const parsed = parseTypeScript(text);
  if (parsed.problem)
    return {
      problem: { message: parsed.problem.message, line: lineAt(text, parsed.problem.from) },
    };
  const [first] = check(parsed.program).diagnostics;
  if (first) {
    const span = parsed.spans.get(first.nodeId);
    return {
      problem: { message: first.message, line: span ? lineAt(text, span.from) : undefined },
    };
  }
  return parsed;
}

// Examples are written without imports, so the Python leaves out Sprocket's own too and keeps single blank lines.
function asSnippet(python: string): string {
  return python
    .replace(/^from sprocket import (?:\([^)]*\)|.*)\n/m, "")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+/, "");
}

// Long enough for any example; a forever loop stops itself.
const MAX_SECONDS = 30;

/**
 * Editable Sprocket TypeScript that runs in the page on Sprocket's own interpreter. The Python tab
 * prints the same program tree, as the studio's read-only Python view does.
 */
export function Playground({ code, title }: { code: string; title?: string }) {
  const start = code.trim();
  const [text, setText] = useState(start);
  const [output, setOutput] = useState<string[]>([]);
  const [problem, setProblem] = useState<Problem>();
  const [running, setRunning] = useState(false);
  const stop = useRef<() => void>(undefined);

  useEffect(() => () => stop.current?.(), []);

  const current = read(text);
  const python = "program" in current ? asSnippet(printPython(current.program).code) : undefined;

  function run() {
    stop.current?.();
    setOutput([]);
    setProblem(undefined);
    const result = read(text);
    if ("problem" in result) {
      setProblem(result.problem);
      return;
    }
    const lines: string[] = [];
    const runtime = new Runtime(result.program, {
      print: (line) => {
        lines.push(line);
        setOutput([...lines]);
      },
      onError: (error) => {
        const span = result.spans.get(error.nodeId);
        setProblem({ message: error.message, line: span ? lineAt(text, span.from) : undefined });
      },
    });
    runtime.start();
    let last = performance.now();
    let elapsed = 0;
    let frame = 0;
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      elapsed += dt;
      runtime.tick(dt);
      if (runtime.state === "finished" || runtime.errors.length || elapsed > MAX_SECONDS) {
        finish();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    const finish = () => {
      cancelAnimationFrame(frame);
      stop.current = undefined;
      setRunning(false);
    };
    stop.current = finish;
    setRunning(true);
    frame = requestAnimationFrame(tick);
  }

  function indent(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      run();
      return;
    }
    if (event.key !== "Tab" || event.shiftKey) return;
    event.preventDefault();
    const area = event.currentTarget;
    const { selectionStart: from, selectionEnd: to } = area;
    setText(text.slice(0, from) + "  " + text.slice(to));
    requestAnimationFrame(() => area.setSelectionRange(from + 2, from + 2));
  }

  return (
    <figure className="playground-code not-prose my-6 overflow-hidden rounded-xl border bg-fd-card">
      <style href="playground-code" precedence="default">
        {themeCss}
      </style>
      <figcaption className="flex items-center gap-2 border-b px-3 py-1.5">
        <span className="me-auto text-xs text-fd-muted-foreground">{title ?? "Playground"}</span>
        {text !== start && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              stop.current?.();
              setText(start);
              setOutput([]);
              setProblem(undefined);
            }}
          >
            <RiArrowGoBackLine data-icon="inline-start" />
            Reset
          </Button>
        )}
        {running ? (
          <Button variant="secondary" size="sm" onClick={() => stop.current?.()}>
            <RiStopFill data-icon="inline-start" />
            Stop
          </Button>
        ) : (
          <Button size="sm" onClick={run}>
            <RiPlayFill data-icon="inline-start" />
            Run
          </Button>
        )}
      </figcaption>
      <Tabs
        items={["TypeScript", "Python (read-only)"]}
        className="my-0 rounded-none border-0 bg-transparent"
      >
        <Tab value="TypeScript" className="p-0">
          <div className="grid bg-fd-background">
            {/* The textarea is see-through over its highlighted copy; a trailing newline needs a line to show. */}
            <pre aria-hidden className={`m-0 p-4 [grid-area:1/1] ${codeText}`}>
              <Highlighted code={text.endsWith("\n") ? text + " " : text} lang="ts" />
            </pre>
            <textarea
              aria-label="Code"
              value={text}
              rows={1}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(event) => setText(event.target.value)}
              onKeyDown={indent}
              className={`resize-none overflow-hidden bg-transparent p-4 text-transparent caret-fd-foreground outline-none [grid-area:1/1] selection:bg-fd-primary/25 selection:text-transparent ${codeText}`}
            />
          </div>
        </Tab>
        <Tab value="Python (read-only)" className="p-0">
          <pre className={`m-0 bg-fd-background p-4 ${codeText}`}>
            {python ? (
              <Highlighted code={python.trimEnd()} lang="python" />
            ) : (
              "Fix the TypeScript first."
            )}
          </pre>
        </Tab>
      </Tabs>
      {(output.length > 0 || problem) && (
        <div className="border-t bg-fd-background px-4 py-3 font-mono text-[0.8125rem] leading-relaxed">
          {output.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
          {problem && (
            <div className="flex items-start gap-2 text-fd-error">
              <RiErrorWarningLine className="mt-0.5 size-4 shrink-0" />
              <span className="font-sans text-sm">
                {problem.line !== undefined && <strong>Line {problem.line}: </strong>}
                {withCode(problem.message)}
              </span>
            </div>
          )}
        </div>
      )}
    </figure>
  );
}
