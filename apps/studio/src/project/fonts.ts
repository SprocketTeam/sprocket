import { assetIdOf } from "./assets.ts";
import type { PropValue } from "./model.ts";

/** The CSS name an uploaded font is loaded under. */
export const familyOf = (assetId: string) => `font-${assetId}`;

/** A font prop as a CSS font family; undefined keeps the font around it. */
export function fontFamily(value: PropValue | undefined): string | undefined {
  const id = assetIdOf(value);
  return id ? `"${familyOf(id)}", sans-serif` : undefined;
}
