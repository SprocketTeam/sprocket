import { RiPauseFill, RiPlayFill } from "@remixicon/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { expandTree } from "../../project/instances.ts";
import {
  findFile,
  findScene,
  locateNode,
  sceneKind,
  type Project,
  type Scene,
  type SceneNode,
} from "../../project/model.ts";
import { shownSceneId, store, useStudio } from "../../project/store.ts";
import { AssetImg } from "../../ui/AssetImg.tsx";
import { useAssetUrl } from "../../ui/assetImg.ts";
import { findAsset } from "../../project/assets.ts";
import { BinaryFileView } from "./BinaryView.tsx";
import {
  AudioFileView,
  Centered,
  FontFileView,
  ImageFileView,
  ScriptFileView,
} from "./FileViews.tsx";
import { Hint } from "../../ui/Hint.tsx";
import { SoundPreviewButton } from "../../ui/SoundPreviewButton.tsx";
import { useDrawPlan, type Shown } from "../scene/drawPlan.ts";
import { ScreenChild } from "../scene/node2d/Node2DView.tsx";
import { SceneFonts } from "../scene/SceneFonts.tsx";
import { fontFamily } from "../../project/fonts.ts";
import { drawnRect } from "../scene/viewMath.ts";
import { fitRect, type Size, type View } from "../scene/viewMath.ts";
import { ViewZoom } from "../scene/viewZoom.ts";
import { openScene } from "../scene/prefabMode.ts";
import { showPanel } from "../shell/dock/dock.ts";
import { fileCrumbs, type Crumb } from "./crumbs.ts";
import { PathCrumbs } from "./PathCrumbs.tsx";
import { previewOf, previewTarget, type Preview, type PreviewTarget } from "./preview.ts";

/** Preview: the picture, sound, animation or scene last opened with a double-click. */
export function PeekPanel() {
  const target = previewTarget.useValue();
  const project = useStudio((s) => s.project);
  const preview = previewOf(project, target);
  if (!preview)
    return (
      <Empty className="size-full">
        <EmptyDescription>
          {target ? "Nothing to preview" : "Double-click a node or asset to preview it"}
        </EmptyDescription>
      </Empty>
    );
  return (
    <div className="flex size-full flex-col">
      <div className="flex h-7 shrink-0 items-center border-b px-2 font-mono text-xs text-muted-fg">
        <PathCrumbs crumbs={target ? crumbsOf(project, target) : [{ name: preview.name }]} />
      </div>
      <div className="relative min-h-0 flex-1 overflow-auto">
        <PreviewContent key={`${target?.kind}:${target?.id}`} preview={preview} />
      </div>
    </div>
  );
}

function crumbsOf(project: Project, { kind, id }: PreviewTarget): Crumb[] {
  if (kind === "asset" || kind === "script") {
    const asset = kind === "asset" ? findAsset(project, id) : findFile(project, id);
    return asset ? fileCrumbs(project, asset) : [];
  }
  const at = kind === "node" ? locateNode(project, id) : undefined;
  const scene = at?.scene ?? findScene(project, id);
  if (!scene) return [];
  const crumbs = fileCrumbs(project, scene);
  if (!at) return crumbs;
  return [
    ...crumbs,
    {
      name: at.node.name,
      label: "Reveal in Inspector",
      go: () => showInInspector(at.scene, at.node),
    },
  ];
}

function showInInspector(scene: Scene, node: SceneNode) {
  if (shownSceneId(store.state) !== scene.id) openScene(scene.id);
  store.select(node.id);
  showPanel("inspector");
}

export function PreviewContent({ preview }: { preview: Preview }) {
  switch (preview.kind) {
    case "image":
      return <ImagePreview preview={preview} />;
    case "sound":
      return <SoundList preview={preview} />;
    case "audio":
      return <AudioPreview preview={preview} />;
    case "font":
      return <FontPreview preview={preview} />;
    case "binary":
      return (
        <BinaryFileView name={preview.name} size={preview.file.bytes} type={preview.file.type} />
      );
    case "animation":
      return <AnimationPreview preview={preview} />;
    case "scene":
      return <ScenePreview scene={preview.scene} />;
    case "script":
      return (
        <div className="p-4">
          <ScriptFileView script={preview.script} code={preview.code} />
        </div>
      );
  }
}

function ImagePreview({ preview }: { preview: Extract<Preview, { kind: "image" }> }) {
  const url = useAssetUrl(preview.src ?? "");
  const side = preview.size && preview.size > 0 ? preview.size : undefined;
  return <ImageFileView src={url} name={preview.name} side={side} file={preview.file} />;
}

