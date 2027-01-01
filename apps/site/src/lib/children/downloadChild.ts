import { Zip } from "#lib/account/zip.ts";

/** A child of the signed-in parent, or the secret from an emailed link. */
export type Who = { id: string } | { token: string };

const get = (who: Who, project?: string) =>
  fetch("/api/children/download", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ who, project }),
  });

/** One file at a time, so a big account never has to fit in the Worker. */
export async function downloadChild(
  who: Who,
  onProgress: (done: number, total: number) => void,
): Promise<Blob> {
  const response = await get(who);
  if (!response.ok) throw new Error("Couldn't download the account. Try again.");
  const { account, projects, lessons, cloudVariables, settings } = (await response.json()) as {
    account: object;
    projects: { id: string; name: string }[];
    lessons: object[];
    cloudVariables: object;
    settings: unknown;
  };
  const zip = new Zip();
  const json = (name: string, value: unknown) =>
    zip.add("", name, ".json", JSON.stringify(value, null, 2));
  await json("Account", account);
  await json("Lessons", lessons);
  await json("Cloud Variables", cloudVariables);
  await json("Settings", settings ?? {});
  const missing: string[] = [];
  let done = 0;
  onProgress(done, projects.length);
  for (const { id, name } of projects) {
    const file = await get(who, id);
    // A file that's already gone can't keep a parent from deleting the account.
    if (file.status === 404) missing.push(name);
    else if (!file.ok) throw new Error(`Couldn't download “${name}”. Try again.`);
    else await zip.add("Projects/", name, ".sprocket", await file.blob());
    onProgress(++done, projects.length);
  }
  if (missing.length) await json("Missing Projects", missing);
  return zip.blob();
}
