import {
  RiArrowDownLine,
  RiArrowDownSLine,
  RiArrowRightSLine,
  RiArrowUpLine,
  RiCloseLine,
} from "@remixicon/react";
import { keybindingPlatform } from "@sprocket/lang";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@sprocket/ui/chrome/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@sprocket/ui/chrome/input-group";
import { store, useStudio } from "../../project/store.ts";
import { findBlocks, type BlockHit } from "./blockFind.ts";
import { openScript } from "../shell/dock/dock.ts";
import { useKeybindings } from "../../settings/keybindings.ts";
import { COMMANDS, hotkeysOf, shortcut } from "../shell/commands.ts";
import { browserHasFind, closeFind, setFind, useFind, useFindTarget, useTextView } from "./find.ts";
import { clearFind, countFind, findInCode, replaceInCode, stepFind } from "../scene/codeView.ts";
import { Hint } from "../../ui/Hint.tsx";
import { Toggle } from "../sidebar/SearchView.tsx";

const mac = () => keybindingPlatform() === "mac";

const HINT_KEY = "sprocket:find:browser-hint-seen";

function hintSeen() {
  try {
    return localStorage.getItem(HINT_KEY) === "1";
  } catch {
    return false;
  }
}

function jump(hit: BlockHit) {
  openScript(hit.ref.script.id);
  store.reveal(hit.ref.script.id, hit.blockId);
}

export function FindBar() {
  const { open, seq } = useFind();
  return open ? <Bar seq={seq} /> : null;
}