function AudioPreview({ preview }: { preview: Extract<Preview, { kind: "audio" }> }) {
  return <AudioFileView src={useAssetUrl(preview.src)} file={preview.file} />;
}

function SoundList({ preview }: { preview: Extract<Preview, { kind: "sound" }> }) {
  return (
    <ul className="flex flex-col gap-1 p-2">
      {preview.sounds.map((sound) => (
        <li key={sound.label} className="flex h-7 items-center gap-2 text-xs">
          {sound.asset ? (
            <SoundPreviewButton id={sound.asset} size="icon-sm" />
          ) : (
            <span className="size-7 shrink-0" />
          )}
          <span className="max-w-24 shrink-0 truncate font-mono text-muted-fg">{sound.label}</span>
          <span className="truncate">{sound.name.replace(/^asset:/, "")}</span>
        </li>
      ))}
    </ul>
  );
}

function AnimationPreview({ preview }: { preview: Extract<Preview, { kind: "animation" }> }) {
  const { frames, fps, loop } = preview;
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(true);
  const side = preview.size ?? 96;
  const last = frames.length - 1;
  useEffect(() => {
    if (!playing || fps <= 0 || frames.length < 2) return;
    const timer = setInterval(() => setFrame((f) => (f < last ? f + 1 : loop ? 0 : f)), 1000 / fps);
    return () => clearInterval(timer);
  }, [playing, fps, loop, last, frames.length]);
  const shown = Math.min(frame, last);
  const atEnd = !loop && shown === last;
  return (
    <Centered>
      <div className="flex flex-col items-center gap-2">
        <div className="relative" style={{ width: side, height: side }}>
          {frames.map((src, i) => (
            <AssetImg
              key={`${i}:${src}`}
              src={src}
              alt=""
              draggable={false}
              className="absolute inset-0 block max-w-none object-contain"
              style={{ width: side, height: side, visibility: i === shown ? "visible" : "hidden" }}
            />
          ))}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-fg tabular-nums">
          <Hint label={playing && !atEnd ? "Pause" : "Play"}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={playing && !atEnd ? "Pause" : "Play"}
              onClick={() => {
                if (atEnd) setFrame(0);
                setPlaying(atEnd || !playing);
              }}
            >
              {playing && !atEnd ? <RiPauseFill /> : <RiPlayFill />}
            </Button>
          </Hint>
          <span>
            Frame {shown + 1} of {frames.length} ({fps} fps)
          </span>
        </div>
      </div>
    </Centered>
  );
}

function FontPreview({ preview }: { preview: Extract<Preview, { kind: "font" }> }) {
  return (
    <>
      <SceneFonts />
      <FontFileView family={fontFamily(preview.src)} file={preview.file} />
    </>
  );
}

function ScenePreview({ scene }: { scene: Scene }) {
  const project = useStudio((s) => s.project);
  const root = expandTree(project, scene.root).root;
  const shown: Shown[] = root ? [{ key: root.id, node: root, group: "" }] : [];
  const plan = useDrawPlan(shown);
  const board = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);

  useEffect(() => {
    const el = board.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry!.contentRect;
      if (w && h) setSize({ w, h });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Fits what's drawn once it has been, as the Scene view does.
  useLayoutEffect(() => {
    const el = board.current;
    if (!el || view || !size.w) return;
    const from: View = { x: size.w / 2, y: size.h / 2, zoom: 1 };
    const content = drawnRect(
      el.querySelectorAll("[data-world] [data-node] *"),
      from,
      el.getBoundingClientRect(),
    );
    setView(content ? fitRect(content, size, 2) : from);
  }, [view, size]);

  if (sceneKind(scene) !== "2d")
    return (
      <Empty className="size-full">
        <EmptyDescription>Nothing to preview</EmptyDescription>
      </Empty>
    );
  const v = view ?? { x: size.w / 2, y: size.h / 2, zoom: 1 };
  return (
    <div ref={board} className="absolute inset-0 overflow-hidden">
      <SceneFonts />
      <ViewZoom value={v.zoom}>
        <div
          data-world
          className="absolute top-0 left-0 size-0 origin-top-left"
          style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.zoom})` }}
        >
          {plan.world.flatMap((pass) =>
            shown
              .toReversed()
              .map((s) => (
                <ScreenChild key={`${pass.key}/${s.key}`} shown={s} top layer="world" pass={pass} />
              )),
          )}
        </div>
      </ViewZoom>
    </div>
  );
}
