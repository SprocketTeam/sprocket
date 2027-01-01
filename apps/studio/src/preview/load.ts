import { licenseOf, SHARE_VIEW_HEADER, shareFileUrl, type ShareAccess } from "@sprocket/course";
import { readLinkedProject, type LinkedProject } from "../editor/projects/projectLink.ts";
import { fileText, projectFiles } from "../project/changes.ts";
import { findScript, type NodeScript } from "../project/model.ts";

export interface PreviewScript {
  id: string;
  path: string;
  script: NodeScript;
  code: string;
}

export interface Preview {
  linked: LinkedProject;
  name: string;
  /** Who shared it, or the site the file is on. */
  from: string;
  /** Its page, where it plays. Only for a shared project. */
  share?: string;
  copies: boolean;
  /** What someone may do with a copy. Only for a shared project. */
  license?: string;
  scripts: PreviewScript[];
}

export type PreviewResult = Preview | { error: string };

const scriptsOf = ({ project }: LinkedProject): PreviewScript[] =>
  projectFiles(project)
    .filter((f) => f.kind === "script")
    .flatMap(({ id, path }) => {
      const script = findScript(project, id)?.script;
      return script ? [{ id, path, script, code: fileText(project, id, "script") ?? "" }] : [];
    })
    .sort((a, b) => a.path.localeCompare(b.path));

async function orError(work: () => Promise<PreviewResult>): Promise<PreviewResult> {
  try {
    return await work();
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

function licenseText(id: string | undefined) {
  const { name, allows } = licenseOf(id);
  return `${name}. ${allows}.`;
}

/** Reads a shared project to look at. Nothing in it runs, and nothing is saved on this device. */
export const previewShare = (share: string) =>
  orError(async () => {
    const file = shareFileUrl(share, location.origin);
    const response = await fetch(file.replace(/\/file$/, ""), { credentials: "same-origin" }).catch(
      () => undefined,
    );
    if (!response) throw new Error("Couldn't load the project. Check your internet connection.");
    const about = (await response.json().catch(() => null)) as {
      error?: string;
      name: string;
      username: string;
      license?: string;
      access: ShareAccess;
      pass?: string;
    } | null;
    if (!response.ok || !about) throw new Error(about?.error ?? "Couldn't load the project.");
    // Someone who may make a copy may see the blocks, and the server knows no other way in.
    if (!about.access.blocks)
      return { error: "The person who shared this project doesn't show its blocks." };
    const linked = await readLinkedProject(about.pass ? `${file}?pass=${about.pass}` : file, {
      [SHARE_VIEW_HEADER]: "1",
    });
    return {
      linked,
      name: about.name,
      from: `By ${about.username}`,
      share,
      copies: about.access.copies,
      license: licenseText(about.license),
      scripts: scriptsOf(linked),
    };
  });

/** The same for a `.sprocket` file on any site that lets others read it. */
export const previewFile = (address: string) =>
  orError(async () => {
    if (!/^https?:$/.test(URL.parse(address)?.protocol ?? ""))
      return { error: "This link has no project file." };
    const linked = await readLinkedProject(address);
    return {
      linked,
      name: linked.project.name,
      from: `From ${linked.host}`,
      copies: true,
      scripts: scriptsOf(linked),
    };
  });
