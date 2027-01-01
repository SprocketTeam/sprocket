import { CURSORS } from "@sprocket/lang";
import { createRequest } from "../../extensions/requests.ts";
import {
  acquireAssetUrl,
  assetIdOf,
  findAsset,
  isImage,
  releaseAssetUrl,
} from "../../project/assets.ts";
import { store } from "../../project/store.ts";

/** Whether the mouse cursor is hidden over the running game, until the mouse moves. */
export const cursorHidden = createRequest(false);

/** The CSS cursor the running game asked for; empty is the usual one. */
export const gameCursor = createRequest("");

export const hideCursor = () => cursorHidden.get() || cursorHidden.set(true);

/** Moving the mouse brings the cursor back; browsers also send moves of 0 when the page changes under it. */
export function pointerMoved(e: { movementX: number; movementY: number }) {
  if (cursorHidden.get() && (e.movementX || e.movementY)) cursorHidden.set(false);
}

// A later cursor block wins over an image that's still loading.
let asked = 0;

export function setGameCursor(cursor: string) {
  asked++;
  gameCursor.set(CURSORS.includes(cursor) ? cursor : "");
}

// Browsers drop cursor images bigger than 128px, and WebKit can't load a blob URL as one.
const MAX_CURSOR = 64;

export async function setGameCursorImage(ref: string) {
  const turn = ++asked;
  const { project, workspace } = store.state;
  const asset = findAsset(project, assetIdOf(ref) ?? "");
  if (!asset || !isImage(asset)) return gameCursor.set("");
  const url = await acquireAssetUrl(workspace, asset.id);
  try {
    if (!url) return turn === asked && gameCursor.set("");
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, MAX_CURSOR / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (turn === asked) gameCursor.set(`url(${canvas.toDataURL()}) 0 0, auto`);
  } catch {
    if (turn === asked) gameCursor.set("");
  } finally {
    releaseAssetUrl(workspace, asset.id);
  }
}

export function resetGameCursor() {
  asked++;
  cursorHidden.set(false);
  gameCursor.set("");
}
