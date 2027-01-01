import { createRequest } from "../../../extensions/requests.ts";
import { kept } from "../../../hot.ts";

export const showFrames = kept(import.meta.hot, "showFrames", () => createRequest(true));
export const onionSkin = kept(import.meta.hot, "onionSkin", () => createRequest(false));

/** Colors painted with lately, newest first, for the session. */
export const recentColors = kept(import.meta.hot, "recentColors", () =>
  createRequest<string[]>([]),
);

const RECENT = 12;

export function usedColor(color: string) {
  const now = recentColors.get();
  if (!color || now[0] === color) return;
  recentColors.set([color, ...now.filter((c) => c !== color)].slice(0, RECENT));
}

/** What the open Sprite Editor can do, for commands. */
export interface SpriteActions {
  flip: (across: boolean) => void;
  fit: () => void;
  selectAll: () => void;
  hasPicked: () => boolean;
  copy: () => void;
  cut: () => void;
  paste: () => void;
  canPaste: () => boolean;
  remove: () => void;
  duplicate?: () => void;
  rotate?: () => void;
  resizeCanvas: () => void;
  crop: () => void;
}

export const activeSprite = kept(import.meta.hot, "activeSprite", () =>
  createRequest<SpriteActions | null>(null),
);
