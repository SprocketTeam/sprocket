import { RiAlertLine, RiFileCodeLine, RiFolder3Line } from "@remixicon/react";
import { plural } from "@sprocket/lang";
import { useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxGroup,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
} from "@sprocket/ui/chrome/combobox";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { findFolder } from "../../project/folders.ts";
import { findScene, findScript, type Project } from "../../project/model.ts";
import { store, useStudio } from "../../project/store.ts";
import { copyText } from "../../ui/copy.ts";
import {
  inScope,
  problemPlaces,
  problemScope,
  useProblems,
  useQuestionProblem,
} from "../shell/problems.ts";
import { QUESTION_SCENE } from "../../project/builtInScenes.ts";
import { openScene } from "../scene/prefabMode.ts";
import { CodeSpans } from "./OutputPanel.tsx";
import { CreateVariableButton, CreateVariableItems } from "./CreateVariable.tsx";
import { describeProblem, reveal, scriptFile } from "./scriptRefs.ts";

const nameOfPlace = (project: Project, id: string) =>
  findScript(project, id)
    ? scriptFile(project, id)
    : (findFolder(project, id) ?? findScene(project, id))?.name;

/** Text that filters by message, and chips for the files and folders to look in. */
function ProblemsFilter({
  scope,
  problems,
  text,
  onText,
}: {
  scope: string[];
  problems: { scriptId: string }[];
  text: string;
  onText: (text: string) => void;
}) {
  const project = useStudio((s) => s.project);
  const [chips, setChips] = useState<HTMLElement | null>(null);
  const { files, folders } = problemPlaces(project, new Set(problems.map((p) => p.scriptId)));
  const label = (id: string) => nameOfPlace(project, id) ?? id;
  return (
    <Combobox<string, true>
      multiple
      value={scope}
      itemToLabel={label}
      onValueChange={(next) => {
        problemScope.set(next);
        if (next.length > scope.length) onText("");
      }}
      query={text}
      // Closing the list keeps what was typed, because it filters too.
      onQueryChange={(next, details) => details.reason === "input-change" && onText(next)}
    >
      <ComboboxChips
        ref={setChips}
        className="ml-auto max-h-7 w-72 min-w-24 flex-nowrap overflow-x-auto scrollbar-none"
      >
        {scope.map((id) => (
          <ComboboxChip key={id} value={id} removeLabel={`Remove ${label(id)}`}>
            <span className="max-w-28 truncate">{label(id)}</span>
          </ComboboxChip>
        ))}
        <ComboboxChipsInput
          placeholder={scope.length ? undefined : "Filter by text, file, or folder"}
          aria-label="Filter problems"
        />
      </ComboboxChips>
      <ComboboxContent anchor={chips} align="end">
        <ComboboxList>
          {folders.length > 0 && (
            <ComboboxGroup>
              <ComboboxLabel>Folders</ComboboxLabel>
              {folders.map(({ id, name }) => (
                <ComboboxItem key={id} value={id} label={name}>
                  <RiFolder3Line className="text-muted-fg" />
                  {name}
                </ComboboxItem>
              ))}
            </ComboboxGroup>
          )}
          <ComboboxGroup>
            <ComboboxLabel>Files</ComboboxLabel>
            {files.map(({ id, name }) => (
              <ComboboxItem key={id} value={id} label={name}>
                <RiFileCodeLine className="text-info" />
                {name}
              </ComboboxItem>
            ))}
          </ComboboxGroup>
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

export function ProblemsPanel() {
  const analyses = useStudio((s) => s.analyses);
  const project = useStudio((s) => s.project);
  const problems = useProblems();
  const picked = problemScope.useValue();
  // One that was deleted stops filtering.
  const scope = picked.filter((id) => nameOfPlace(project, id));
  const [filter, setFilter] = useState("");
  const fileOf = (scriptId: string) => scriptFile(project, scriptId);

  const needle = filter.trim().toLowerCase();
  const shownProblems = problems.filter(
    (p) =>
      inScope(project, p.scriptId, scope) &&
      (!needle || `${fileOf(p.scriptId)} ${p.message}`.toLowerCase().includes(needle)),
  );
  const scripts = Object.keys(analyses).length;
  const question = useQuestionProblem();
  const questionName = findScene(project, QUESTION_SCENE)?.name ?? "";
  const showQuestion =
    !!question &&
    !scope.length &&
    (!needle || `${questionName} ${question}`.toLowerCase().includes(needle));
  const total = problems.length + (question ? 1 : 0);

  return (
    <div className="flex size-full flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b px-2">
        <span className="min-w-0 truncate px-1 text-xs text-muted-fg">
          {plural(total, "problem")} across {plural(scripts, "checked script")}
        </span>
        <ProblemsFilter scope={scope} problems={problems} text={filter} onText={setFilter} />
      </div>
      <div className="min-h-0 flex-1 overflow-auto py-1 text-xs">
        {total === 0 ? (
          <Empty className="p-3">
            <EmptyDescription>No problems</EmptyDescription>
          </Empty>
        ) : shownProblems.length === 0 && !showQuestion ? (
          <p className="px-3 py-1 text-muted-fg">No matches</p>
        ) : (
          <ul>
            {showQuestion && (
              <li className="flex items-start hover:bg-accent/60">
                <button
                  type="button"
                  onClick={() => openScene(QUESTION_SCENE)}
                  className="flex min-w-0 flex-1 gap-2 px-3 py-0.5 text-left"
                >
                  <RiAlertLine className="mt-0.5 size-3.5 shrink-0 text-warning" />
                  <span className="w-20 shrink-0 truncate font-mono text-muted-fg">
                    {questionName}
                  </span>
                  <span>
                    <CodeSpans text={question} />
                  </span>
                </button>
              </li>
            )}
            {shownProblems.map((p, i) => (
              <li key={i} className="flex items-start hover:bg-accent/60">
                <ContextMenu>
                  <ContextMenuTrigger
                    render={
                      <button
                        type="button"
                        onClick={() => reveal(p.scriptId, p.blockId)}
                        className="flex min-w-0 flex-1 gap-2 px-3 py-0.5 text-left"
                      />
                    }
                  >
                    <RiAlertLine className="mt-0.5 size-3.5 shrink-0 text-warning" />
                    <span className="w-20 shrink-0 truncate font-mono text-muted-fg">
                      {fileOf(p.scriptId)}
                    </span>
                    <span>
                      <CodeSpans text={p.message} />
                    </span>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    <ContextMenuItem onClick={() => reveal(p.scriptId, p.blockId)}>
                      Show in Script
                    </ContextMenuItem>
                    {p.missing && <CreateVariableItems scriptId={p.scriptId} missing={p.missing} />}
                    {p.privateNode && (
                      <ContextMenuItem
                        onClick={() => store.makeNodePublic(p.scriptId, p.privateNode!)}
                      >
                        Make {p.privateNode} Public
                      </ContextMenuItem>
                    )}
                    <ContextMenuSeparator />
                    <ContextMenuItem
                      onClick={() => copyText(describeProblem(project, analyses[p.scriptId], p))}
                    >
                      Copy Problem
                    </ContextMenuItem>
                    <ContextMenuItem
                      onClick={() =>
                        copyText(
                          shownProblems
                            .map((q) => describeProblem(project, analyses[q.scriptId], q))
                            .join("\n"),
                        )
                      }
                    >
                      Copy All Problems
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
                {p.missing && <CreateVariableButton scriptId={p.scriptId} missing={p.missing} />}
                {p.privateNode && (
                  <Button
                    size="xs"
                    variant="outline"
                    className="mr-2 shrink-0"
                    onClick={() => store.makeNodePublic(p.scriptId, p.privateNode!)}
                  >
                    Make Public
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
