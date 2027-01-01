/** From an address: `?page=3`. */
export function pageNumber(value: unknown): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 1 && page <= 1000 ? page : 1;
}
