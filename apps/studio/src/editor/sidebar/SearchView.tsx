import { cn } from "@sprocket/ui/lib/utils";
import { plural } from "@sprocket/lang";
import { RiArrowRightSLine, RiCheckDoubleLine, RiFindReplaceLine } from "@remixicon/react";
import { useDebouncedValue } from "@tanstack/react-pacer";
import { useEffect, useMemo, useRef, useState } from "react";
import { RowList, RowListItem } from "@sprocket/ui/chrome/row-list";
import type { PickRow } from "@sprocket/ui/lib/row-list";
import { Button } from "@sprocket/ui/chrome/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@sprocket/ui/chrome/context-menu";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@sprocket/ui/chrome/input-group";
import { SidebarMenuAction, SidebarMenuButton } from "@sprocket/ui/chrome/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@sprocket/ui/chrome/tooltip";
import { isPrefab, sceneKind, sceneWord, type Project } from "../../project/model.ts";
import type { PropMatch, PropResult, SceneNameResult } from "../../project/propSearch.ts";
import { projectSceneWord, projectPrefabWord } from "../../project/appProject.ts";
import { useStudio } from "../../project/store.ts";
import { NodeIcon, SceneIcon } from "../scene/NodeIcon.tsx";
import { SideViewFrame } from "../panels/hierarchy/ScenePanel.tsx";
import {
  findMatches,
  findNodeMatches,
  jumpToMatch,
  jumpToNode,
  jumpToScene,
  replaceMatches,
  type ReplaceScope,
  validPattern,
  type Match,
  type Result,
} from "./search.ts";
import { copyText } from "../../ui/copy.ts";
import { Hint, PointerHint } from "../../ui/Hint.tsx";
import { openScript } from "../shell/dock/dock.ts";

const MAX_RESULTS = 5000;

