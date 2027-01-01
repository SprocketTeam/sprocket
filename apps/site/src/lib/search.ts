// Search parameters stay plain text. The router reads `?id=12` as a number and writes quotes around
// some text otherwise, and signed addresses (ADR 0065) have to come back exactly as they were sent.
export type Search = Record<string, string | string[]>;

export function parseSearch(text: string): Search {
  const search: Search = {};
  const params = new URLSearchParams(text);
  for (const name of new Set(params.keys())) {
    const all = params.getAll(name);
    search[name] = all.length > 1 ? all : all[0]!;
  }
  return search;
}

export function stringifySearch(search: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(search))
    for (const one of Array.isArray(value) ? value : [value])
      if (typeof one === "string" || typeof one === "number" || typeof one === "boolean")
        params.append(name, String(one));
  return params.size ? `?${params}` : "";
}
