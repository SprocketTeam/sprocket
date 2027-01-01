/** Screen pixels per game pixel that fit the room, or the largest whole number of them under that. */
export function fitScale(fit: number, whole: boolean, dpr = globalThis.devicePixelRatio || 1) {
  const device = fit * dpr;
  return whole && device >= 1 ? Math.floor(device + 1e-6) / dpr : fit;
}