export function SearchView({ active }: { active: boolean }) {
  const project = useStudio((s) => s.project);
  const analyses = useStudio((s) => s.analyses);
  const [query, setQuery] = useState("");
  const [searched] = useDebouncedValue(query, { wait: 150 });
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [regex, setRegex] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [replacement, setReplacement] = useState("");
  const [skipped, setSkipped] = useState({ count: 0, query: "", replacement: "" });
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (active) input.current?.select();
  }, [active]);

  const options = { matchCase, wholeWord, regex };
  const results = useMemo(
    () =>
      findMatches(project, analyses, searched, { matchCase, wholeWord, regex, limit: MAX_RESULTS }),
    [project, analyses, searched, matchCase, wholeWord, regex],
  );
  const scriptCount = results.reduce((n, r) => n + r.matches.length, 0);

  const found = useMemo(
    () => findNodeMatches(project, searched, { matchCase, wholeWord, regex }),
    [project, searched, matchCase, wholeWord, regex],
  );
  const scenes = useMemo(
    () => capScenes(groupByScene(found.nodes, found.scenes), MAX_RESULTS - scriptCount),
    [found, scriptCount],
  );

  const nodeCount = scenes.reduce((n, g) => n + sceneCount(g), 0);
  const count = scriptCount + nodeCount;
  const capped = count >= MAX_RESULTS;
  const where = [
    results.length ? `${plural(results.length, "script")}` : "",
    scenes.length ? `${plural(scenes.length, projectSceneWord(project))}` : "",
  ].filter(Boolean);
  const replace = (scope: ReplaceScope = {}) =>
    setSkipped({
      count: replaceMatches(searched, replacement, options, scope),
      query: searched,
      replacement,
    });
  const skippedNow =
    replacing && skipped.query === searched && skipped.replacement === replacement
      ? skipped.count
      : 0;
  const rows = useMemo(() => toRows(results, scenes, closed), [results, scenes, closed]);
  const toggle = (key: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <SideViewFrame>
      <div className="grid gap-1.5 px-3 pb-2">
        <div className="flex items-center gap-1">
          <InputGroup className="h-7 flex-1">
            <InputGroupInput
              ref={input}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search"
              className="text-xs"
            />
            <InputGroupAddon align="inline-end" className="gap-0">
              <Toggle label="Match case" pressed={matchCase} onChange={setMatchCase}>
                Aa
              </Toggle>
              <Toggle label="Match whole word" pressed={wholeWord} onChange={setWholeWord}>
                <span className="underline underline-offset-2">ab</span>
              </Toggle>
              <Toggle label="Use regular expression" pressed={regex} onChange={setRegex}>
                .*
              </Toggle>
            </InputGroupAddon>
          </InputGroup>
          <Hint label="Replace">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Replace"
              aria-pressed={replacing}
              onClick={() => setReplacing(!replacing)}
              className="aria-pressed:bg-fg aria-pressed:text-background hover:aria-pressed:bg-fg/80!"
            >
              <RiFindReplaceLine />
            </Button>
          </Hint>
        </div>
        {replacing && (
          <div className="flex items-center gap-1">
            <InputGroup className="h-7 flex-1">
              <InputGroupInput
                value={replacement}
                onChange={(e) => setReplacement(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && count > 0 && replace()}
                placeholder="Replace"
                aria-label="Replace"
                className="text-xs"
              />
            </InputGroup>
            <Hint label={!!count && "Replace All"}>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Replace All"
                disabledWhy={!count ? "Nothing to replace" : undefined}
                onClick={() => replace()}
              >
                <RiCheckDoubleLine />
              </Button>
            </Hint>
          </div>
        )}
        {searched && (
          <p className="text-[11px] text-muted-fg">
            {count
              ? `${capped ? `${MAX_RESULTS.toLocaleString()}+ results` : plural(count, "result")} in ${where.join(" and ")}`
              : validPattern(searched, regex)
                ? "No results"
                : "Invalid regular expression"}
          </p>
        )}
        {skippedNow > 0 && (
          <p className="text-[11px] text-muted-fg">
            Skipped {plural(skippedNow, "match", "matches")} where the new name or value isn't valid
            or is already taken
          </p>
        )}
      </div>
      <ResultList
        rows={rows}
        project={project}
        replacing={replacing}
        replace={replace}
        toggle={toggle}
      />
    </SideViewFrame>
  );
}

type Row =
  | { kind: "script"; key: string; result: Result; open: boolean }
  | { kind: "line"; key: string; result: Result; match: Match }
  | { kind: "scene"; key: string; group: SceneResults; open: boolean }
  | { kind: "sceneName"; key: string; group: SceneResults; name: SceneNameResult }
  | { kind: "node"; key: string; result: PropResult }
  | { kind: "prop"; key: string; result: PropResult; match: PropMatch };

const HEADER_HEIGHT = 24;
const ITEM_HEIGHT = 29;

function toRows(results: Result[], scenes: SceneResults[], closed: ReadonlySet<string>): Row[] {
  const rows: Row[] = [];
  for (const result of results) {
    const key = `script:${result.script.id}`;
    const open = !closed.has(key);
    rows.push({ kind: "script", key, result, open });
    if (!open) continue;
    for (const match of result.matches)
      rows.push({ kind: "line", key: `${key}:${match.line}`, result, match });
  }
  for (const group of scenes) {
    const key = `scene:${group.scene.id}`;
    const open = !closed.has(key);
    rows.push({ kind: "scene", key, group, open });
    if (!open) continue;
    if (group.name) rows.push({ kind: "sceneName", key: `${key}:name`, group, name: group.name });
    for (const result of group.nodes) {
      const nodeKey = `${key}:${result.node.id}`;
      rows.push({ kind: "node", key: nodeKey, result });
      for (const match of result.matches)
        rows.push({ kind: "prop", key: `${nodeKey}:${match.key}`, result, match });
    }
  }
  return rows;
}

