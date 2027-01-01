import { Badge } from "@sprocket/ui/chrome/badge";
import { Input } from "@sprocket/ui/chrome/input";
import * as Blockly from "blockly/core";
import { cn } from "@sprocket/ui/lib/utils";
import { useEffect, useState } from "react";
import { completionsAt, matchedText, rank, type Completion } from "../../blocks/completion.ts";
import {
  activeWorkspace,
  placementsAtSelection,
  pointOf,
  scriptOfWorkspace,
  type Placement,
} from "../../blocks/workspace.ts";
import { findScript, sceneInfo } from "../../project/model.ts";
import { store, useStudio } from "../../project/store.ts";
import { Code, Note, Row, Rows, Section } from "../ui.tsx";

interface Snapshot {
  scriptId?: string;
  scriptName?: string;
  blocks: number;
  focused: string;
  placements: Placement[];
}

// Blockly doesn't announce focus changes outside its own events, so this polls while open.
function useCanvas(): Snapshot | null {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  useEffect(() => {
    const read = () => {
      const workspace = activeWorkspace();
      if (!workspace) return setSnap(null);
      const scriptId = scriptOfWorkspace.get(workspace);
      const node = Blockly.getFocusManager().getFocusedNode();
      const focused =
        node instanceof Blockly.BlockSvg
          ? `Block ${node.type} “${node.toString(32)}”`
          : node instanceof Blockly.RenderedConnection
            ? `Connection on ${node.getSourceBlock().type}`
            : node instanceof Blockly.Field
              ? `Field ${node.name ?? ""} on ${node.getSourceBlock()?.type ?? "?"}`
              : node
                ? node.constructor.name
                : "Nothing";
      const next: Snapshot = {
        scriptId,
        scriptName: scriptId ? findScript(store.state.project, scriptId)?.script.name : undefined,
        blocks: workspace.getAllBlocks(false).length,
        focused,
        placements: placementsAtSelection(workspace),
      };
      setSnap((old) =>
        JSON.stringify(describe(old)) === JSON.stringify(describe(next)) ? old : next,
      );
    };
    read();
    const timer = setInterval(read, 400);
    return () => clearInterval(timer);
  }, []);
  return snap;
}

const describe = (s: Snapshot | null) =>
  s && { ...s, placements: s.placements.map((p) => `${p.mode}:${p.label}`) };

export function BlocksTab() {
  const canvas = useCanvas();
  return (
    <div className="grid max-w-6xl gap-5 xl:grid-cols-2">
      <div className="flex flex-col gap-5">
        <Section title="Active canvas">
          {canvas ? (
            <Rows>
              <Row>
                <span className="text-muted-fg">Script</span>
                <Code>{canvas.scriptName ? `${canvas.scriptName}.ts` : "?"}</Code>
                <span className="ml-auto text-muted-fg">{canvas.blocks} blocks</span>
              </Row>
              <Row>
                <span className="text-muted-fg">Focus</span>
                <span className="truncate">{canvas.focused}</span>
              </Row>
            </Rows>
          ) : (
            <Note>No block canvas is open.</Note>
          )}
        </Section>
        <Section title="Insert Block would go">
          {!canvas ? null : canvas.placements.length ? (
            <Rows>
              {canvas.placements.map((p, i) => (
                <Row key={i}>
                  <Badge
                    variant={p.mode === "add" ? "secondary" : "default"}
                    className="h-4 px-1 text-2xs"
                  >
                    {p.mode}
                  </Badge>
                  <span className="truncate">{p.label}</span>
                  {i === 0 && <span className="ml-auto text-2xs text-muted-fg">default</span>}
                </Row>
              ))}
            </Rows>
          ) : (
            <Note>
              Nothing selected, so Insert Block does nothing here. Add Block would make a new block.
            </Note>
          )}
        </Section>
      </div>
      <SearchLab canvas={canvas} />
    </div>
  );
}

function SearchLab({ canvas }: { canvas: Snapshot | null }) {
  const [query, setQuery] = useState("");
  const [placementIndex, setPlacementIndex] = useState(-1);
  const placements = canvas?.placements ?? [];
  const placement = placements[placementIndex];
  const scriptId = canvas?.scriptId;
  const project = useStudio((s) => s.project);
  const analyses = useStudio((s) => s.analyses);
  const recency = useStudio((s) => s.recency);
  const results = (() => {
    if (!scriptId) return [];
    const ref = findScript(project, scriptId);
    const analysis = analyses[scriptId];
    if (!ref || !analysis) return [];
    const point = placement ? pointOf(placement.target) : { kind: "top" as const };
    const set = completionsAt(
      ref.script.program,
      analysis.checked,
      point,
      sceneInfo(project, ref.scene, ref.node),
    );
    return rank(set, query, recency).slice(0, 40);
  })();

  return (
    <Section title="Search lab">
      <Note>
        Ranks blocks the way the add-block menu does, with the text the search box would show.
      </Note>
      <div className="flex flex-wrap gap-1">
        <PlaceChip active={placementIndex < 0} onClick={() => setPlacementIndex(-1)}>
          New block
        </PlaceChip>
        {placements.map((p, i) => (
          <PlaceChip key={i} active={placementIndex === i} onClick={() => setPlacementIndex(i)}>
            {p.label}
          </PlaceChip>
        ))}
      </div>
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={scriptId ? "Type like you would in the menu" : "Open a script first"}
        disabled={!scriptId}
        className="h-7 font-mono text-xs"
      />
      <Rows className="max-h-96 overflow-auto">
        {results.map((item, i) => (
          <Row key={`${item.key}:${i}`}>
            <span className="w-5 shrink-0 text-right text-2xs text-muted-fg tabular-nums">
              {i + 1}
            </span>
            <Ghost item={item} query={query} />
            <span className="ml-auto shrink-0 text-2xs text-muted-fg">
              tier {item.tier} / {item.detail}
            </span>
          </Row>
        ))}
        {scriptId && results.length === 0 && <Row>No matches</Row>}
      </Rows>
    </Section>
  );
}

function PlaceChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-5 max-w-48 truncate rounded-sm px-1.5 text-2xs",
        active ? "bg-primary/15 text-primary" : "bg-muted text-muted-fg hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

function Ghost({ item, query }: { item: Completion; query: string }) {
  const match = query ? matchedText(item, query) : null;
  if (!match) return <span className="truncate font-mono text-[11px]">{item.label}</span>;
  const q = query.trim();
  const inPlace =
    match.start >= 0 && match.text.toLowerCase().startsWith(q.toLowerCase(), match.start);
  return (
    <span className="flex min-w-0 items-baseline gap-2 font-mono text-[11px]">
      <span className="truncate">{item.label}</span>
      <span className="truncate text-muted-fg">
        {inPlace ? (
          <>
            {match.text.slice(0, match.start)}
            <mark className="bg-transparent text-fg underline">{q}</mark>
            {match.text.slice(match.start + q.length)}
          </>
        ) : (
          <>→ {match.text}</>
        )}
      </span>
    </span>
  );
}
