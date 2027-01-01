import {
  RiCheckLine,
  RiCheckboxBlankCircleLine,
  RiCheckboxCircleFill,
  RiCloseCircleFill,
  RiDownloadLine,
  RiErrorWarningLine,
  RiFileCopyLine,
  RiInformationLine,
  RiLightbulbLine,
} from "@remixicon/react";
import type { PanelNode, ResultItem } from "@sprocket/lang";
import { Alert, AlertDescription, AlertTitle } from "@sprocket/ui/chrome/alert";
import { Button } from "@sprocket/ui/chrome/button";
import { CodeBlock, CodeBlockContent } from "@sprocket/ui/chrome/code-block";
import { Progress } from "@sprocket/ui/chrome/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@sprocket/ui/chrome/select";
import { Separator } from "@sprocket/ui/chrome/separator";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@sprocket/ui/chrome/trace";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import { notify } from "../editor/shell/notifications.ts";
import { OutsideLink } from "../links/OutsideLink.tsx";
import { Hint } from "../ui/Hint.tsx";
import { safeFileName, saveFile } from "../ui/saveFile.ts";
import { gridCsv } from "./csv.ts";
import { Markdown } from "../ui/Markdown.tsx";
import { NodeName } from "./NodeName.tsx";
import { PANEL_ICONS } from "./icons.ts";
import { PanelGraph } from "./PanelGraph.tsx";
import { PanelLog } from "./PanelLog.tsx";

const CALLOUT_ICONS = {
  success: RiCheckboxCircleFill,
  info: RiInformationLine,
  warning: RiErrorWarningLine,
};

export type OnAction = (action: string, label: string) => void;

/** The studio draws `PanelNode`s itself, so no extension HTML, CSS or script reaches the editor. */
export function PanelParts({ nodes, onAction }: { nodes: PanelNode[]; onAction: OnAction }) {
  const { fresh, celebrate } = useFeedback(nodes);
  return nodes.map((node, i) => (
    <Part key={i} node={node} onAction={onAction} fresh={fresh} celebrate={celebrate} />
  ));
}

type Feedback = { sig: string; statuses: string[]; fresh: Set<number>; celebrate: boolean };

/** Finds checks that just flipped to passed, and the moment every check passes; a first render never animates. */
function useFeedback(nodes: PanelNode[]) {
  const results = nodes.find((n) => n.type === "results");
  const sig = results ? results.items.map((item) => item.title).join("\n") : "";
  const statuses = results ? results.items.map((item) => item.status) : [];
  const all = statuses.length > 0 && statuses.every((s) => s === "passed");
  const [state, setState] = useState<Feedback>({
    sig,
    statuses,
    fresh: new Set(),
    celebrate: false,
  });
  if (sig !== state.sig || statuses.join() !== state.statuses.join()) {
    const same = sig === state.sig;
    const wasAll = state.statuses.length > 0 && state.statuses.every((s) => s === "passed");
    setState({
      sig,
      statuses,
      fresh: new Set(
        same
          ? statuses.flatMap((s, i) =>
              s === "passed" && state.statuses[i] !== "passed" ? [i] : [],
            )
          : [],
      ),
      celebrate: same && all && !wasAll,
    });
  }
  return state;
}

