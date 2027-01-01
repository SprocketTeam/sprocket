import type { Asset } from "../../../project/model.ts";

export interface PickRow {
  asset: Asset;
  /** The image it was cut from, for a cut. */
  parent?: string;
  /** How many cuts it has, for an image cut into frames. */
  cuts: number;
  open: boolean;
}

/**
 * The rows the image picker lists: each image, its cuts under it when it's open, and the cuts
 * only there. A search shows the images and cuts that match, with matching cuts under their image.
 */
export function pickRows(
  images: readonly Asset[],
  cuts: ReadonlyMap<string, readonly Asset[]>,
  query: string,
  open: ReadonlySet<string>,
): PickRow[] {
  const cutIds = new Set([...cuts.values()].flat().map((a) => a.id));
  const q = query.trim().toLowerCase();
  const matches = (a: Asset) => !q || a.name.toLowerCase().includes(q);
  return images
    .filter((a) => !cutIds.has(a.id))
    .flatMap((image) => {
      const own = cuts.get(image.id) ?? [];
      const found = q ? own.filter(matches) : [];
      if (!matches(image) && !found.length) return [];
      const shown = found.length ? found : open.has(image.id) ? own : [];
      return [
        { asset: image, cuts: own.length, open: shown.length > 0 },
        ...shown.map((cut) => ({ asset: cut, parent: image.id, cuts: 0, open: false })),
      ];
    });
}
