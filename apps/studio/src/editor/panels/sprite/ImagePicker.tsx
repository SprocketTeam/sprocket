import { RiAddLine } from "@remixicon/react";
import { useState } from "react";
import { Button } from "@sprocket/ui/chrome/button";
import { ValueInput } from "@sprocket/ui/value-input";
import { newId } from "../../../id";
import { InputGroup } from "@sprocket/ui/chrome/input-group";
import { assetRef, assetsOf, freeAssetName, putAssetBytes } from "../../../project/assets.ts";
import type { Asset } from "../../../project/model.ts";
import { makePixels } from "../../../project/sheetCutter.ts";
import { store } from "../../../project/store.ts";
import { emptyDoc, writeSvg } from "../../../project/vector.ts";
import { pixelsToPng } from "../slicer/sheetImage.ts";
import { showImage } from "./pickedImage.ts";
import { pickImages } from "../../projects/images.ts";
import { ImageSelect } from "../../../ui/ImagePropEdit.tsx";
import { parseImageValue } from "../../../ui/imageValue.ts";

export function ImagePicker({ current }: { current: Asset | undefined }) {
  const upload = () =>
    void pickImages().then(([added]) => {
      if (added) showImage(added.id);
    });
  return (
    <InputGroup className="w-40">
      <ImageSelect
        value={current ? assetRef(current.id) : null}
        placeholder="Pick an image"
        onUpload={upload}
        onChange={(key) => {
          const id = parseImageValue(key);
          if (id.source === "asset") showImage(id.id);
        }}
      />
    </InputGroup>
  );
}

const NEW_SIZES = ["16×16", "32×32", "64×64", "128×128", "256×256", "64×32", "32×64"];

/** "64×32", "64x32" or "64" (square), each side 1 to 1024. */
function readSize(text: string): { width: number; height: number } | null {
  const m = /^\s*(\d+)\s*(?:[x×*]\s*(\d+))?\s*$/i.exec(text);
  if (!m) return null;
  const width = Number(m[1]);
  const height = Number(m[2] ?? m[1]);
  const ok = (n: number) => n >= 1 && n <= 1024;
  return ok(width) && ok(height) ? { width, height } : null;
}

/** Makes a blank picture to draw on: pixels for Bitmap, an empty SVG for Vector. */
export function NewImageButton({ vector = false }: { vector?: boolean }) {
  const [size, setSize] = useState("32×32");
  const create = async () => {
    const { width, height } = readSize(size) ?? { width: 32, height: 32 };
    const blob = vector
      ? new Blob([writeSvg(emptyDoc(width, height))], { type: "image/svg+xml" })
      : await pixelsToPng(makePixels(width, height));
    const { workspace, project } = store.state;
    const asset: Asset = {
      id: newId(),
      name: freeAssetName(
        assetsOf(project).map((a) => a.name),
        vector ? "drawing.svg" : "drawing.png",
      ),
      type: vector ? "image/svg+xml" : "image/png",
      size: blob.size,
    };
    await putAssetBytes(workspace, asset.id, blob);
    if (store.state.workspace !== workspace) return;
    store.addAssets([asset]);
    showImage(asset.id);
  };
  return (
    <div className="flex items-center gap-1">
      <div className="w-24">
        <ValueInput
          aria-label="New image size"
          value={size}
          options={NEW_SIZES}
          accepts={(t) => readSize(t) !== null}
          onCommit={(t) => {
            const read = readSize(t);
            if (read) setSize(`${read.width}×${read.height}`);
          }}
        />
      </div>
      <Button variant="outline" onClick={() => void create()}>
        <RiAddLine /> New Image
      </Button>
    </div>
  );
}