function Part({
  node,
  onAction,
  fresh,
  celebrate,
}: {
  node: PanelNode;
  onAction: OnAction;
  fresh: Set<number>;
  celebrate: boolean;
}) {
  switch (node.type) {
    case "heading":
      return <h2 className="text-sm font-medium">{node.text}</h2>;
    case "title":
      return (
        <header className="relative -mx-4 -mt-4 border-b px-4 py-3">
          {node.actions && (
            <div className="absolute top-2 right-2 flex gap-0.5">
              {node.actions.map((a) => {
                const Icon = PANEL_ICONS[a.icon];
                return (
                  <Hint key={a.action} label={a.label}>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={a.label}
                      onClick={() => onAction(a.action, a.label)}
                    >
                      <Icon />
                    </Button>
                  </Hint>
                );
              })}
            </div>
          )}
          {node.eyebrow &&
            (node.eyebrowHref ? (
              <OutsideLink
                address={node.eyebrowHref}
                className="mb-1 flex items-center gap-0.5 text-xs text-muted-fg hover:text-fg"
              >
                <PANEL_ICONS.back className="size-3.5" />
                {node.eyebrow}
              </OutsideLink>
            ) : (
              <p className="mb-1 pr-8 text-xs text-muted-fg">{node.eyebrow}</p>
            ))}
          <h2 className="pr-8 font-heading text-base font-semibold wrap-break-word">{node.text}</h2>
          {node.summary && <p className="text-xs text-muted-fg">{node.summary}</p>}
        </header>
      );
    case "text":
      return (
        <p className={cn("text-[13px]", node.muted && "text-xs text-muted-fg")}>{node.text}</p>
      );
    case "markdown":
      return (
        <div className="grid gap-1.5 text-[13px] leading-relaxed [&_p]:text-fg/90">
          <Markdown inlineCode={named}>{node.text}</Markdown>
        </div>
      );
    case "steps":
      return (
        <ol className="grid gap-4">
          {node.items.map((step, i) => (
            <li key={i} className="grid grid-cols-[1.5rem_1fr] gap-x-2">
              {step.done ? (
                <span className="flex size-5 items-center justify-center rounded-full bg-success text-success-fg">
                  <RiCheckLine className="size-3.5" />
                  <span className="sr-only">Step {i + 1}, done</span>
                </span>
              ) : (
                <span className="flex size-5 items-center justify-center rounded-full border text-[11px] text-muted-fg">
                  {i + 1}
                </span>
              )}
              <div className="grid min-w-0 gap-1.5 text-[13px] leading-relaxed [&_p]:text-fg/90">
                <h3 className="font-medium">{step.title}</h3>
                {step.body && <Markdown inlineCode={named}>{step.body}</Markdown>}
                {step.parts && (
                  <div className="mt-1 grid gap-2">
                    {step.parts.map((part, j) => (
                      <Part
                        key={j}
                        node={part}
                        onAction={onAction}
                        fresh={NONE}
                        celebrate={false}
                      />
                    ))}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      );
    case "video":
      return <Video url={node.url} title={node.title} />;
    case "choice":
      return <Choice node={node} onAction={onAction} />;
    case "results": {
      const checked = node.items.filter((item) => item.status !== "pending");
      const passed = checked.filter((item) => item.status === "passed").length;
      return (
        <>
          <span role="status" className="sr-only">
            {checked.length > 0 && `${passed} of ${node.items.length} checks passed`}
          </span>
          <Trace className="-mx-4 gap-2 px-4">
            {node.items.map((item, i) => (
              // A row that changes remounts, so every new failure opens again.
              <Result
                key={`${i}:${item.status}:${item.message ?? ""}`}
                item={item}
                fresh={fresh.has(i)}
              />
            ))}
          </Trace>
        </>
      );
    }
    case "callout": {
      const Icon = CALLOUT_ICONS[node.tone];
      return (
        <Alert
          className={cn(
            celebrate && node.tone === "success" && "sp-celebrate",
            node.tone === "success" && "border-success/10 bg-success/5 text-success",
            node.tone === "info" && "border-info/10 bg-info/5 text-info",
            node.tone === "warning" && "border-warning/10 bg-warning/5 text-warning",
          )}
        >
          {celebrate && node.tone === "success" && (
            <span aria-hidden className="sp-burst">
              {Array.from({ length: 10 }, (_, i) => (
                <i key={i} style={{ "--i": i }} />
              ))}
            </span>
          )}
          <Icon />
          <AlertTitle>{node.title}</AlertTitle>
          {node.text && <AlertDescription className="text-fg/80">{node.text}</AlertDescription>}
        </Alert>
      );
    }
    case "list":
      return (
        <ul className="grid list-disc gap-1 pl-5 text-[13px] text-fg/90">
          {node.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      );
    case "table":
      return (
        <table className="w-full text-left">
          <tbody>
            {node.rows.map(([name, value], i) => (
              <tr key={i} className="border-b last:border-0">
                <th className="py-1 pr-4 align-top font-medium wrap-anywhere">{name}</th>
                <td className="py-1 text-muted-fg wrap-anywhere">{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "grid":
      return (
        <div className="grid gap-1">
          {node.csv && <GridExport name={node.csv} csv={() => gridCsv(node.columns, node.rows)} />}
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b">
                  {node.columns.map((column, i) => (
                    <th
                      key={i}
                      scope="col"
                      className="px-2 py-1.5 font-medium whitespace-nowrap text-muted-fg first:pl-0"
                    >
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {node.rows.map((row, i) => (
                  <tr key={i} className="border-b last:border-0">
                    {row.map((cell, j) => {
                      const Cell = j === 0 ? "th" : "td";
                      return (
                        <Cell
                          key={j}
                          {...(j === 0 && { scope: "row" })}
                          className={cn(
                            "px-2 py-1.5 first:pl-0",
                            j === 0 ? "font-medium" : "tabular-nums",
                          )}
                        >
                          {typeof cell === "string" ? (
                            cell
                          ) : (
                            <Hint label={cell.label}>
                              <span className="inline-flex" role="img" aria-label={cell.label}>
                                {cell.status === "passed" ? (
                                  <RiCheckboxCircleFill className="size-4 text-success" />
                                ) : cell.status === "failed" ? (
                                  <RiCloseCircleFill className="size-4 text-destructive" />
                                ) : (
                                  <RiCheckboxBlankCircleLine className="size-4 text-muted-fg" />
                                )}
                              </span>
                            </Hint>
                          )}
                        </Cell>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    case "graph":
      return <PanelGraph node={node} />;
    case "log":
      return <PanelLog items={node.items} />;
    case "row":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <PanelParts nodes={node.parts} onAction={onAction} />
        </div>
      );
    case "select":
      return (
        <label className="flex items-center gap-1.5 text-xs text-muted-fg">
          {node.label}
          <Select
            value={node.value}
            onValueChange={(v) => v !== null && onAction(`${node.action}:${v}`, node.label)}
          >
            <SelectTrigger size="sm" aria-label={node.label} className="text-fg">
              <SelectValue>
                {(v: string) => node.options.find((o) => o.value === v)?.label ?? v}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {node.options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      );
    case "progress":
      return (
        <div className="grid gap-1">
          {node.label && <span className="text-xs text-muted-fg">{node.label}</span>}
          <Progress value={node.value * 100} />
        </div>
      );
    case "badge":
      return (
        <span className="rounded-full bg-muted px-1.5 text-[11px] text-muted-fg tabular-nums">
          {node.text}
        </span>
      );
    case "button": {
      const Icon = node.icon && PANEL_ICONS[node.icon];
      const forward = node.icon === "forward";
      return (
        <Hint label={node.hint}>
          <Button
            size={node.variant ? "default" : "sm"}
            variant={node.variant === "outline" || !node.variant ? "outline" : "default"}
            className={cn(
              "justify-self-start",
              node.end && "ml-auto",
              node.variant === "success" && "bg-success text-success-fg hover:bg-success/90",
            )}
            onClick={() => onAction(node.action, node.label)}
          >
            {Icon && !forward && <Icon />} {node.label} {Icon && forward && <Icon />}
          </Button>
        </Hint>
      );
    }
    case "link":
      return (
        <Button
          variant="outline"
          className={cn("justify-self-start", node.end && "ml-auto")}
          render={<OutsideLink address={node.href} />}
        >
          {node.label}
        </Button>
      );
    case "path":
      return (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] items-start gap-x-6 gap-y-4">
          {node.groups.map((group, i) => (
            <section key={i} className="grid min-w-0 content-start gap-0.5">
              <h3 className="px-2 pb-1 text-xs text-muted-fg">{group.title}</h3>
              {group.items.map((item, j) => (
                <PathRow key={j} item={item} onAction={onAction} />
              ))}
            </section>
          ))}
        </div>
      );
    case "separator":
      return <Separator />;
  }
}

const NONE = new Set<number>();
const named = (props: { children?: React.ReactNode }) => <NodeName {...props} />;

function videoSource(url: string) {
  const { hostname, pathname, searchParams } = new URL(url);
  const host = hostname.replace(/^(www|m)\./, "");
  const youtube =
    host === "youtu.be"
      ? pathname.slice(1)
      : host === "youtube.com" || host === "youtube-nocookie.com"
        ? (searchParams.get("v") ?? pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)/)?.[1])
        : undefined;
  if (youtube) return { frame: `https://www.youtube-nocookie.com/embed/${youtube}` };
  const vimeo = host === "vimeo.com" ? pathname.match(/^\/(\d+)/)?.[1] : undefined;
  if (vimeo) return { frame: `https://player.vimeo.com/video/${vimeo}` };
  if (host === "player.vimeo.com") return { frame: url };
  return { file: url };
}

function Video({ url, title = "Video" }: { url: string; title?: string }) {
  const source = videoSource(url);
  return (
    <div className="aspect-video w-full overflow-hidden rounded-lg border bg-black">
      {source.frame ? (
        <iframe
          src={source.frame}
          title={title}
          className="size-full"
          allow="encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <video src={source.file} controls preload="metadata" className="size-full">
          <track kind="captions" />
        </video>
      )}
    </div>
  );
}

function Choice({
  node,
  onAction,
}: {
  node: Extract<PanelNode, { type: "choice" }>;
  onAction: OnAction;
}) {
  const solved = node.correct === true || (!!node.once && node.correct === false);
  return (
    <fieldset className="grid gap-1.5 rounded-lg border p-3">
      <legend className="sr-only">{node.prompt.replaceAll("`", "")}</legend>
      <div className="font-medium">
        <Markdown inlineCode={named}>{node.prompt}</Markdown>
      </div>
      <div className="grid gap-1">
        {node.choices.map((choice, i) => {
          const picked = node.picked === i;
          const right = picked && node.correct === true;
          const wrong = picked && node.correct === false;
          return (
            <Button
              key={i}
              variant="outline"
              aria-pressed={picked}
              disabled={solved && !picked}
              className={cn(
                "h-auto justify-start py-1.5 text-left whitespace-normal",
                right && "border-success/40 bg-success/10 text-success disabled:opacity-100",
                wrong && !node.once && "border-destructive/40 bg-destructive/10 text-destructive",
                wrong && node.once && "disabled:opacity-100",
              )}
              onClick={() => !solved && onAction(`${node.action}:${i}`, choice)}
            >
              {right ? (
                <RiCheckboxCircleFill className="text-success" />
              ) : wrong ? (
                <RiCloseCircleFill />
              ) : (
                <RiCheckboxBlankCircleLine className="text-muted-fg" />
              )}
              {choice}
            </Button>
          );
        })}
      </div>
      <p role="status" className="text-xs">
        {node.correct === true && <span className="font-medium text-success">Right. </span>}
        {node.correct === false &&
          (node.once ? (
            <span className="font-medium">Not this time.</span>
          ) : (
            <span className="text-destructive">Not quite. Try another answer.</span>
          ))}
      </p>
      {solved && node.explain && (
        <div className="grid gap-1 text-xs text-fg/80">
          <Markdown inlineCode={named}>{node.explain}</Markdown>
        </div>
      )}
    </fieldset>
  );
}

type PathItem = Extract<PanelNode, { type: "path" }>["groups"][number]["items"][number];

function PathRow({ item, onAction }: { item: PathItem; onAction: OnAction }) {
  const soon = item.status === "soon";
  const content = (
    <>
      <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
        {item.status === "done" ? (
          <RiCheckLine className="size-4 text-success" />
        ) : item.status === "current" ? (
          <span className="size-2 rounded-full bg-primary" />
        ) : (
          <RiCheckboxBlankCircleLine className="size-3.5 text-muted-fg" />
        )}
      </span>
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.detail && (
        <span className="shrink-0 text-xs text-muted-fg tabular-nums">{item.detail}</span>
      )}
    </>
  );
  const row = cn(
    "flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[13px]",
    item.status === "current" && "bg-accent font-medium text-accent-fg",
    soon && "text-muted-fg",
  );
  if (!item.action || soon)
    return (
      <div className={row} aria-disabled={soon || undefined}>
        {content}
      </div>
    );
  const { action, label } = item;
  return (
    <button
      type="button"
      className={cn(
        row,
        "outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
      )}
      aria-current={item.status === "current" || undefined}
      ref={item.status === "current" ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
      onClick={() => onAction(action, label)}
    >
      {content}
    </button>
  );
}

function Output({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-0.5">
      <span className="text-[11px] text-muted-fg">{label}</span>
      <CodeBlock size="sm">
        <CodeBlockContent wrap>{value}</CodeBlockContent>
      </CodeBlock>
    </div>
  );
}

function Result({ item, fresh }: { item: ResultItem; fresh: boolean }) {
  const failed = item.status === "failed";
  return (
    <TraceCollapsible defaultOpen={failed}>
      <TraceCollapsibleTrigger>
        <TraceLine status={item.status === "pending" ? "pending" : failed ? "error" : undefined}>
          <TraceIcon>
            {item.status === "pending" ? (
              <RiCheckboxBlankCircleLine />
            ) : item.status === "passed" ? (
              <RiCheckboxCircleFill className={cn("text-success", fresh && "sp-check-pop")} />
            ) : (
              <RiCloseCircleFill />
            )}
          </TraceIcon>
          <TraceTitle>
            {item.status !== "pending" && (
              <span className="sr-only">{item.status === "passed" ? "Passed: " : "Failed: "}</span>
            )}
            {item.title}
          </TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="grid gap-2 text-xs">
        {item.message && <p className={failed ? "text-destructive" : undefined}>{item.message}</p>}
        {failed && item.hint && <ResultHint hint={item.hint} />}
        {item.lines && (
          <ol className="grid list-decimal gap-0.5 pl-4 text-muted-fg">
            {item.lines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        )}
        {item.expected !== undefined && <Output label="Expected" value={item.expected} />}
        {item.actual !== undefined && <Output label="Received" value={item.actual} />}
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

function ResultHint({ hint }: { hint: string }) {
  const [shown, setShown] = useState(false);
  if (!shown)
    return (
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={() => setShown(true)}
      >
        <RiLightbulbLine /> Show Hint
      </Button>
    );
  return (
    <div className="grid gap-1 rounded-md border border-info/10 bg-info/5 p-2 text-fg/90">
      <Markdown inlineCode={named}>{hint}</Markdown>
    </div>
  );
}

function GridExport({ name, csv }: { name: string; csv: () => string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(csv());
      notify({ title: "Copied as CSV" });
    } catch (error) {
      notify({ title: "Couldn't copy", detail: String(error), kind: "error" });
    }
  };
  const save = async () => {
    try {
      await saveFile({
        name: `${safeFileName(name, "table")}.csv`,
        contents: csv(),
        mime: "text/csv",
        extension: "csv",
        kind: "CSV file",
      });
    } catch (error) {
      notify({ title: "Couldn't save", detail: String(error), kind: "error" });
    }
  };
  return (
    <div className="flex justify-end gap-1">
      <Button size="sm" variant="ghost" onClick={() => void copy()}>
        <RiFileCopyLine /> Copy CSV
      </Button>
      <Button size="sm" variant="ghost" onClick={() => void save()}>
        <RiDownloadLine /> Save CSV…
      </Button>
    </div>
  );
}
