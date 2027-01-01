import { shareUrl } from "@sprocket/course";
import {
  RiFileCodeLine,
  RiFileLine,
  RiImageLine,
  RiInformationLine,
  RiMusic2Line,
  RiPuzzle2Line,
  RiShieldCheckLine,
} from "@remixicon/react";
import { cn } from "@sprocket/ui/lib/utils";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { BinaryFileView } from "../editor/panels/BinaryView.tsx";
import {
  AudioFileView,
  FontFileView,
  ImageFileView,
  ScriptFileView,
} from "../editor/panels/FileViews.tsx";
import { copyFromPreview, EXTENSION_STATE_TEXT } from "../editor/projects/projectLink.ts";
import { NodeIcon } from "../editor/scene/NodeIcon.tsx";
import { formatSize, isFont, isImage, isSound } from "../project/assets.ts";
import { drawable } from "../project/drawable.ts";
import {
  propLabel,
  type Asset,
  type Project,
  type PropValue,
  type Scene,
  type SceneNode,
} from "../project/model.ts";
import type { Preview, PreviewResult } from "./load.ts";

interface Item {
  id: string;
  label: string;
  icon: ReactNode;
  show: () => ReactNode;
}

/** Someone else's project before it's copied, like VS Code's Restricted Mode: it's read and drawn, and never run. */
export function PreviewPage({ preview }: { preview: PreviewResult }) {
  if ("error" in preview)
    return (
      <Empty className="h-svh">
        <EmptyDescription>{preview.error}</EmptyDescription>
      </Empty>
    );
  return <Shown preview={preview} />;
}

function groupsOf(preview: Preview): { name: string; items: Item[] }[] {
  const { linked, scripts } = preview;
  const { project, files } = linked;
  return [
    {
      name: "Project",
      items: [
        {
          id: "about",
          label: "About",
          icon: <RiInformationLine />,
          show: () => <About preview={preview} />,
        },
      ],
    },
    {
      name: "Scenes",
      items: project.scenes.map((scene) => ({
        id: `scene:${scene.id}`,
        label: scene.name,
        icon: scene.root ? <NodeIcon type={scene.root.type} /> : <RiFileLine />,
        show: () => <SceneNodes scene={scene} project={project} />,
      })),
    },
    {
      name: "Scripts",
      items: scripts.map((script) => ({
        id: `script:${script.id}`,
        label: script.path,
        icon: <RiFileCodeLine className="text-info" />,
        show: () => <ScriptFileView script={script.script} code={script.code} />,
      })),
    },
    {
      name: "Assets",
      items: (project.assets ?? []).map((asset) => ({
        id: `asset:${asset.id}`,
        label: asset.name,
        icon: asset.type.startsWith("audio/") ? (
          <RiMusic2Line />
        ) : asset.type.startsWith("image/") ? (
          <RiImageLine />
        ) : (
          <RiFileLine />
        ),
        show: () => <AssetView asset={asset} bytes={files[asset.id]} />,
      })),
    },
  ].filter((group) => group.items.length);
}

