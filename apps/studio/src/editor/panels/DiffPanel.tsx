import type { IDockviewPanelProps } from "dockview-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { cn } from "@sprocket/ui/lib/utils";
import { diffLines, diffText, type DiffLine } from "../../project/changes.ts";
import { drawable } from "../../project/drawable.ts";
import { git } from "../../project/git/session.ts";
import { fileTarget, kindOfPath } from "../../project/git/tree.ts";
import { useStudio } from "../../project/store.ts";
import { formatSize } from "../../project/assets.ts";
import { bytesOf, isBinaryContent, typeOfPath } from "./binaryFile.ts";
import { BinaryFileView, CheckeredImage } from "./BinaryView.tsx";

const DiffView = lazy(() => import("./DiffView.tsx").then((m) => ({ default: m.DiffView })));

export interface DiffParams {
  /** The file's path in the repo. */
  id: string;
  kind: "file";
  /** A commit, or undefined to compare against nothing. */
  from?: string;
  /** A commit, or "working" for the project as it is now. */
  to: string;
  /** The path it had in `from`, when it was renamed or moved since. */
  was?: string;
}

const textOf = (content: string | Uint8Array | undefined) =>
  content === undefined ? "" : typeof content === "string" ? content : "";

// The files are JSON; a script's diff reads better as the TypeScript it prints, and a node's as props.
async function sideText(
  ref: string | undefined,
  path: string,
  content: string | Uint8Array | undefined,
) {
  const target = fileTarget(path, content);
  if (!target || ref === undefined) return textOf(content);
  const project = await git.projectAt(ref).catch(() => undefined);
  return (project && diffText(project, target.id, target.kind)) ?? textOf(content);
}

// What a diff in words leaves out.
function unseenChange(path: string) {
  switch (kindOfPath(path)) {
    case "script":
    case "baseScript":
      return "Only block positions or the order changed";
    case "node":
    case "scene":
    case "style":
      return "Only the order changed";
    default:
      return "No changes";
  }
}

interface BinarySide {
  bytes: number;
  url?: string;
}

type Shown =
  | { kind: "text"; lines: DiffLine[] }
  | { kind: "binary"; type: string; before?: BinarySide; after?: BinarySide };

export function DiffPanel({ params }: IDockviewPanelProps<DiffParams>) {
  const working = useStudio((s) => s.project);
  const [shown, setShown] = useState<Shown | null>(null);
  const live = params.to === "working" ? working : null;
  useEffect(() => {
    let current = true;
    const urls: string[] = [];
    const load = async (): Promise<Shown> => {
      const [from, to] = await Promise.all([
        git.fileAt(params.from, params.was ?? params.id),
        git.fileAt(params.to, params.id),
      ]);
      if (isBinaryContent(from) || isBinaryContent(to)) {
        const type = typeOfPath(params.id);
        const side = async (
          content: string | Uint8Array | undefined,
        ): Promise<BinarySide | undefined> => {
          const bytes = bytesOf(content);
          if (!bytes) return undefined;
          if (!current || !type.startsWith("image/")) return { bytes: bytes.length };
          const picture = await drawable(new Blob([bytes as BlobPart], { type }));
          if (!current) return { bytes: bytes.length };
          const url = URL.createObjectURL(picture);
          urls.push(url);
          return { bytes: bytes.length, url };
        };
        return { kind: "binary", type, before: await side(from), after: await side(to) };
      }
      const [before, after] = await Promise.all([
        sideText(params.from, params.was ?? params.id, from),
        sideText(params.to, params.id, to),
      ]);
      return { kind: "text", lines: diffLines(before, after) };
    };
    void load().then(
      (next) => current && setShown(next),
      () => current && setShown({ kind: "text", lines: [] }),
    );
    return () => {
      current = false;
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [params.id, params.was, params.from, params.to, live]);
  if (!shown) return <div className="size-full bg-background" />;
  if (shown.kind === "binary") return <BinaryDiff path={params.id} {...shown} />;
  const { lines } = shown;
  const changed = lines.some((l) => l.kind !== "same");
  return (
    <div className="flex size-full flex-col bg-background font-mono text-[12px] leading-5">
      {!changed && (
        <p className="shrink-0 px-4 py-2 font-sans text-xs text-muted-fg">
          {unseenChange(params.id)}
        </p>
      )}
      <div className="min-h-0 flex-1">
        <DiffLines lines={lines} fill />
      </div>
    </div>
  );
}

function BinaryDiff({
  path,
  type,
  before,
  after,
}: {
  path: string;
  type: string;
  before?: BinarySide;
  after?: BinarySide;
}) {
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (!type.startsWith("image/"))
    return (
      <div className="size-full overflow-auto bg-background">
        <BinaryFileView
          title={
            !before ? "Binary file added" : !after ? "Binary file deleted" : "Binary file changed"
          }
          name={name}
          size={after?.bytes ?? before?.bytes}
          type={type}
        />
      </div>
    );
  return (
    <div className="grid size-full grid-cols-2 divide-x overflow-auto bg-background">
      {(
        [
          ["Before", before],
          ["After", after],
        ] as const
      ).map(([label, side]) => (
        <div key={label} className="flex min-w-0 flex-col">
          <p className="px-3 py-1.5 text-xs text-muted-fg">{label}</p>
          <div className="flex min-h-0 flex-1 items-center justify-center p-4">
            {side ? (
              <CheckeredImage
                src={side.url}
                alt={`${name} (${label})`}
                note={formatSize(side.bytes)}
              />
            ) : (
              <p className="text-xs text-muted-fg">{label === "Before" ? "Added" : "Deleted"}</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

/** `fill` scrolls in its own box; without it, it's as tall as its lines. */
export function DiffLines({ lines, fill = false }: { lines: DiffLine[]; fill?: boolean }) {
  return (
    <Suspense fallback={<PlainLines lines={lines} fill={fill} />}>
      <DiffView lines={lines} fill={fill} />
    </Suspense>
  );
}

// What shows while the code view loads.
function PlainLines({ lines, fill }: { lines: DiffLine[]; fill: boolean }) {
  return (
    <div className={cn("py-2", fill && "size-full overflow-auto")}>
      {lines.map((line, i) => (
        <div
          key={i}
          className={cn(
            "flex whitespace-pre",
            line.kind === "added" && "bg-success/15",
            line.kind === "removed" && "bg-destructive/15",
          )}
        >
          <span className="w-10 shrink-0 pr-2 text-right text-muted-fg select-none">
            {line.old ?? ""}
          </span>
          <span className="w-10 shrink-0 pr-2 text-right text-muted-fg select-none">
            {line.new ?? ""}
          </span>
          <span
            className={cn(
              "w-4 shrink-0 select-none",
              line.kind === "added" && "text-success",
              line.kind === "removed" && "text-destructive",
            )}
          >
            {line.kind === "added" ? "+" : line.kind === "removed" ? "-" : ""}
          </span>
          <code>{line.text}</code>
        </div>
      ))}
    </div>
  );
}