function rowLabel(row: Row): string {
  switch (row.kind) {
    case "script":
      return row.result.script.name;
    case "line":
      return row.match.text.trim();
    case "scene":
    case "sceneName":
      return row.group.scene.name;
    case "node":
      return row.result.node.name;
    case "prop":
      return row.match.label;
  }
}

const isHeader = (row: Row) => row.kind === "script" || row.kind === "scene";

function depthOf(row: Row) {
  if (isHeader(row)) return 0;
  return row.kind === "prop" ? 2 : 1;
}

function ResultList({
  rows,
  project,
  replacing,
  replace,
  toggle,
}: {
  rows: Row[];
  project: Project;
  replacing: boolean;
  replace: (scope: ReplaceScope) => void;
  toggle: (key: string) => void;
}) {
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const byKey = useMemo(() => new Map(rows.map((row) => [row.key, row])), [rows]);
  const pickRows = useMemo(
    () =>
      rows.map((row): PickRow => ({
        key: row.key,
        label: rowLabel(row),
        depth: depthOf(row),
        open: "open" in row ? row.open : undefined,
      })),
    [rows],
  );
  const menuRow = byKey.get(menuFor ?? "");
  return (
    <ContextMenu
      onTarget={(target) =>
        setMenuFor(target.closest<HTMLElement>("[data-row]")?.dataset.row ?? null)
      }
    >
      <ContextMenuTrigger
        render={
          <RowList
            role="tree"
            aria-label="Results"
            rows={pickRows}
            rowHeight={(key) => (isHeader(byKey.get(key)!) ? HEADER_HEIGHT : ITEM_HEIGHT)}
            onOpenChange={(keys) => keys.forEach(toggle)}
            className="scroll-fade min-h-0 flex-1 overflow-auto"
          >
            {({ key, place: { style, ...aria } }) => (
              <div role="presentation" data-row={key} style={style}>
                <RowView
                  row={byKey.get(key)!}
                  aria={aria}
                  project={project}
                  replacing={replacing}
                  replace={replace}
                  toggle={toggle}
                />
              </div>
            )}
          </RowList>
        }
      />
      {menuRow && <RowMenu row={menuRow} replacing={replacing} replace={replace} />}
    </ContextMenu>
  );
}

function RowMenu({
  row,
  replacing,
  replace,
}: {
  row: Row;
  replacing: boolean;
  replace: (scope: ReplaceScope) => void;
}) {
  const copy = (label: string, text: string) => (
    <ContextMenuItem onClick={() => copyText(text)}>{label}</ContextMenuItem>
  );
  const open = (run: () => void, label = "Open") => (
    <ContextMenuItem onClick={run}>{label}</ContextMenuItem>
  );
  const replaceAll = (label: string, scope: ReplaceScope) =>
    replacing && <ContextMenuItem onClick={() => replace(scope)}>{label}</ContextMenuItem>;
  const items = () => {
    switch (row.kind) {
      case "script": {
        const { script } = row.result;
        return (
          <>
            {open(() => openScript(script.id))}
            {replaceAll("Replace All in Script", { scriptId: script.id })}
            <ContextMenuSeparator />
            {copy("Copy Name", `${script.name}.ts`)}
          </>
        );
      }
      case "line": {
        const { match, result } = row;
        return (
          <>
            {open(() => jumpToMatch(result, match))}
            <ContextMenuSeparator />
            {copy("Copy Line", match.text.trim())}
            {copy("Copy Match", match.text.slice(match.start, match.end))}
          </>
        );
      }
      case "scene":
      case "sceneName": {
        const { scene } = row.group;
        return (
          <>
            {open(() => jumpToScene(scene))}
            {replaceAll(`Replace All in ${sceneWord(sceneKind(scene), { capital: true })}`, {
              sceneId: scene.id,
            })}
            <ContextMenuSeparator />
            {copy("Copy Name", scene.name)}
          </>
        );
      }
      case "node":
      case "prop": {
        const { scene, node } = row.result;
        return (
          <>
            {open(() => jumpToNode(row.result), "Select")}
            {replaceAll("Replace All in Node", { sceneId: scene.id, nodeId: node.id })}
            <ContextMenuSeparator />
            {copy("Copy Name", node.name)}
          </>
        );
      }
    }
  };
  return <ContextMenuContent>{items()}</ContextMenuContent>;
}

