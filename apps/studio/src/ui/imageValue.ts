import { assetIdOf } from "../project/assets.ts";

export type ImageValue =
  | { source: "none" }
  | { source: "asset"; id: string }
  | { source: "web"; url: string };

export function parseImageValue(value: string): ImageValue {
  const id = assetIdOf(value);
  if (id) return { source: "asset", id };
  if (value.trim() === "") return { source: "none" };
  return { source: "web", url: value };
}

const EMOJI_PREFIX = "data:image/svg+xml,";

/** The emoji an `emojiImage` value draws, if it's one. */
export function emojiOf(value: string): string | undefined {
  if (!value.startsWith(EMOJI_PREFIX)) return undefined;
  try {
    return /<text[^>]*>([^<]+)<\/text>/.exec(
      decodeURIComponent(value.slice(EMOJI_PREFIX.length)),
    )?.[1];
  } catch {
    return undefined;
  }
}
