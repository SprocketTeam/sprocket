import { RiScissorsCutLine } from "@remixicon/react";
import { useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { Input } from "@sprocket/ui/chrome/input";
import { Switch } from "@sprocket/ui/chrome/switch";
import { newId } from "../../../id";
import {
  assetsOf,
  formatSize,
  freeAssetName,
  MAX_PROJECT_ASSETS,
  putAssetBytes,
} from "../../../project/assets.ts";
import { locateNode, type Asset } from "../../../project/model.ts";
import { PIXEL_ART_CELL, type Pixels } from "../../../project/sheetCutter.ts";
import { store, useStudio } from "../../../project/store.ts";
import { Row } from "./fields.tsx";
import { pixelsToPng } from "./sheetImage.ts";

const baseName = (name: string) => name.replace(/\.[^.]+$/, "").trim() || "sheet";

/** Turns the cut frames into images, and into the selected Sprite's animation. */
export function MakeFrames({
  asset,
  frames,
  cuts,
  fps,
}: {
  asset: Asset;
  frames: Pixels[];
  cuts: { width: number; height: number }[];
  fps: number;
}) {
  const name = baseName(asset.name);
  const spriteId = useStudio((s) =>
    locateNode(s.project, s.selectedId)?.node.type === "Sprite" ? s.selectedId : "",
  );
  const spriteName = useStudio((s) => (spriteId ? locateNode(s.project, spriteId)?.node.name : ""));
  const sprite = spriteId && spriteName ? { id: spriteId, name: spriteName } : undefined;
  const small =
    cuts.length > 0 && cuts.every((c) => c.width <= PIXEL_ART_CELL && c.height <= PIXEL_ART_CELL);
  const [animate, setAnimate] = useState(true);
  const [animation, setAnimation] = useState(name.toLowerCase());
  const [pickedSharp, setPickedSharp] = useState<boolean | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const sharp = pickedSharp ?? small;

  const make = async () => {
    setBusy(true);
    setProblem("");
    try {
      const { workspace, project } = store.state;
      const blobs = await Promise.all(frames.map(pixelsToPng));
      const used = assetsOf(project).reduce((sum, a) => sum + a.size, 0);
      const adding = blobs.reduce((sum, b) => sum + b.size, 0);
      if (used + adding > MAX_PROJECT_ASSETS) {
        setProblem(
          `The frames are ${formatSize(adding)} and don't fit: a project's files can add up to 50 MB.`,
        );
        return;
      }
      const taken = assetsOf(project).map((a) => a.name);
      const assets: Asset[] = blobs.map((blob, i) => {
        const frame: Asset = {
          id: newId(),
          name: freeAssetName(taken, `${name} ${i + 1}.png`),
          type: "image/png",
          size: blob.size,
        };
        taken.push(frame.name);
        return frame;
      });
      await Promise.all(assets.map((a, i) => putAssetBytes(workspace, a.id, blobs[i]!)));
      if (store.state.workspace !== workspace) return;
      store.cutSheet({
        name,
        parent: asset.folder,
        frames: assets,
        smoothing: !sharp,
        ...(sprite &&
          animate && {
            animation: { spriteId: sprite.id, name: animation.trim() || name, fps },
          }),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex shrink-0 flex-col gap-2 border-t p-3">
      {sprite ? (
        <>
          {animate && (
            <>
              <Row label="Animation">
                <Input
                  aria-label="Animation name"
                  value={animation}
                  onChange={(e) => setAnimation(e.target.value)}
                  className="h-6 text-xs"
                />
              </Row>
              <Row label="Sharp pixels">
                <Switch checked={sharp} onCheckedChange={setPickedSharp} />
              </Row>
            </>
          )}
          <Row label={`Add to ${sprite.name}`}>
            <Switch checked={animate} onCheckedChange={setAnimate} />
          </Row>
        </>
      ) : (
        <p className="text-2xs text-muted-fg">
          Select a Sprite to add the frames as its animation.
        </p>
      )}
      {problem && <p className="text-destructive">{problem}</p>}
      <Button
        disabled={busy}
        disabledWhy={!frames.length ? "Draw a frame on the picture first" : undefined}
        onClick={() => void make()}
      >
        <RiScissorsCutLine /> Make {frames.length} {frames.length === 1 ? "Frame" : "Frames"}
      </Button>
    </div>
  );
}
