import { RiArrowDownLine, RiArrowUpLine, RiDeleteBinLine } from "@remixicon/react";
import { CodeBlock } from "@sprocket/ui/chrome/code-block";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { InputGroup } from "@sprocket/ui/chrome/input-group";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@sprocket/ui/chrome/resizable";
import { RowList, RowListItem, type PlacedRow } from "@sprocket/ui/chrome/row-list";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { Toolbar, ToolbarButton, ToolbarInput } from "@sprocket/ui/chrome/toolbar";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import { HighlightedCode } from "../../ui/HighlightedCode.tsx";
import { useExtensions } from "../installed.ts";
import { clearMessages, useMessages, type MessageLine } from "../messages.ts";

const ALL = "all";
const ROW = 24;

const clock = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  fractionalSecondDigits: 3,
  hourCycle: "h23",
});

/** What extensions and the studio say to each other. */
export function Messages({ shown: watching }: { shown: boolean }) {
  const names = new Map(useExtensions().map((e) => [e.id, e.name]));
  const messages = useMessages(watching);
  const [from, setFrom] = useState(ALL);
  const [filter, setFilter] = useState("");
  // The message itself, so its details stay when newer ones push it out.
  const [picked, setPicked] = useState<MessageLine | null>(null);
  const nameOf = (id: string) => (id === ALL ? "All extensions" : (names.get(id) ?? id));
  const ids = [
    ...new Set([
      ...names.keys(),
      ...messages.map((m) => m.extension),
      ...(from === ALL ? [] : [from]),
    ]),
  ];
  const query = filter.trim().toLowerCase();
  const shown = messages.filter(
    (m) =>
      (from === ALL || m.extension === from) &&
      (!query ||
        `${nameOf(m.extension)} ${m.kind}\n${m.text}\n${m.detail}`.toLowerCase().includes(query)),
  );
  const byKey = new Map(shown.map((m) => [String(m.id), m]));
  return (
    <div className="flex size-full min-h-0 flex-col">
      <Toolbar aria-label="Message tools" className="h-9 shrink-0 gap-2 border-b px-2">
        <Select value={from} onValueChange={(id) => id !== null && setFrom(id)}>
          <SelectTrigger size="sm" aria-label="Extension">
            <SelectValue>{nameOf}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {[ALL, ...ids.toSorted((a, b) => nameOf(a).localeCompare(nameOf(b)))].map((id) => (
              <SelectItem key={id} value={id}>
                {nameOf(id)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <InputGroup className="ml-auto h-7 w-52">
          <ToolbarInput
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter"
            aria-label="Filter messages"
            className="text-xs"
          />
        </InputGroup>
        <ToolbarButton
          size="icon"
          variant="ghost"
          tooltip="Clear messages"
          aria-label="Clear messages"
          onClick={() => {
            clearMessages();
            setPicked(null);
          }}
        >
          <RiDeleteBinLine />
        </ToolbarButton>
      </Toolbar>
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
        <ResizablePanel id="messages" minSize="30%">
          {shown.length ? (
            <RowList
              aria-label="Messages"
              className="size-full overflow-auto text-xs"
              mode="single"
              value={picked ? [String(picked.id)] : []}
              onValueChange={([key]) => setPicked((key && byKey.get(key)) || null)}
              rows={shown.map((m) => ({ key: String(m.id), label: m.kind }))}
              rowHeight={ROW}
            >
              {({ key, place }) => {
                const message = byKey.get(key);
                return (
                  message && (
                    <MessageRow message={message} name={nameOf(message.extension)} place={place} />
                  )
                );
              }}
            </RowList>
          ) : (
            <Empty className="p-3">
              <EmptyDescription>
                {messages.length ? "No matches" : "No messages yet"}
              </EmptyDescription>
            </Empty>
          )}
        </ResizablePanel>
        {picked && (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel id="details" defaultSize="40%" minSize="20%">
              <section aria-label="Message details" className="size-full overflow-auto p-2">
                <CodeBlock size="sm">
                  <HighlightedCode code={picked.detail} language="json" wrap />
                </CodeBlock>
              </section>
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
    </div>
  );
}

function MessageRow({
  message,
  name,
  place,
}: {
  message: MessageLine;
  name: string;
  place: PlacedRow["place"];
}) {
  const sent = message.from === "extension";
  const Arrow = sent ? RiArrowUpLine : RiArrowDownLine;
  return (
    <RowListItem
      {...place}
      value={String(message.id)}
      className="flex items-center gap-2 px-3 outline-none hover:bg-accent/60 focus-visible:bg-accent data-picked:bg-accent"
    >
      <span className="shrink-0 text-muted-fg tabular-nums">{clock.format(message.time)}</span>
      <Arrow
        role="img"
        aria-label={sent ? "From the extension" : "To the extension"}
        className={cn("size-3.5 shrink-0", sent ? "text-info" : "text-success")}
      />
      <span className="shrink-0 text-muted-fg">{name}</span>
      <span className="shrink-0 font-mono">{message.kind}</span>
      {message.refused ? (
        <span className="text-warning">Blocked</span>
      ) : (
        <span className="min-w-0 truncate font-mono text-muted-fg">{message.text}</span>
      )}
    </RowListItem>
  );
}