function Shown({ preview }: { preview: Preview }) {
  const { linked, name, from, share, copies, license } = preview;
  const groups = useMemo(() => groupsOf(preview), [preview]);
  const [picked, setPicked] = useState("about");
  const shown = groups.flatMap((group) => group.items).find((item) => item.id === picked);
  return (
    <div className="flex h-svh flex-col bg-background text-fg">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
        <div className="mr-auto grid min-w-0">
          <h1 className="truncate text-sm font-medium">{name}</h1>
          <p className="truncate text-xs text-muted-fg">{from}</p>
        </div>
        {share && (
          <Button
            size="sm"
            variant="outline"
            render={<a href={shareUrl(share, location.origin)}>Play</a>}
          />
        )}
        {copies && (
          <Button size="sm" onClick={() => copyFromPreview(linked.url)}>
            Make a Copy
          </Button>
        )}
      </header>
      <p className="flex shrink-0 items-center gap-2 border-b bg-muted px-4 py-1.5 text-xs">
        <RiShieldCheckLine className="size-3.5 shrink-0 text-info" aria-hidden />
        {copies
          ? "Preview. Nothing in this project runs until you make a copy."
          : "Preview. Nothing in this project runs here."}
        {license && ` License: ${license}`}
      </p>
      <div className="flex min-h-0 flex-1 max-sm:flex-col">
        <nav
          aria-label="Files"
          className="grid shrink-0 content-start gap-3 overflow-auto border-r p-2 max-sm:max-h-48 max-sm:border-r-0 max-sm:border-b sm:w-60"
        >
          {groups.map((group) => (
            <section key={group.name}>
              <h2 className="px-2 pb-1 text-xs font-medium text-muted-fg">{group.name}</h2>
              <ul className="grid gap-0.5">
                {group.items.map((item) => (
                  <li key={item.id}>
                    <Row picked={item === shown} onPick={() => setPicked(item.id)}>
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </Row>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
        <main key={picked} className="min-h-0 min-w-0 flex-1 overflow-auto p-4">
          {shown?.show()}
        </main>
      </div>
    </div>
  );
}

function Row({
  picked,
  onPick,
  depth = 0,
  children,
}: {
  picked: boolean;
  onPick: () => void;
  depth?: number;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-current={picked}
      onClick={onPick}
      style={depth ? { paddingLeft: `${0.5 + depth * 0.875}rem` } : undefined}
      className={cn(
        "flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3.5 [&_svg]:shrink-0",
        picked && "bg-accent",
      )}
    >
      {children}
    </button>
  );
}

function Facts({ facts }: { facts: [label: string, value: string][] }) {
  return (
    <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-6 gap-y-1.5 text-xs">
      {facts.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-fg">{label}</dt>
          <dd className="min-w-0 wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const TYPE_NAMES: Record<string, string> = { app: "App", game: "Game" };

function About({ preview: { linked, scripts } }: { preview: Preview }) {
  const { project, extensions, thumbnail } = linked;
  const [broken, setBroken] = useState(false);
  return (
    <div className="grid max-w-xl gap-6">
      {/* A picture from another site would tell that site who is looking. */}
      {thumbnail && /^(blob|data):/.test(thumbnail) && !broken && (
        <img
          src={thumbnail}
          alt=""
          draggable={false}
          onError={() => setBroken(true)}
          className="size-28 rounded-lg bg-muted object-contain p-2"
        />
      )}
      <Facts
        facts={[
          ["Type", TYPE_NAMES[project.type] ?? project.type],
          ["Scenes", String(project.scenes.length)],
          ["Scripts", String(scripts.length)],
          ["Assets", String(project.assets?.length ?? 0)],
          ["Size", formatSize(linked.size)],
        ]}
      />
      {extensions.length > 0 && (
        <section className="grid gap-2">
          <h2 className="text-xs font-medium">Extensions</h2>
          <ul className="grid gap-1.5">
            {extensions.map((ext) => (
              <li key={ext.id} className="flex items-center gap-2 text-xs">
                <RiPuzzle2Line className="size-3.5 shrink-0 text-muted-fg" aria-hidden />
                <span className="truncate">{ext.name}</span>
                <span className="ml-auto shrink-0 text-muted-fg">
                  {EXTENSION_STATE_TEXT[ext.state](ext)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const rowsOf = (node: SceneNode, depth = 0): { node: SceneNode; depth: number }[] => [
  { node, depth },
  ...node.children.flatMap((child) => rowsOf(child, depth + 1)),
];

function valueText(value: PropValue, project: Project): string {
  if (typeof value === "string") {
    const id = value.startsWith("asset:") ? value.slice("asset:".length) : undefined;
    return (id && project.assets?.find((a) => a.id === id)?.name) || value;
  }
  return JSON.stringify(value) ?? "";
}

function SceneNodes({ scene, project }: { scene: Scene; project: Project }) {
  const rows = useMemo(() => (scene.root ? rowsOf(scene.root) : []), [scene]);
  const [picked, setPicked] = useState(scene.root?.id);
  const node = rows.find((row) => row.node.id === picked)?.node;
  if (!node) return <p className="text-xs text-muted-fg">No nodes</p>;
  const scripts = (node.scripts ?? []).flatMap(
    (id) => project.files?.find((file) => file.id === id)?.name ?? [],
  );
  const facts: [string, string][] = [
    ["Type", node.type],
    ...(node.modifiers?.length
      ? [["Modifiers", node.modifiers.join(", ")] as [string, string]]
      : []),
    ...(scripts.length ? [["Scripts", scripts.join(", ")] as [string, string]] : []),
    ...Object.entries(node.props).map(([name, value]): [string, string] => [
      propLabel(name),
      valueText(value, project),
    ]),
  ];
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(14rem,20rem)_1fr]">
      <ul aria-label="Nodes" className="grid content-start gap-0.5">
        {rows.map((row) => (
          <li key={row.node.id}>
            <Row picked={row.node === node} depth={row.depth} onPick={() => setPicked(row.node.id)}>
              <NodeIcon type={row.node.type} />
              <span className="truncate">{row.node.name}</span>
            </Row>
          </li>
        ))}
      </ul>
      <section aria-label={node.name} className="grid content-start gap-3">
        <h2 className="text-sm font-medium wrap-anywhere">{node.name}</h2>
        <Facts facts={facts} />
      </section>
    </div>
  );
}

/** Its bytes as an address, for as long as this shows. */
function useBytesUrl(asset: Asset, bytes?: Uint8Array) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!bytes) return;
    let made: string | undefined;
    let gone = false;
    // In an <img>, a script in an SVG never runs.
    void drawable(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: asset.type })).then(
      (blob) => {
        if (gone) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      },
      () => {},
    );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [asset, bytes]);
  return url;
}

const PREVIEW_FONT = "sprocket-preview";

function AssetView({ asset, bytes }: { asset: Asset; bytes?: Uint8Array }) {
  const url = useBytesUrl(asset, bytes);
  const file = { type: asset.type, bytes: asset.size };
  if (isImage(asset)) return <ImageFileView src={url} name={asset.name} file={file} />;
  if (isSound(asset)) return <AudioFileView src={url} file={file} />;
  if (isFont(asset))
    return (
      <>
        {url && (
          <style>{`@font-face{font-family:"${PREVIEW_FONT}";src:url("${url}");font-weight:1 1000;font-display:block}`}</style>
        )}
        <FontFileView family={`"${PREVIEW_FONT}", sans-serif`} file={file} />
      </>
    );
  return <BinaryFileView name={asset.name} size={asset.size} type={asset.type} />;
}
