import { getLanguage, plural, type ViewLanguage } from "@sprocket/lang";
import type { IDockviewPanelProps } from "dockview-react";
import { RiAlertLine, RiFileAddLine } from "@remixicon/react";
import { Fragment, lazy, Suspense, useEffect, useRef, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { Button } from "@sprocket/ui/chrome/button";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { Tabs, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { findScript, locateNode } from "../../project/model.ts";
import { openScript, pinScript, workspaceViews } from "../shell/dock/dock.ts";
import { registerFindTarget } from "../canvas/find.ts";
import { store, useStudio } from "../../project/store.ts";
import { fileCrumbs } from "./crumbs.ts";
import { PathCrumbs } from "./PathCrumbs.tsx";
import { BlockEditor } from "../canvas/BlockEditor.tsx";
import { Boundary } from "../../ui/Boundary.tsx";
import { Hint } from "../../ui/Hint.tsx";
import { useKeybindings } from "../../settings/keybindings.ts";
import { registerCloseGuard } from "../shell/closeGuard.ts";
import { savedScript, scriptUnsaved } from "../../project/savedScripts.ts";
import { saveFileNow } from "../projects/actions.ts";
import { keysOf } from "../shell/commands.ts";
import { showSymbol, symbolTrail } from "../shell/goTo.ts";
import { showProblems } from "../shell/problems.ts";
import {
  BLOCKS,
  focusEditor,
  allViews,
  blockLineWaits,
  pickView,
  rememberScriptView,
  revealBlockLine,
  revealShowsBlocks,
  scriptViews,
  viewOf,
} from "./scriptView.ts";

// CodeMirror loads only once someone opens a text view.
const TextView = lazy(() => import("../scene/TextView.tsx").then((m) => ({ default: m.TextView })));

type Params = { scriptId?: string; transient?: boolean; view?: string };

export function ScriptPanel({ params, api }: IDockviewPanelProps<Params>) {
  const scriptId = params.scriptId ?? "";
  const project = useStudio((s) => s.project);
  const ref = findScript(project, scriptId);
  const problems = useStudio((s) => s.analyses[scriptId]?.checked.diagnostics.length ?? 0);
  useStudio((s) => s.owner);
  const textAllowed = workspaceViews().typescript;
  const views = scriptViews(textAllowed);
  const reload = useStudio((s) => s.reloads[scriptId] ?? 0);
  const selected = useStudio((s) => s.selectedBlock);
  const aliases = useStudio((s) => s.analyses[scriptId]?.aliases);
  const bindings = useKeybindings();
  const switchKeys = keysOf("script.view.next", bindings);

  // The panel's params remember the view; commands change them from outside.
  const [view, setView] = useState(params.view ?? viewOf(ref?.script));
  const [paramView, setParamView] = useState(params.view);
  if (params.view !== paramView) {
    setParamView(params.view);
    if (params.view) setView(params.view);
  }
  // A revealed block needs the canvas, whichever view asked; that includes the reveal that opened the tab.
  const reveal = useStudio((s) => s.reveal);
  const [revealSeq, setRevealSeq] = useState(() =>
    revealShowsBlocks(reveal, scriptId) ? undefined : reveal?.seq,
  );
  if (reveal?.seq !== revealSeq) {
    setRevealSeq(reveal?.seq);
    if (revealShowsBlocks(reveal, scriptId)) setView(BLOCKS);
  }
  useEffect(() => {
    if (params.view !== view) api.updateParameters({ view });
  }, [api, params.view, view]);
  const shown = pickView(view, allViews(textAllowed));
  // Code opens at the block that was selected on the canvas, unless it was opened to show another.
  const last = useRef(shown);
  useEffect(() => {
    const before = last.current;
    last.current = shown;
    if (before === shown) return;
    const { selectedBlock } = store.state;
    if (before === BLOCKS && selectedBlock?.scriptId === scriptId && !blockLineWaits(scriptId))
      revealBlockLine(scriptId, selectedBlock.blockId);
  }, [shown, scriptId]);
  useEffect(() => registerCloseGuard(api.id, scriptCloseGuard(scriptId)), [api.id, scriptId]);
  const language = shown === BLOCKS ? undefined : (getLanguage(shown) as ViewLanguage | undefined);
  const editorKey = `${language ? "text" : "blocks"}:${scriptId}`;
  useEffect(() => {
    if (api.isActive) focusEditor(editorKey);
    const sub = api.onDidActiveChange(({ isActive }) => isActive && focusEditor(editorKey));
    return () => sub.dispose();
  }, [api, editorKey]);

  if (!ref) {
    const node = locateNode(project, scriptId)?.node;
    if (!node)
      return (
        <Empty className="size-full">
          <EmptyDescription>This script doesn't exist anymore.</EmptyDescription>
        </Empty>
      );
    return (
      <Empty className="size-full">
        <EmptyDescription>
          <span className="font-mono">{node.name}</span> doesn't have a script yet.
        </EmptyDescription>
        <Button
          onClick={() => {
            const id = store.addScript(node.id);
            if (!id) return;
            openScript(id);
            api.close();
          }}
        >
          <RiFileAddLine /> Add a script
        </Button>
      </Empty>
    );
  }

  // Doing anything in a transient tab keeps it, like VS Code.
  const keep = params.transient ? () => pinScript(scriptId) : undefined;
  const name = `${ref.script.name}${language?.extension ?? ".ts"}`;
  const crumbs = ref.file
    ? fileCrumbs(project, { id: ref.file.id, name, folder: ref.file.folder })
    : [{ name }];
  const trail =
    selected?.scriptId === scriptId
      ? symbolTrail(ref.script.program, selected.blockId, aliases)
      : [];
  return (
    <div className="flex size-full flex-col" onPointerDownCapture={keep} onKeyDownCapture={keep}>
      <div className="flex h-9 shrink-0 items-center gap-2 border-b px-2 text-xs">
        <span className="flex min-w-0 items-center font-mono text-muted-fg">
          <PathCrumbs crumbs={crumbs} />
          {trail.map((symbol) => (
            <Fragment key={symbol.id}>
              <span aria-hidden>&nbsp;›&nbsp;</span>
              <Hint label={`Go to ${symbol.name}`}>
                <button
                  type="button"
                  className="truncate rounded-sm outline-none hover:text-fg focus-visible:ring-1 focus-visible:ring-ring"
                  onClick={() => showSymbol(ref.script, symbol)}
                >
                  {symbol.name}
                </button>
              </Hint>
            </Fragment>
          ))}
          {language && !language.parse && <span className="shrink-0">&nbsp;(read-only)</span>}
        </span>
        <span className="ml-auto" />
        {problems > 0 && (
          <Button
            size="sm"
            variant="ghost"
            className="bg-warning/20 hover:bg-warning/10 text-warning"
            onClick={() => showProblems(scriptId)}
          >
            <RiAlertLine data-icon="inline-start" />
            {plural(problems, "problem")}
          </Button>
        )}
        {views.length > 1 && (
          <Hint label={switchKeys && `Switch view (${switchKeys})`}>
            <Tabs
              value={shown}
              onValueChange={(value) => {
                rememberScriptView(String(value));
                setView(String(value));
              }}
            >
              <TabsList variant="segmented" aria-label="View">
                {views.map((v) => (
                  <TabsTrigger key={v.id} value={v.id}>
                    {v.name}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </Hint>
        )}
      </div>
      <div ref={(el) => registerFindTarget(scriptId, el!)} className="relative min-h-0 flex-1">
        <div className={cn("size-full", language && "hidden")}>
          <Boundary
            name="Block canvas"
            noun="canvas"
            crashId={`canvas:${scriptId}`}
            resetKeys={[scriptId, reload]}
          >
            <BlockEditor scriptId={scriptId} />
          </Boundary>
        </div>
        {language && (
          <Boundary name={`${language.name} view`} noun="view" resetKeys={[scriptId, reload]}>
            <Suspense fallback={null}>
              <TextView scriptId={scriptId} language={language} />
            </Suspense>
          </Boundary>
        )}
      </div>
    </div>
  );
}

// Like VS Code: Save writes this script to the project's file, Don't Save puts it back as saved.
function scriptCloseGuard(scriptId: string) {
  const current = () => findScript(store.state.project, scriptId);
  const unsaved = () => {
    const script = current()?.script;
    return !!script && scriptUnsaved(store.state.workspace, script) === true;
  };
  return {
    get name() {
      return `${current()?.script.name ?? "Script"}.ts`;
    },
    unsaved,
    save: async () => {
      await saveFileNow(scriptId);
      return !unsaved();
    },
    discard: () => {
      const was = savedScript(store.state.workspace, scriptId);
      if (was) store.restoreScript(scriptId, undefined, was);
    },
  };
}