function Bar({ seq }: { seq: number }) {
  const project = useStudio((s) => s.project);
  const analyses = useStudio((s) => s.analyses);
  const activeScript = useStudio((s) => s.activeScript);
  const { query, replace, showReplace, matchCase, wholeWord, regex, everywhere } = useFind();
  const [index, setIndex] = useState(0);
  const [seenBefore] = useState(hintSeen);
  const mounted = useRef(true);
  const input = useRef<HTMLInputElement>(null);
  const scriptId = everywhere ? undefined : (activeScript ?? undefined);
  const target = useFindTarget(activeScript);
  const { view: textView, version } = useTextView(activeScript);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [seq]);

  const found = useMemo(
    () =>
      textView
        ? []
        : findBlocks(project, analyses, query, { matchCase, wholeWord, regex, scriptId }),
    [textView, project, analyses, query, matchCase, wholeWord, regex, scriptId],
  );
  const hits = found ?? [];

  // The code view searches its own text; the query and options are the same ones.
  const spec = useMemo(
    () => ({ search: query, caseSensitive: matchCase, wholeWord, regexp: regex }),
    [query, matchCase, wholeWord, regex],
  );
  const latestReplace = useEffectEvent(() => replace);
  useEffect(() => {
    if (textView) findInCode(textView, { ...spec, replace: latestReplace() });
  }, [textView, spec]);
  useEffect(() => {
    if (textView) findInCode(textView, { ...spec, replace }, false);
  }, [textView, spec, replace]);
  useEffect(
    () => () => {
      // The view may already be gone when the bar leaves with it.
      try {
        if (textView) clearFind(textView);
      } catch {}
    },
    [textView],
  );
  const inCode = useMemo(
    // The version changes with the code view's text and selection.
    () => (textView ? { ...countFind(textView, spec), version } : null),
    [textView, spec, version],
  );

  const canReplace = !!textView && !textView.state.readOnly;
  const replacing = canReplace && showReplace;

  const total = inCode ? inCode.total : hits.length;
  const current = inCode ? inCode.current : hits.length ? Math.min(index, hits.length - 1) : -1;
  const invalid = inCode ? !inCode.valid : found === null;

  const go = (to: number) => {
    if (textView) {
      stepFind(textView, to < current ? -1 : 1);
    } else {
      if (!hits.length) return;
      const next = (to + hits.length) % hits.length;
      setIndex(next);
      jump(hits[next]!);
    }
    // Revealing moves focus into the block or code; keep typing in the bar.
    requestAnimationFrame(() => requestAnimationFrame(() => input.current?.focus()));
  };

  const change = (update: Parameters<typeof setFind>[0]) => {
    setFind(update);
    setIndex(0);
  };

  const bindings = useKeybindings();
  const findHotkey = COMMANDS.find((c) => c.id === "editor.find");
  const usesBrowser =
    !!findHotkey && hotkeysOf(findHotkey, bindings).includes("Mod+F") && browserHasFind();
  const showHint = usesBrowser && !seenBefore;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Deferred so a Strict Mode remount doesn't count as closing.
      setTimeout(() => {
        if (mounted.current || !showHint) return;
        try {
          localStorage.setItem(HINT_KEY, "1");
        } catch {}
      }, 0);
    };
  }, [showHint]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const mod = mac() ? event.metaKey : event.ctrlKey;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeFind();
    } else if (canReplace && mod && event.altKey && event.code === "KeyF") {
      event.preventDefault();
      event.stopPropagation();
      setFind({ showReplace: true });
    } else if (usesBrowser && mod && !event.shiftKey && !event.altKey && event.key === "f") {
      // Leave the event alone so the browser opens its own Find.
      event.stopPropagation();
      closeFind();
    } else if (event.key === "F3" || (event.key === "Enter" && event.target === input.current)) {
      event.preventDefault();
      go(current + (event.shiftKey ? -1 : 1));
    }
  };

  const status = !query
    ? ""
    : invalid
      ? "Invalid regular expression"
      : !total
        ? "No results"
        : current >= 0
          ? `${current + 1} of ${total}`
          : `${total} ${total === 1 ? "result" : "results"}`;
  const matched = !textView && query && hits[current]?.text;

  const bar = (
    <div
      role="search"
      aria-label="Find"
      onKeyDown={onKeyDown}
      className={`absolute ${target ? "top-2 right-3" : "top-10 right-4"} z-30 grid w-80 max-w-[calc(100%-2rem)] gap-1.5 rounded-lg border bg-popover p-2 text-popover-fg shadow-lg`}
    >
      <div className="flex gap-1">
        {canReplace && (
          <Hint label={replacing ? "Hide replace" : "Show replace"}>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Toggle replace"
              aria-expanded={replacing}
              onClick={() => setFind({ showReplace: !showReplace })}
              className="h-auto self-stretch"
            >
              {replacing ? <RiArrowDownSLine /> : <RiArrowRightSLine />}
            </Button>
          </Hint>
        )}
        <div className="grid min-w-0 flex-1 gap-1.5">
          <div className="flex items-center gap-1">
            <InputGroup className="h-7">
              <InputGroupInput
                ref={input}
                value={query}
                onChange={(e) => change({ query: e.target.value })}
                placeholder={textView ? "Find in code" : "Find blocks"}
                aria-label="Find"
                aria-invalid={invalid}
                className="text-xs"
              />
              <InputGroupAddon align="inline-end" className="gap-0">
                <Toggle
                  label="Match case"
                  pressed={matchCase}
                  onChange={(v) => change({ matchCase: v })}
                >
                  Aa
                </Toggle>
                <Toggle
                  label="Match whole word"
                  pressed={wholeWord}
                  onChange={(v) => change({ wholeWord: v })}
                >
                  <span className="underline underline-offset-2">ab</span>
                </Toggle>
                <Toggle
                  label="Use regular expression"
                  pressed={regex}
                  onChange={(v) => change({ regex: v })}
                >
                  .*
                </Toggle>
              </InputGroupAddon>
            </InputGroup>
            <div className="flex items-center">
              <Hint label="Previous match (Shift+Enter)">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Previous match"
                  onClick={() => go(current - 1)}
                >
                  <RiArrowUpLine />
                </Button>
              </Hint>
              <Hint label="Next match (Enter)">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Next match"
                  onClick={() => go(current + 1)}
                >
                  <RiArrowDownLine />
                </Button>
              </Hint>
              <Hint label="Close (Escape)">
                <Button size="icon-sm" variant="ghost" aria-label="Close" onClick={closeFind}>
                  <RiCloseLine />
                </Button>
              </Hint>
            </div>
          </div>
          {replacing && (
            <div className="flex items-center gap-1">
              <InputGroup className="h-7">
                <InputGroupInput
                  value={replace}
                  onChange={(e) => setFind({ replace: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    if (textView) replaceInCode(textView, e.metaKey || e.ctrlKey);
                  }}
                  placeholder="Replace"
                  aria-label="Replace"
                  className="text-xs"
                />
              </InputGroup>
              <Hint label={!!total && "Replace (Enter)"}>
                <Button
                  size="xs"
                  variant="ghost"
                  disabledWhy={!total ? "Nothing to replace" : undefined}
                  onClick={() => textView && replaceInCode(textView, false)}
                >
                  Replace
                </Button>
              </Hint>
              <Hint label={!!total && `Replace all (${shortcut("Mod+Enter")})`}>
                <Button
                  size="xs"
                  variant="ghost"
                  disabledWhy={!total ? "Nothing to replace" : undefined}
                  onClick={() => textView && replaceInCode(textView, true)}
                >
                  All
                </Button>
              </Hint>
            </div>
          )}
        </div>
      </div>
      <div
        aria-live="polite"
        className={`px-0.5 text-[11px] ${invalid ? "text-destructive" : "text-muted-fg"}`}
      >
        {status}
        {matched && <span className="ml-1.5 font-mono opacity-80">{matched}</span>}
      </div>
      {(showHint || !textView) && (
        <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] text-muted-fg">
          {showHint ? (
            <span>Press {shortcut("Mod+F")} again for the browser's Find</span>
          ) : (
            <span />
          )}
          {!textView && (
            <Button
              size="xs"
              variant="ghost"
              aria-pressed={everywhere}
              onClick={() => change({ everywhere: !everywhere })}
              className="aria-pressed:bg-accent aria-pressed:text-fg"
            >
              {everywhere ? "All scripts" : "This script"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
  return target ? createPortal(bar, target) : bar;
}
