import { Tabs, TabsList, TabsTrigger } from "@sprocket/ui/chrome/tabs";
import { useMemo, useState, type ReactNode } from "react";
import { previewOfScript } from "../../blocks/preview.ts";
import { formatSize } from "../../project/assets.ts";
import type { NodeScript } from "../../project/model.ts";
import { useStudio } from "../../project/store.ts";
import { Markdown } from "../../ui/Markdown.tsx";
import { BlockPreview } from "../canvas/BlockPreview.tsx";
import { CheckeredImage } from "./BinaryView.tsx";
import type { FileFacts } from "./preview.ts";

// What a file looks like, in the Preview tab, Quick Look, and a shared project's preview. They take
// addresses instead of assets, because that last project isn't open.

export const Centered = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-full min-w-full items-center justify-center p-4">{children}</div>
);

export function ImageFileView({
  src,
  name,
  side,
  file,
}: {
  src: string | undefined;
  name: string;
  side?: number;
  file?: FileFacts;
}) {
  return (
    <Centered>
      <CheckeredImage src={src} alt={name} side={side} note={file && formatSize(file.bytes)} />
    </Centered>
  );
}

export function AudioFileView({ src, file }: { src: string | undefined; file: FileFacts }) {
  return (
    <Centered>
      <div className="flex w-full max-w-80 flex-col items-center gap-2">
        <audio src={src} controls preload="metadata" className="w-full" />
        <span className="text-xs text-muted-fg tabular-nums">
          {formatSize(file.bytes)} · {file.type}
        </span>
      </div>
    </Centered>
  );
}

/** `family` is loaded by whoever shows it. */
export function FontFileView({ family, file }: { family: string | undefined; file: FileFacts }) {
  return (
    <Centered>
      <div className="text-center" style={{ fontFamily: family }}>
        <p className="text-6xl">Aa</p>
        <p className="mt-3 text-xl">The quick brown fox jumps over the lazy dog</p>
        <p className="mt-1 text-xl">0123456789 !?&amp;</p>
        <p className="mt-3 font-sans text-xs text-muted-fg">{formatSize(file.bytes)}</p>
      </div>
    </Centered>
  );
}

type Mode = "blocks" | "text";
/** Kept while they go through the scripts. */
let lastMode: Mode = "blocks";

export function ScriptFileView({ script, code }: { script: NodeScript; code: string }) {
  const [mode, setMode] = useState<Mode>(lastMode);
  return (
    <div className="grid justify-items-start gap-4">
      <Tabs
        value={mode}
        onValueChange={(value) => {
          lastMode = value as Mode;
          setMode(lastMode);
        }}
      >
        <TabsList variant="segmented" aria-label="View">
          <TabsTrigger value="blocks">Blocks</TabsTrigger>
          <TabsTrigger value="text">TypeScript</TabsTrigger>
        </TabsList>
      </Tabs>
      {mode === "blocks" ? <Blocks script={script} /> : <Code code={code} />}
    </div>
  );
}

function Blocks({ script }: { script: NodeScript }) {
  const theme = useStudio((s) => s.blockTheme);
  const svg = useMemo(() => previewOfScript(script, theme, 0.8), [script, theme]);
  if (!svg) return <p className="text-xs text-muted-fg">No blocks to show</p>;
  return <BlockPreview svg={svg} fit={false} className="w-max" />;
}

function Code({ code }: { code: string }) {
  // Longer than any backticks in the code, so nothing in it can end the block.
  const longest = Math.max(2, ...Array.from(code.matchAll(/`+/g), (m) => m[0].length));
  const fence = "`".repeat(longest + 1);
  return <Markdown>{`${fence}ts\n${code}\n${fence}`}</Markdown>;
}
