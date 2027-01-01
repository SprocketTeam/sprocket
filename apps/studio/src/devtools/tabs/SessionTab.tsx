import { RiDeleteBinLine, RiSendPlaneLine } from "@remixicon/react";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Button } from "@sprocket/ui/chrome/button";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { Input } from "@sprocket/ui/chrome/input";
import { ToggleGroup, ToggleGroupItem } from "@sprocket/ui/chrome/toggle-group";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import { allNodes, nodeSpec, type SceneNode } from "../../project/model.ts";
import { useStudio } from "../../project/store.ts";
import { currentSession, emitSignal } from "../../editor/scene/runner.ts";
import { clearDevLog, useDevLog, type DevEventKind } from "../events.ts";
import { Code, Note, Row, Rows, Section } from "../ui.tsx";
import { clock } from "../format.ts";

const KINDS: DevEventKind[] = ["signal", "run", "stop", "check", "note"];

export function SessionTab() {
  const running = useStudio((s) => s.running);
  return (
    <div className="grid max-w-6xl gap-5 xl:grid-cols-2">
      {running ? <LiveValues /> : <NotPlaying />}
      <EventLog />
    </div>
  );
}

function NotPlaying() {
  return (
    <Section title="Live values">
      <Empty className="rounded-md border border-dashed py-8">
        <EmptyDescription>Live values show while the app is playing.</EmptyDescription>
      </Empty>
    </Section>
  );
}

function LiveValues() {
  const live = useStudio((s) => s.live);
  const playing = useStudio((s) => s.playingScene);
  const root = useStudio((s) => s.project.scenes.find((x) => x.id === playing)?.root ?? null);
  const [filter, setFilter] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const session = currentSession();
  const shown = session?.playing;
  const nodes = allNodes(root).filter((n) =>
    n.name.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const node = nodes.find((n) => n.id === picked) ?? nodes[0];
  return (
    <Section
      title="Live values"
      actions={shown && <Badge variant="secondary">Showing {shown.name}</Badge>}
    >
      <Input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter nodes"
        className="h-7 text-xs"
      />
      <div className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-2">
        <Rows className="max-h-80 overflow-auto">
          {nodes.map((n) => (
            <Row key={n.id} onClick={() => setPicked(n.id)} active={n.id === node?.id}>
              <span className="truncate">{n.name}</span>
              <span className="ml-auto text-2xs text-muted-fg">{n.type}</span>
            </Row>
          ))}
        </Rows>
        {node && (
          <div className="flex min-w-0 flex-col gap-2">
            <Rows className="max-h-60 overflow-auto">
              {Object.entries(live?.[node.id] ?? {}).map(([prop, value]) => {
                const changed = JSON.stringify(value) !== JSON.stringify(node.props[prop]);
                return (
                  <Row key={prop}>
                    <Code>{prop}</Code>
                    <span
                      className={cn(
                        "ml-auto truncate font-mono text-[11px]",
                        changed ? "text-info" : "text-muted-fg",
                      )}
                    >
                      {JSON.stringify(value)}
                    </span>
                  </Row>
                );
              })}
            </Rows>
            <SendSignal node={node} />
          </div>
        )}
      </div>
    </Section>
  );
}

function SendSignal({ node }: { node: SceneNode }) {
  const signals = nodeSpec(node.type).signals;
  if (!signals.length) return <Note>{node.type} doesn't send signals.</Note>;
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="text-2xs text-muted-fg">Send</span>
      {signals.map((s) => (
        <Button
          key={s.name}
          size="xs"
          variant="outline"
          tooltip={
            s.params.length
              ? `Sends default values for ${s.params.map((p) => p.name).join(", ")}`
              : s.doc
          }
          onClick={() =>
            emitSignal(
              node.name,
              s.name,
              s.params.map((p) =>
                p.type.kind === "number" ? 0 : p.type.kind === "boolean" ? false : "",
              ),
            )
          }
        >
          <RiSendPlaneLine data-icon="inline-start" />
          {s.name}
        </Button>
      ))}
    </div>
  );
}

function EventLog() {
  const events = useDevLog();
  const [kinds, setKinds] = useState<string[]>(KINDS);
  const shown = events.filter((e) => kinds.includes(e.kind)).toReversed();
  return (
    <Section
      title="Events"
      actions={
        <Button size="icon-xs" variant="ghost" tooltip="Clear" onClick={clearDevLog}>
          <RiDeleteBinLine />
        </Button>
      }
    >
      <ToggleGroup
        multiple
        size="sm"
        variant="outline"
        value={kinds}
        onValueChange={(v) => setKinds(v as string[])}
      >
        {KINDS.map((k) => (
          <ToggleGroupItem key={k} value={k} className="h-6 px-2 text-2xs capitalize">
            {k}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {shown.length === 0 ? (
        <Note>Nothing yet. Run the app and use it; signals, runs and checks show up here.</Note>
      ) : (
        <Rows className="max-h-96 overflow-auto font-mono">
          {shown.map((e) => (
            <Row key={e.id}>
              <span className="w-14 shrink-0 text-2xs text-muted-fg">{clock(e.at)}</span>
              <Badge
                variant="outline"
                className="h-4 w-12 shrink-0 justify-center px-1 font-sans text-2xs"
              >
                {e.kind}
              </Badge>
              <span className="truncate text-[11px]">{e.text}</span>
              {e.detail && (
                <span className="ml-auto shrink-0 truncate text-2xs text-muted-fg">{e.detail}</span>
              )}
            </Row>
          ))}
        </Rows>
      )}
    </Section>
  );
}
