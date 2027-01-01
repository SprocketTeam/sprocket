export const WIPE_PATH = "/__sprocket/wipe";
export const WIPE_HEADER = "x-sprocket-wipe";

/** Asks this app's dev server to delete what's kept on this computer (`wipe.ts`). Gives what went wrong. */
export async function wipeLocal(what: "database" | "account"): Promise<string | undefined> {
  const response = await fetch(`${WIPE_PATH}/${what}`, {
    method: "POST",
    headers: { [WIPE_HEADER]: "yes" },
  }).catch(() => undefined);
  if (!response) return "Couldn't reach the dev server.";
  if (response.ok) return undefined;
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? `The dev server answered ${response.status}.`;
}
