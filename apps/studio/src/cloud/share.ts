import type { FreeChat } from "./chatFound.ts";
import {
  publicProjectUrl,
  SHARE_ID,
  shareEmbedUrl,
  shareUrl,
  type License,
  type ShareAccess,
  type ShareAudience,
} from "@sprocket/course";
import { accountServer, authHeaders } from "../account/desktopAccount.ts";
import { accountSite, type SharingBlocked } from "../account/client.ts";
import { createRequest } from "../extensions/requests.ts";
import { projectFile } from "../project/files.ts";
import { store } from "../project/store.ts";
import { CLOUD } from "./extension.ts";
import { originOf } from "./origin.ts";
import type { RudeFile } from "./sharedText.ts";
import { teamLinkOf } from "./teamLink.ts";

// Sharing the open project by link (ADR 0066). The link has the version from when it was shared.

export interface OwnShare {
  id: string;
  name: string;
  version: number;
  updatedAt: number;
  access: ShareAccess;
  audience: ShareAudience;
  /** Only a public one has it. */
  number?: number;
  /** On the owner's profile. Missing from an older server. */
  listed?: boolean;
  /** Whether people can comment. Missing from an older server. */
  comments?: boolean;
  /** Sprocket took it down: the reason, which can be empty. */
  removed?: string;
  /** Reports hid it until Sprocket's team looks at it (ADR 0085). */
  hidden?: boolean;
  /** A name that waits for review. Visitors see `name` until then (ADR 0086). */
  waitingName?: string;
  nameRefused?: boolean;
  /** Visitors see this one. */
  tagline: string;
  waitingTagline?: string;
  taglineRefused?: boolean;
  license: License;
}

export interface ShareState {
  share: OwnShare | null;
  /** Whether this account may share. */
  allowed: boolean;
  blocked?: SharingBlocked;
  /** When a week without sharing ends, in milliseconds. */
  until?: number | null;
  /** Whether this account's projects can have comments. */
  comments?: boolean;
}

export const shareRequest = createRequest(false);

/** A share that was refused for a word in one of the project's files. */
export class RudeWordError extends Error {
  readonly file: RudeFile;
  constructor(message: string, file: RudeFile) {
    super(message);
    this.file = file;
  }
}

/** A share that was refused because typed text can reach other players. */
export class FreeChatError extends Error {
  readonly chat: FreeChat[];
  constructor(message: string, chat: FreeChat[]) {
    super(message);
    this.chat = chat;
  }
}

async function ask(
  method: "GET" | "POST" | "DELETE",
  body: Blob | null = null,
  query: Record<string, string> = {},
): Promise<ShareState> {
  const search = new URLSearchParams(query).toString();
  const response = await fetch(
    `${accountServer()}/api/x/${CLOUD}/shares/${store.projectId()}${search && `?${search}`}`,
    {
      method,
      credentials: "same-origin",
      headers: {
        ...(await authHeaders()),
        ...(body && { "content-type": body.type || "application/octet-stream" }),
      },
      ...(body && { body }),
    },
  ).catch(() => {
    throw new Error("Couldn't reach Sprocket Cloud. Check your internet connection.");
  });
  const answer = (await response.json().catch(() => ({}))) as Partial<ShareState> & {
    error?: string;
    rude?: RudeFile;
    chat?: FreeChat[];
  };
  if (answer.rude) throw new RudeWordError(answer.error ?? "", answer.rude);
  if (answer.chat?.length) throw new FreeChatError(answer.error ?? "", answer.chat);
  if (!response.ok) throw new Error(answer.error ?? "Sprocket Cloud didn't answer. Try again.");
  return {
    share: answer.share ?? null,
    allowed: answer.allowed ?? true,
    blocked: answer.blocked,
    until: answer.until,
    comments: answer.comments,
  };
}

export const loadShare = () => ask("GET");
export const stopSharing = () => ask("DELETE");

export interface ShareChoices {
  audience: ShareAudience;
  access: ShareAccess;
  listed: boolean;
  comments: boolean;
  tagline: string;
  license: License;
}

/** Changes what visitors may do and where it shows, without sending them a newer version. */
export const changeShare = ({ access, ...choices }: Partial<ShareChoices>) =>
  ask(
    "POST",
    new Blob([JSON.stringify({ ...access, ...choices })], {
      type: "application/json",
    }),
  );

/** Shares the project as it is now, or updates what's shared. */
export async function shareProject({
  audience,
  access,
  listed,
  comments,
  tagline,
  license,
}: ShareChoices) {
  store.flushSave();
  const { workspace, project } = store.state;
  // The id finds the owner's own cloud data, so it stays out of what others get.
  const { id: _, signIn: __, ...shared } = project;
  const bytes = await projectFile(workspace, shared);
  const team = teamLinkOf(workspace);
  return ask("POST", new Blob([bytes as BlobPart]), {
    name: project.name,
    // Deleting it in the team ends the link too.
    ...(team && { team: team.id }),
    audience,
    ...originOf(workspace, project),
    blocks: String(access.blocks),
    copies: String(access.copies),
    embeds: String(access.embeds),
    listed: String(listed),
    comments: String(comments),
    tagline,
    license,
  });
}

export const linkTo = ({ id, number }: OwnShare) =>
  number ? publicProjectUrl(number, accountSite()) : shareUrl(id, accountSite());

const escapeAttribute = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export function embedCode(name: string, shareId: string, origin?: string) {
  if (!SHARE_ID.test(shareId)) return "";
  return `<iframe
  src="${shareEmbedUrl(shareId, origin)}"
  title="${escapeAttribute(name)}"
  width="800"
  height="490"
  style="border: 0"
  allow="autoplay *; fullscreen *; clipboard-write *; gamepad *"
></iframe>`;
}

export const embedCodeFor = (share: OwnShare) =>
  embedCode(share.name, share.id, accountServer() || undefined);
