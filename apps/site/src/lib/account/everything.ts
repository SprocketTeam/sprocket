import { loadActivity } from "./activity.ts";
import { Zip } from "./zip.ts";

interface File {
  id: string;
  name: string;
}

/** What the studio's `/api/account/everything` answers with. */
interface FromStudio {
  projects: File[];
  shares: (File & { removed?: string })[];
  /** Missing from an older Studio. */
  trash?: File[];
  /** Their projects in lessons (ADR 0118). */
  lessonProjects?: File[];
  /** In the teams that this person owns. */
  teamProjects?: (File & { team: string })[];
  [other: string]: unknown;
}

async function ask(url: string): Promise<Response> {
  const response = await fetch(url, { credentials: "include" }).catch(() => null);
  if (response?.ok) return response;
  const body = (await response?.json().catch(() => null)) as { error?: string } | null;
  throw new Error(body?.error ?? "Couldn't reach Sprocket Studio. Check your internet connection.");
}

/**
 * Everything Sprocket keeps for an account, as a zip. It throws when any part is missing, so
 * nobody deletes their account trusting half a copy.
 */
export async function everything(
  studio: string,
  account: object,
  onProgress: (done: number, total: number) => void,
): Promise<Blob> {
  const url = `${studio}/api/account/everything`;
  const data = (await (await ask(url)).json()) as FromStudio;
  const { projects, shares, ...rest } = data;
  const zip = new Zip();
  const json = (name: string, value: unknown) =>
    zip.add("", name, ".json", JSON.stringify(value, null, 2));
  await json("Account", account);
  await json("People, likes, and comments", await loadActivity());
  await json("Sprocket Cloud", { projects, shares, ...rest });
  const { trash = [], teamProjects = [], lessonProjects = [] } = data;
  const files = [
    ...projects.map((p) => ({ ...p, folder: "Projects/", query: { project: p.id } })),
    ...lessonProjects.map((p) => ({ ...p, folder: "Lessons/", query: { lesson: p.id } })),
    ...teamProjects.map((p) => ({
      ...p,
      folder: "Team projects/",
      query: { project: p.id, team: p.team },
    })),
    ...trash.map((t) => ({ ...t, folder: "Trash/", query: { trash: t.id } })),
    ...shares.map((s) => ({ ...s, folder: "Shared projects/", query: { share: s.id } })),
  ];
  let done = 0;
  onProgress(done, files.length);
  for (const { name, folder, query } of files) {
    const file = await ask(`${url}?${new URLSearchParams(query)}`);
    await zip.add(folder, name, ".sprocket", await file.blob());
    onProgress(++done, files.length);
  }
  return zip.blob();
}
