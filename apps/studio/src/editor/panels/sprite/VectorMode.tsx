import { useEffect, useRef, useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Empty, EmptyDescription } from "@sprocket/ui/chrome/empty";
import { newId } from "../../../id";
import {
  formatSize,
  getAssetBytes,
  MAX_IMAGE_SIZE,
  putAssetBytes,
} from "../../../project/assets.ts";
import type { Asset } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import { importSvg } from "../../../project/svgImport.ts";
import { MAX_SIDE, readDoc, writeSvg, type VectorDoc } from "../../../project/vector.ts";
import { useCheckerStyle } from "./checkerStyle.ts";
import { isSvg, showImage } from "./pickedImage.ts";
import { VectorEditor } from "./VectorEditor.tsx";

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

function naturalSize(url: string) {
  return new Promise<{ width: number; height: number }>((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => resolve({ width: 0, height: 0 });
    image.src = url;
  });
}

/** The picture as shapes: ours read back, any other SVG turned into shapes, a bitmap kept as a backdrop. */
async function loadDoc(
  workspace: string,
  asset: Asset,
): Promise<{ doc: VectorDoc; ours: boolean } | string> {
  const blob = await getAssetBytes(workspace, asset.id);
  if (!blob) return "The picture couldn't be read.";
  if (isSvg(asset)) {
    const text = await blob.text();
    const doc = readDoc(text) ?? importSvg(text, newId);
    if (doc) return { doc, ours: true };
  }
  const url = await blobToDataUrl(new Blob([blob], { type: asset.type }));
  const size = await naturalSize(url);
  const width = Math.min(MAX_SIDE, Math.round(size.width) || 64);
  const height = Math.min(MAX_SIDE, Math.round(size.height) || 64);
  return { doc: { width, height, shapes: [], backdrop: url }, ours: false };
}

/** Opens a picture as shapes and saves it as they change. */
export function VectorMode({ asset }: { asset: Asset }) {
  const [doc, setDocState] = useState<VectorDoc | null>(null);
  // A bitmap asks before it's turned into an SVG.
  const [foreign, setForeign] = useState(false);
  const [problem, setProblem] = useState("");
  const checker = useCheckerStyle();
  const [loadError, setLoadError] = useState("");
  const docNow = useRef<VectorDoc | null>(null);
  const pending = useRef(0);
  const saving = useRef(Promise.resolve());
  const saveTimer = useRef(0);
  const scheduled = useRef(false);
  const current = useRef(asset);
  // The asset id the shapes on screen are (or are ahead of): its reload is skipped.
  const shownId = useRef<string | null>(null);
  useEffect(() => {
    current.current = asset;
  });

  // Our own saves come back as a new asset id; only a picture from elsewhere (Undo, another pick) reloads.
  useEffect(() => {
    if (pending.current > 0 || asset.id === shownId.current) return;
    let live = true;
    void loadDoc(store.state.workspace, asset).then((result) => {
      if (!live || pending.current > 0) return;
      if (typeof result === "string") return setLoadError(result);
      const loaded = result.doc;
      shownId.current = asset.id;
      setForeign(!result.ours);
      setLoadError("");
      docNow.current = loaded;
      setDocState(loaded);
    });
    return () => {
      live = false;
    };
  }, [asset]);

  // A burst of changes saves once, 250 ms after the last; `pending` counts saves not yet back.
  const save = () => {
    window.clearTimeout(saveTimer.current);
    if (!scheduled.current) {
      scheduled.current = true;
      pending.current++;
    }
    saveTimer.current = window.setTimeout(() => {
      scheduled.current = false;
      const snapshot = docNow.current;
      saving.current = saving.current.then(async () => {
        try {
          if (!snapshot) return;
          const blob = new Blob([writeSvg(snapshot)], { type: "image/svg+xml" });
          if (blob.size > MAX_IMAGE_SIZE) {
            setProblem(`Too large (${formatSize(blob.size)}/5 MB)!`);
            return;
          }
          setProblem("");
          const before = current.current;
          const { workspace } = store.state;
          const id = newId();
          await putAssetBytes(workspace, id, blob);
          if (store.state.workspace !== workspace) return;
          const name = isSvg(before) ? before.name : before.name.replace(/\.\w+$/, "") + ".svg";
          const next = { id, name, type: "image/svg+xml", size: blob.size };
          shownId.current = id;
          store.replaceImage(before.id, next);
          current.current = { ...before, ...next };
          showImage(id);
        } finally {
          pending.current--;
        }
      });
    }, 250);
  };
  const change = (next: VectorDoc, commit = true) => {
    docNow.current = next;
    setDocState(next);
    if (commit) save();
  };

  if (loadError)
    return (
      <Empty className="flex-1">
        <EmptyDescription>{loadError}</EmptyDescription>
      </Empty>
    );
  if (!doc)
    return (
      <Empty className="flex-1">
        <EmptyDescription>Loading…</EmptyDescription>
      </Empty>
    );

  if (foreign)
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 p-6 text-xs">
        <img
          src={doc.backdrop}
          alt={asset.name}
          draggable={false}
          className="max-h-48 max-w-full rounded-md border object-contain"
          style={checker}
        />
        <p className="max-w-sm text-center text-muted-fg">
          {isSvg(asset)
            ? `${asset.name} couldn't be read as shapes. Drawing shapes on it saves a new SVG, with the picture kept underneath.`
            : `${asset.name} is a bitmap picture. Drawing shapes on it saves it as an SVG, with the picture kept underneath.`}
        </p>
        <Button
          size="sm"
          onClick={() => {
            setForeign(false);
            change(doc);
          }}
        >
          Convert to Vector
        </Button>
        {problem && <p className="text-destructive">{problem}</p>}
      </div>
    );
  return (
    <VectorEditor asset={asset} doc={doc} docNow={docNow} problem={problem} onChange={change} />
  );
}
