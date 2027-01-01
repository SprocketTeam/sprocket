import type { HighlightTokenClass } from "@tanstack/highlight/core";
import type { Highlight, TextProblem, TextSpans, TextWarning, ViewLanguage } from "@sprocket/lang";
import type { EditorView } from "@codemirror/view";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@sprocket/ui/chrome/button";
import { store, useStudio, type Analysis } from "../../project/store.ts";
import { findScript, sceneInfo } from "../../project/model.ts";
import { liveDraft } from "../../project/codeLayout.ts";
import { registerPendingEdit } from "../../project/pendingEdits.ts";
import { CreateVariableButton } from "../panels/CreateVariable.tsx";
import { missingOf, type MissingVariable } from "../shell/problems.ts";
import { highlighter } from "../../ui/highlight.ts";
import { toggleBreakpoint, useBreakpoints } from "../../project/breakpoints.ts";
import { openFind, registerTextFind, registerTextView } from "../canvas/find.ts";
import { inlineText } from "../../blocks/inlineValues.ts";
import { inlineValues } from "../../project/inlineValues.ts";
import { usePaused } from "./debugger.ts";
import { fileText } from "../../project/changes.ts";
import { changesSince } from "./lineChanges.ts";
import { git, onGitEvent, projectAtHead } from "../../project/git/session.ts";
import { openDiff } from "../shell/dock/dock.ts";
import { useHasDebugger } from "../shell/workspaces.ts";
import { ChangePeek } from "./ChangePeek.tsx";
import { useMinimapMenu } from "../canvas/MinimapMenu.tsx";
import { getSetting, useSetting } from "../../settings.ts";
import { scriptSymbols } from "./symbols.ts";
import {
  afterShown,
  onLineReveal,
  registerCaretBlock,
  registerEditorFocus,
  takeBlockLineReveal,
  takeLineReveal,
} from "../panels/scriptView.ts";
import { lineOfBlock, offsetOfBlock, printedSpans } from "./blockPlace.ts";
import { registerTextFormat } from "./textFormat.ts";
import {
  type CodePlace,
  createCodeView,
  followPlace,
  insertText,
  placeCaret,
  replaceText,
  scrollToLine,
  selectInLine,
  showCode,
  showCodeMinimap,
  type ChangePeek as Peek,
  type CodeHandlers,
  type Token,
} from "./codeView.ts";

const CATEGORIES: Partial<Record<HighlightTokenClass, string>> = {
  comment: "comment",
  string: "literal",
  number: "literal",
  literal: "literal",
  operator: "operator",
  type: "list",
  variable: "variable",
  property: "variable",
  function: "function",
  keyword: "control",
};

function categoryOf(
  highlight: Highlight,
  className: HighlightTokenClass | undefined,
  text: string,
) {
  const word = text.trim();
  if (highlight.words[word]) return highlight.words[word];
  if (highlight.extensionNames?.test(word)) return "extension";
  if (className === "function") return highlight.calls[word] ?? "function";
  if (!className) return undefined;
  return CATEGORIES[className];
}

function tokensOf(code: string, highlight: Highlight): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  for (const token of highlighter.tokenize(code, { lang: highlight.grammar }).tokens) {
    const kind = categoryOf(highlight, token.className, token.value);
    if (kind) tokens.push({ from: at, to: at + token.value.length, kind });
    at += token.value.length;
  }
  return tokens;
}

// Typed text that isn't the printed code yet lives on the script (`NodeScript.draft`), so it
// saves and survives closing the view; where its parts were last read from stays here.
const spansOf = new Map<string, TextSpans>();

const printedCode = (scriptId: string) => store.state.analyses[scriptId]?.text.code ?? "";
const plainCode = (scriptId: string) => store.state.analyses[scriptId]?.plain ?? "";
const storedDraft = (scriptId: string) => findScript(store.state.project, scriptId)?.script.draft;
const typedText = (scriptId: string) =>
  liveDraft(findScript(store.state.project, scriptId)?.script, store.state.analyses[scriptId])
    ?.text ?? null;

const APPLY_MS = 400;

function renderChangePeek(dom: HTMLElement, peek: Peek, openChanges?: () => void) {
  const root = createRoot(dom);
  root.render(<ChangePeek peek={peek} openChanges={openChanges} />);
  return () => queueMicrotask(() => root.unmount());
}

