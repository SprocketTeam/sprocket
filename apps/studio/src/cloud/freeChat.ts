import type { Program } from "@sprocket/lang";
import { NETWORKING } from "../networking/ids.ts";
import { fromFile } from "../project/files.ts";
import { allNodes, type Project } from "../project/model.ts";
import { describeFreeChat, type FreeChat } from "./chatFound.ts";

// Free chat (ADR 0087): whether text that a player types can reach other players. This is a simple
// version for forks: a project with somewhere to type and a block that sends values is refused.
// Sprocket's own server has a private one that follows the values (`packages/safety/vite.ts`).

const SENDS: Record<string, string> = {
  share: "share",
  setPlayerValue: "set player's value",
  setRoomValue: "set room value",
  sendMessage: "send message",
  sendMessageTo: "send message to player",
  setPlayerId: "set my player ID",
  sendText: "send text to a web address",
  sendOver: "send over the connection",
};

export interface Upload {
  project?: Project;
  problem?: string;
  chat?: FreeChat[];
}

/** The blocks that can send text someone types to other players. None: the project has no free chat. */
export function findFreeChat(project: Project): FreeChat[] {
  const typedIn = project.scenes
    .flatMap((scene) => allNodes(scene.root))
    .find((node) => node.type === "TextInput");
  const files = [
    ...(project.files ?? []),
    ...(project.bases ?? []).flatMap((base) => base.scripts ?? []),
  ];
  const found: FreeChat[] = [];
  let asks = false;
  const visit = (value: unknown, script: { id: string; name: string }) => {
    if (!value || typeof value !== "object") return;
    const at = value as Record<string, unknown>;
    if (at.disabled === true) return;
    if (at.kind === "call" && at.name === "ask") asks = true;
    const block = at.kind === "extension" && at.extension === NETWORKING && SENDS[String(at.block)];
    if (block)
      found.push({
        scriptId: script.id,
        scriptName: script.name,
        blockId: typeof at.id === "string" ? at.id : "",
        block,
        ...(typedIn && { input: typedIn.name }),
      });
    for (const inside of Object.values(at)) visit(inside, script);
  };
  for (const file of files) visit(file.program satisfies Program | undefined, file);
  return typedIn || asks ? found : [];
}

/** Why the project can't be shared, or nothing when it has no free chat. */
export function freeChatProblem(project: Project): string | undefined {
  const [first] = findFreeChat(project);
  return (
    first &&
    `This project sends text that players type to other players, so it can't be shared. Look at ${describeFreeChat(first)}.`
  );
}

/** Reads a `.sprocket` file that someone shares: the project, and why it can't be shared, if it can't. */
export function readUpload(file: ArrayBuffer): Upload {
  try {
    const { project } = fromFile(new Uint8Array(file), "This file", { assets: false });
    return { project, problem: freeChatProblem(project), chat: findFreeChat(project) };
  } catch {
    return {};
  }
}
