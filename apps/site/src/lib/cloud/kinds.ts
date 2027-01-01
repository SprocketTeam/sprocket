import type { CloudType, KeptInCloud } from "@sprocket/course";
import type { Usage } from "../server/usage.ts";

// The parts of someone's storage, and which of them the Sprocket Cloud page shows (ADR 0116).

/** In the bar's order. A part always has its color, whichever others there are. */
export const KINDS = [
  { id: "games", name: "Games", color: "bg-chart-1" },
  { id: "apps", name: "Apps", color: "bg-chart-2" },
  { id: "other", name: "Other Projects", color: "bg-chart-5" },
  { id: "shared", name: "Shared Copies", color: "bg-chart-3" },
  { id: "teams", name: "Team Reserve", color: "bg-chart-4" },
  { id: "trash", name: "Trash", color: "bg-muted-fg" },
] as const;
export type Kind = (typeof KINDS)[number]["id"];

export const readKind = (value: unknown): Kind | undefined =>
  KINDS.find(({ id }) => id === value)?.id;

export interface CloudQuery {
  /** Nothing shows every project of their own. */
  kind?: Kind;
  text: string;
}

/** From the address's `query`, or what someone types: `type:games space` is the games with "space" in their name. */
export function readQuery(value: unknown): CloudQuery {
  const typed = typeof value === "string" || typeof value === "number" ? String(value) : "";
  const found = /(?:^|\s)type:(\w+)(?:\s|$)/.exec(typed);
  const kind = readKind(found?.[1]);
  return kind ? { kind, text: typed.replace(found![0], " ").trimStart() } : { text: typed };
}

/** Nothing when there's nothing to search for, so the address stays short. */
export const writeQuery = ({ kind, text }: CloudQuery): string | undefined =>
  [kind && `type:${kind}`, text].filter(Boolean).join(" ") || undefined;

export const kindOf = (type: CloudType) =>
  type === "game" ? "games" : type === "app" ? "apps" : "other";

const sum = (files: { bytes: number }[]) => files.reduce((total, { bytes }) => total + bytes, 0);

/** What's set aside for teams and still empty. Nothing else can use it, so it isn't free. */
export const unusedReserve = ({ reserves }: Pick<Usage, "reserves">) =>
  reserves.reduce((total, { bytes, used }) => total + Math.max(0, bytes - used), 0);

export function bytesOfKinds(
  kept: KeptInCloud,
  usage: Pick<Usage, "trash" | "reserves">,
): Record<Kind, number> {
  const own = (kind: Kind) => sum(kept.projects.filter(({ type }) => kindOf(type) === kind));
  return {
    games: own("games"),
    apps: own("apps"),
    other: own("other"),
    shared: sum(kept.shared),
    teams: sum(kept.teams) + unusedReserve(usage),
    trash: usage.trash,
  };
}