// Switching views remounts the text view; it comes back where the caret and scroll were.
const places = new Map<string, CodePlace>();

export function TextView({ scriptId, language }: { scriptId: string; language: ViewLanguage }) {
  const analysis = useStudio((s) => s.analyses[scriptId]);
  const editable = !!language.parse;
  const [draft, setDraft] = useState(() => (editable ? typedText(scriptId) : null));
  const [problem, setProblem] = useState<TextProblem | null>(null);
  const [warnings, setWarnings] = useState<TextWarning[]>([]);
  const [spans, setSpans] = useState(() => spansOf.get(scriptId) ?? null);

  const printed = usePrinted(scriptId, language, analysis);
  const code = printed?.code ?? "";
  const text = draft ?? code;
  const synced = draft === null;
  const committed = useCommitted(scriptId, language);
  const changes = useMemo(
    () => (committed === null ? [] : changesSince(committed.text, text)),
    [committed, text],
  );

  // Typed text is placed from its last reading; text that doesn't read has no marks.
  const placed = synced || (!!spans && !problem);
  const { lines, lineOf, stmtAt, found } = useMemo(() => {
    const lines = new Map<string, number>();
    const lineOf = new Map<number, string>();
    const stmtAt = new Map<number, string>();
    const found: {
      line: number;
      message: string;
      from?: number;
      to?: number;
      missing?: MissingVariable;
    }[] = [];
    if (!analysis || !placed) return { lines, lineOf, stmtAt, found };
    if (synced) for (const [id, line] of printed?.lines ?? []) lines.set(id, line);
    else {
      const at = lineStarts(text);
      for (const [id, span] of spans!) lines.set(id, lineAtOffset(at, span.from));
    }
    for (const [id, line] of lines) {
      if (!lineOf.has(line)) lineOf.set(line, id);
      if (analysis.statementOf.get(id) === id && !stmtAt.has(line)) stmtAt.set(line, id);
    }
    for (const d of analysis.checked.diagnostics) {
      const stmt = enclosingStatement(analysis, d.nodeId);
      const span = synced ? undefined : (spans!.get(d.nodeId) ?? spans!.get(stmt));
      const line = lines.get(span ? d.nodeId : stmt) ?? lines.get(stmt);
      if (line) found.push({ line, message: d.message, missing: missingOf(analysis, d), ...span });
    }
    return { lines, lineOf, stmtAt, found };
  }, [analysis, printed, placed, synced, spans, text]);
  const errorLines = useMemo(
    () =>
      new Map(found.filter((f) => f.from === undefined).map((f) => [f.line, f.message] as const)),
    [found],
  );
  const shown = problem && !synced ? { ...problem, line: lineAt(text, problem.from) } : found[0];

  const warning = shown || synced ? undefined : warnings[0];

  const paused = usePaused();
  const pausedLine =
    paused?.scriptId === scriptId ? lineOfBlock(analysis, lines, paused.blockId) : undefined;
  const pausedValues = useMemo(() => {
    const program = findScript(store.state.project, scriptId)?.script.program;
    if (!program || paused?.scriptId !== scriptId) return undefined;
    const byStmt = inlineValues(program, paused.snapshot, paused.blockId, analysis?.aliases);
    const byLine = new Map<number, string>();
    for (const [id, values] of byStmt) {
      const line = lines.get(id);
      if (line) byLine.set(line, inlineText(values));
    }
    return byLine;
  }, [paused, scriptId, analysis, lines]);
  const debuggable = useHasDebugger();
  const marked = useBreakpoints()[scriptId];
  const blockAt = (n: number) => {
    const stmt = stmtAt.get(n);
    return stmt && analysis ? (analysis.aliases.get(stmt) ?? stmt) : undefined;
  };

  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const restore = useRef<string | null>(null);
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; text: string } | null>(null);
  const keep = (next: string | null, read?: TextSpans) => {
    if (next === null || next === printedCode(scriptId)) {
      store.setDraft(scriptId, undefined);
      spansOf.delete(scriptId);
      setDraft(null);
    } else {
      if (read) spansOf.set(scriptId, read);
      store.setDraft(scriptId, { text: next, base: plainCode(scriptId) });
      setDraft(next);
    }
  };
  const apply = (typed: string) => {
    const result = store.applyText(scriptId, language, typed);
    setProblem(result.problem ?? null);
    setWarnings(result.problem ? [] : (result.warnings ?? []));
    if (result.spans) setSpans(result.spans);
    if (storedDraft(scriptId)?.text === typed) keep(typed, result.spans);
    return result.problem ?? null;
  };
  const flush = () => {
    const waiting = pending.current;
    if (!waiting) return problem;
    clearTimeout(waiting.timer);
    pending.current = null;
    keep(waiting.text);
    return apply(waiting.text);
  };

  const format = useEffectEvent(() => {
    if (flush()) return;
    const printed = printedCode(scriptId);
    if (!view.current || printed === undefined) return;
    // As an edit, so Undo in the text brings back what was typed.
    replaceText(view.current, printed);
    flush();
    keep(null);
  });
  useEffect(
    () => (editable ? registerTextFormat(scriptId, () => format()) : undefined),
    [scriptId, editable],
  );

  const settle = useEffectEvent(() => void flush());
  useEffect(() => registerPendingEdit(() => settle()), []);

  const { show: showMinimapMenu, menu: minimapMenu } = useMinimapMenu("code");
  const minimapOn = useSetting("canvas.minimap").code;
  const handlers = useRef<CodeHandlers>({ clickLine: () => {}, clickGutter: () => {} });
  useEffect(() => {
    handlers.current = {
      minimapMenu: showMinimapMenu,
      clickLine: (n) => {
        const id = lineOf.get(n);
        if (id) store.selectBlock({ scriptId, blockId: analysis?.aliases.get(id) ?? id });
      },
      clickGutter: (n) => {
        const block = blockAt(n);
        if (block && debuggable) toggleBreakpoint(scriptId, block);
      },
      // React and the project hear about typing once it pauses, not on every key.
      edit: (typed) => {
        if (pending.current) clearTimeout(pending.current.timer);
        pending.current = { text: typed, timer: setTimeout(flush, APPLY_MS) };
      },
      symbols: () =>
        language.id === "typescript"
          ? scriptSymbols(store.state.project, scriptId, store.state.analyses[scriptId])
          : undefined,
      renderPeek: (dom, peek) =>
        renderChangePeek(
          dom,
          peek,
          committed ? () => openChanges(scriptId, committed.head) : undefined,
        ),
      // Text stays as typed, like any editor; only a change from Blocks replaces it.
      blur: () => {
        flush();
      },
    };
  });

  // The blocks changed, and the typed text with them.
  const stored = useStudio((s) =>
    editable ? liveDraft(findScript(s.project, scriptId)?.script, analysis)?.text : undefined,
  );
  useEffect(() => {
    if (pending.current || !editable || (stored ?? null) === draft) return;
    const { project } = store.state;
    const ref = findScript(project, scriptId);
    const read =
      ref && stored !== undefined
        ? printedSpans(language, stored, ref.script, sceneInfo(project, ref.scene, ref.node))
        : undefined;
    if (read) spansOf.set(scriptId, read);
    else spansOf.delete(scriptId);
    // oxlint-disable-next-line react/set-state-in-effect -- whether it's typing is a timer, not React state
    setDraft(stored ?? null);
    setProblem(null);
    setWarnings([]);
    setSpans(read ?? null);
  }, [stored, draft, scriptId, language, editable]);

  // A draft from before the view closed shows its problem again.
  const applySaved = useEffectEvent(() => {
    const saved = typedText(scriptId);
    if (saved !== null) apply(saved);
  });
  useEffect(() => {
    if (!editable) return;
    // oxlint-disable-next-line react/set-state-in-effect -- applying it changes the store, then shows the result
    applySaved();
    return () => {
      const waiting = pending.current;
      if (!waiting) return;
      clearTimeout(waiting.timer);
      pending.current = null;
      const typed = waiting.text === printedCode(scriptId) ? undefined : waiting.text;
      store.setDraft(
        scriptId,
        typed === undefined ? undefined : { text: typed, base: plainCode(scriptId) },
      );
      store.applyText(scriptId, language, waiting.text);
    };
    // Only when the view opens.
  }, [scriptId, language, editable]);

  const textNow = useEffectEvent(() => pending.current?.text ?? text);
  const label = editable ? `${language.name} view` : `${language.name} view (read-only)`;
  // Before the first paint, so the view doesn't show empty, then at the top, then where it was.
  useLayoutEffect(() => {
    const placeKey = `${scriptId}:${language.id}`;
    const doc = textNow();
    const created = createCodeView(
      host.current!,
      doc,
      label,
      () => handlers.current,
      editable,
      language.highlight,
      getSetting("canvas.minimap").code,
      (code) => tokensOf(code, language.highlight),
      doc ? places.get(placeKey) : undefined,
    );
    view.current = created;
    restore.current = doc ? null : placeKey;
    const stopFollowing = followPlace(created, (place) => {
      if (restore.current !== placeKey) places.set(placeKey, place);
    });
    const unregisterFind = registerTextFind(scriptId, openFind);
    const unregisterView = registerTextView(scriptId, created);
    const unregisterFocus = registerEditorFocus(`text:${scriptId}`, () => {
      if (!created.hasFocus && created.dom.offsetWidth) created.focus();
    });
    return () => {
      stopFollowing();
      unregisterFocus();
      unregisterFind();
      unregisterView();
      created.destroy();
      view.current = null;
    };
  }, [scriptId, label, editable, language]);

  useEffect(() => {
    if (view.current) showCodeMinimap(view.current, minimapOn);
  }, [minimapOn]);

  useLayoutEffect(() => {
    if (!view.current) return;
    // Text typed since the last pause stays; marks catch up when it's read.
    showCode(view.current, pending.current?.text ?? text, {
      changes,
      paused: pausedLine,
      values: pausedValues,
      errors: errorLines,
      breakpoints: new Set(
        debuggable ? (marked ?? []).map((id) => lineOfBlock(analysis, lines, id) ?? 0) : [],
      ),
      statements: new Set(debuggable ? stmtAt.keys() : []),
      squiggles:
        problem && !synced
          ? [problem]
          : [
              ...found.flatMap((f) =>
                f.from === undefined ? [] : [{ from: f.from, to: f.to!, message: f.message }],
              ),
              ...(synced ? [] : warnings.map((w) => ({ ...w, warning: true }))),
            ],
    });
    const key = restore.current;
    if (key && text) {
      restore.current = null;
      const saved = places.get(key);
      const end = view.current.state.doc.length;
      if (saved)
        view.current.dispatch({
          selection: { anchor: Math.min(saved.anchor, end), head: Math.min(saved.head, end) },
          effects: saved.scroll,
        });
    }
  }, [
    text,
    changes,
    synced,
    pausedLine,
    pausedValues,
    errorLines,
    marked,
    debuggable,
    analysis,
    stmtAt,
    lines,
    label,
    editable,
    problem,
    found,
    warnings,
  ]);

  useEffect(() => {
    if (view.current && pausedLine) scrollToLine(view.current, pausedLine);
  }, [pausedLine, paused]);

  // The block on the caret's line, or the nearest one above it (a closing brace has none).
  const caretAt = useRef<() => string | undefined>(() => undefined);
  useEffect(() => {
    caretAt.current = () => {
      const v = view.current;
      if (!v) return undefined;
      for (let n = v.state.doc.lineAt(v.state.selection.main.head).number; n > 0; n--) {
        const id = lineOf.get(n);
        if (id) return analysis?.aliases.get(id) ?? id;
      }
      return undefined;
    };
  });
  useEffect(() => registerCaretBlock(scriptId, () => caretAt.current()), [scriptId]);

  useEffect(() => {
    const show = () => {
      if (!view.current || !analysis) return;
      const blockId = takeBlockLineReveal(scriptId);
      if (!blockId) return;
      const { project } = store.state;
      const ref = findScript(project, scriptId);
      const read =
        synced && ref
          ? printedSpans(language, text, ref.script, sceneInfo(project, ref.scene, ref.node))
          : placed
            ? spans
            : undefined;
      const at = offsetOfBlock(analysis, text, lines, read ?? undefined, blockId);
      if (at !== undefined) afterShown(() => view.current && placeCaret(view.current, at));
    };
    show();
    return onLineReveal(show);
  }, [scriptId, analysis, lines, language, synced, placed, spans, text]);

  // After the text effect above, so the line is there to go to.
  useEffect(() => {
    const show = () => {
      const at = view.current ? takeLineReveal(scriptId) : null;
      if (!at) return;
      afterShown(() => view.current && selectInLine(view.current, at.line, at.start, at.end));
    };
    show();
    return onLineReveal(show);
  }, [scriptId]);

  return (
    <div className="flex size-full flex-col">
      <div className="relative min-h-0 flex-1">
        <div ref={host} className="absolute inset-0" />
        {minimapMenu}
      </div>
      {shown && (
        <div
          role="status"
          className="flex shrink-0 items-center gap-2 border-t border-border bg-background px-3 py-1.5 text-xs text-destructive"
        >
          <span className="min-w-0 flex-1">
            Line {shown.line}: <Message text={shown.message} />
          </span>
          {/* Text that isn't in the script yet would lose the new line. */}
          {synced && "missing" in shown && shown.missing && (
            <CreateVariableButton scriptId={scriptId} missing={shown.missing} />
          )}
        </div>
      )}
      {warning && (
        <div
          role="status"
          className="flex shrink-0 items-center gap-2 border-t border-border bg-background px-3 py-1.5 text-xs text-warning"
        >
          <span className="min-w-0 flex-1">
            Line {lineAt(text, warning.from)}: <Message text={warning.message} />
          </span>
          {warning.fix && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                view.current && insertText(view.current, warning.from, warning.fix!.insert)
              }
            >
              {warning.fix.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function lineAt(text: string, offset: number) {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i++) if (text[i] === "\n") line++;
  return line;
}

/** A problem's message, with its `code` parts set as code. */
function Message({ text }: { text: string }) {
  return text.split("`").map((part, i) =>
    i % 2 ? (
      <code key={i} className="font-mono">
        {part}
      </code>
    ) : (
      part
    ),
  );
}

function enclosingStatement(analysis: Analysis, id: string) {
  const own = analysis.aliases.get(id) ?? id;
  return analysis.statementOf.get(own) ?? own;
}

function lineStarts(text: string) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
  return starts;
}

function lineAtOffset(starts: number[], offset: number) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

// The tree's own TypeScript is printed with every analysis; another view language prints it here.
function usePrinted(scriptId: string, language: ViewLanguage, analysis: Analysis | undefined) {
  const project = useStudio((s) => s.project);
  return useMemo(() => {
    const ref = language.id === "typescript" ? undefined : findScript(project, scriptId);
    if (!analysis || !ref) return analysis?.text;
    return language.print(ref.script.program, {
      asyncFunctions: analysis.checked.asyncFunctions,
      scene: sceneInfo(project, ref.scene, ref.node),
      className: ref.script.name,
    });
  }, [analysis, language, project, scriptId]);
}

// The script's code at the last commit, read again after anything in Source Control; null before the first commit.
function useCommitted(scriptId: string, language: ViewLanguage) {
  const workspace = useStudio((s) => s.workspace);
  const [committed, setCommitted] = useState<{ head: string; text: string } | null>(null);
  useEffect(() => {
    if (language.id !== "typescript") return;
    let current = true;
    const load = () =>
      void projectAtHead(workspace).then(
        (at) =>
          current &&
          setCommitted(
            at ? { head: at.head, text: fileText(at.project, scriptId, "script") ?? "" } : null,
          ),
        () => current && setCommitted(null),
      );
    load();
    const stop = onGitEvent(load);
    return () => {
      current = false;
      stop();
    };
  }, [workspace, scriptId, language]);
  return language.id === "typescript" ? committed : null;
}

async function openChanges(scriptId: string, head: string) {
  const at = await git.scriptPath(scriptId).catch(() => undefined);
  if (!at) return;
  const name = findScript(store.state.project, scriptId)?.script.name ?? "Script";
  const { path, from: was } = at;
  openDiff(
    { id: path, kind: "file", from: head, to: "working", ...(was && was !== path && { was }) },
    `${name}.ts (Working Tree)`,
  );
}