type Aria = Pick<React.AriaAttributes, "aria-level" | "aria-posinset" | "aria-setsize">;

function RowView({
  row,
  aria,
  project,
  replacing,
  replace,
  toggle,
}: {
  row: Row;
  aria: Aria;
  project: Project;
  replacing: boolean;
  replace: (scope: ReplaceScope) => void;
  toggle: (key: string) => void;
}) {
  const shared = { id: row.key, aria };
  const action = (label: string, scope: ReplaceScope) =>
    replacing ? { label, run: () => replace(scope) } : undefined;
  switch (row.kind) {
    case "script": {
      const { node, script, matches } = row.result;
      return (
        <GroupHeader {...shared} open={row.open} onToggle={() => toggle(row.key)}>
          <NodeIcon type={node.type} />
          <span className="truncate">{script.name}.ts</span>
          <CountBadge count={matches.length} />
        </GroupHeader>
      );
    }
    case "line": {
      const { result, match } = row;
      return (
        <ResultRow
          {...shared}
          className="pl-7 font-mono"
          hint={`Line ${match.line}`}
          onOpen={() => jumpToMatch(result, match)}
          action={
            match.id
              ? action(`Replace on line ${match.line}`, {
                  scriptId: result.script.id,
                  ownerId: match.id,
                })
              : undefined
          }
        >
          <MatchText match={match} />
        </ResultRow>
      );
    }
    case "scene": {
      const { scene } = row.group;
      return (
        <GroupHeader {...shared} open={row.open} onToggle={() => toggle(row.key)}>
          <SceneIcon type={sceneKind(scene)} />
          <span className="truncate">{scene.name}</span>
          {isPrefab(project, scene) && (
            <span className="text-2xs text-muted-fg">
              {projectPrefabWord(project, { capital: true })}
            </span>
          )}
          <CountBadge count={sceneCount(row.group)} />
        </GroupHeader>
      );
    }
    case "sceneName": {
      const { scene } = row.group;
      const { match } = row.name;
      return (
        <ResultRow
          {...shared}
          className="pl-4 font-mono"
          onOpen={() => jumpToScene(scene)}
          action={action(`Replace in ${sceneWord(sceneKind(scene))} name`, {
            sceneId: scene.id,
            key: match.key,
          })}
        >
          <PropText match={match} />
        </ResultRow>
      );
    }
    case "node": {
      const { node } = row.result;
      return (
        <ResultRow {...shared} className="pl-4" onOpen={() => jumpToNode(row.result)}>
          <NodeIcon type={node.type} />
          <span className="truncate">{node.name}</span>
        </ResultRow>
      );
    }
    case "prop": {
      const { result, match } = row;
      return (
        <ResultRow
          {...shared}
          className="pl-9 font-mono"
          onOpen={() => jumpToNode(result)}
          action={action(`Replace in ${match.key}`, {
            sceneId: result.scene.id,
            nodeId: result.node.id,
            key: match.key,
          })}
        >
          <PropText match={match} />
        </ResultRow>
      );
    }
  }
}

function ResultRow({
  id,
  aria,
  hint,
  className,
  onOpen,
  action,
  children,
}: {
  id: string;
  aria: Aria;
  hint?: string;
  className: string;
  onOpen: () => void;
  action?: { label: string; run: () => void };
  children: React.ReactNode;
}) {
  return (
    <div className="group/menu-item relative px-1">
      <PointerHint label={hint}>
        <RowListItem
          value={id}
          render={<SidebarMenuButton size="sm" />}
          role="treeitem"
          {...aria}
          className={cn("text-xs", className, action && "pr-7")}
          onClick={onOpen}
        >
          {children}
        </RowListItem>
      </PointerHint>
      {action && (
        <Hint label="Replace">
          <SidebarMenuAction
            showOnHover
            tabIndex={-1}
            aria-label={action.label}
            onClick={action.run}
            className="right-2"
          >
            <RiFindReplaceLine />
          </SidebarMenuAction>
        </Hint>
      )}
    </div>
  );
}

