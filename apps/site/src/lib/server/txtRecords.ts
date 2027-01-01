import { PageError } from "../pageError.ts";

/** The TXT records of a name, over HTTPS because a Worker has no DNS of its own. */
export async function txtRecords(name: string): Promise<string[]> {
  const response = await fetch(
    `https://cloudflare-dns.com/dns-query?${new URLSearchParams({ name, type: "TXT" })}`,
    { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(6000) },
  ).catch(() => null);
  const body = response?.ok
    ? ((await response.json().catch(() => null)) as {
        Answer?: { type: number; data: string }[];
      } | null)
    : null;
  if (!body) throw new PageError(503, "Couldn't look up the record. Try again.");
  // A long one comes in several quoted parts.
  return (body.Answer ?? [])
    .filter(({ type }) => type === 16)
    .map(({ data }) => data.replace(/^"|"$/g, "").replace(/"\s+"/g, ""));
}