function GroupHeader({
  id,
  aria,
  open,
  onToggle,
  children,
}: {
  id: string;
  aria: Aria;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <RowListItem
      value={id}
      render={<button type="button" />}
      role="treeitem"
      {...aria}
      aria-expanded={open}
      onClick={onToggle}
      className="group/result flex h-6 w-full items-center gap-1 px-1 text-xs outline-none hover:bg-accent focus-visible:bg-accent"
    >
      <RiArrowRightSLine className="size-4 shrink-0 text-muted-fg transition-transform group-aria-expanded/result:rotate-90" />
      {children}
    </RowListItem>
  );
}

function CountBadge({ count }: { count: number }) {
  return (
    <span className="ml-auto rounded-full bg-muted px-1.5 text-2xs text-muted-fg">{count}</span>
  );
}

export function Toggle({
  label,
  pressed,
  onChange,
  children,
}: {
  label: string;
  pressed: boolean;
  onChange: (pressed: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <InputGroupButton
            size="icon-xs"
            aria-label={label}
            aria-pressed={pressed}
            onClick={() => onChange(!pressed)}
            className="font-mono text-[11px] aria-pressed:bg-fg aria-pressed:text-background hover:aria-pressed:bg-fg/80!"
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function MatchText({ match }: { match: Match }) {
  const indent = match.text.length - match.text.trimStart().length;
  const from = Math.max(indent, match.start - 12);
  return (
    <span className="truncate">
      {from > indent && "…"}
      {match.text.slice(from, match.start)}
      <mark className="rounded-xs bg-primary/30 text-fg">
        {match.text.slice(match.start, match.end)}
      </mark>
      {match.text.slice(match.end)}
    </span>
  );
}

interface SceneResults {
  scene: PropResult["scene"];
  name?: SceneNameResult;
  nodes: PropResult[];
}

function groupByScene(results: PropResult[], names: SceneNameResult[]): SceneResults[] {
  const groups = new Map<string, SceneResults>();
  const of = (scene: PropResult["scene"]) => {
    const group = groups.get(scene.id) ?? { scene, nodes: [] };
    groups.set(scene.id, group);
    return group;
  };
  for (const name of names) of(name.scene).name = name;
  for (const result of results) of(result.scene).nodes.push(result);
  return [...groups.values()];
}

function sceneCount({ name, nodes }: SceneResults) {
  return nodes.reduce((n, r) => n + r.matches.length, 0) + (name ? 1 : 0);
}

function capScenes(groups: SceneResults[], limit: number): SceneResults[] {
  const kept: SceneResults[] = [];
  let left = limit;
  for (const group of groups) {
    if (left <= 0) break;
    const name = group.name && left-- > 0 ? group.name : undefined;
    const nodes: PropResult[] = [];
    for (const result of group.nodes) {
      if (left <= 0) break;
      const matches = result.matches.slice(0, left);
      left -= matches.length;
      nodes.push({ ...result, matches });
    }
    kept.push({ ...group, name, nodes });
  }
  return kept;
}

function PropText({ match }: { match: PropMatch }) {
  const from = Math.max(0, match.start - 12);
  return (
    <span className="truncate">
      <span className="text-muted-fg">{match.label} </span>
      {from > 0 && "…"}
      {match.text.slice(from, match.start)}
      <mark className="rounded-xs bg-primary/30 text-fg">
        {match.text.slice(match.start, match.end)}
      </mark>
      {match.text.slice(match.end)}
    </span>
  );
}
