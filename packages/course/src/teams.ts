// Teams (ADR 0106) and the trash (ADR 0107): what the site and the studio agree on.

/** How long a deleted project stays in the trash. */
export const TRASH_DAYS = 30;

export const TEAM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A team, as the site tells only the studio's server about it. */
export interface TeamForStudio {
  id: string;
  name: string;
  /** Whose storage its projects use. */
  ownerId: string;
  /** Null when nobody else can see the owner anymore. */
  owner: string | null;
  /** One that belongs to an organization, whose ID is `ownerId` (ADR 0109). */
  organization?: boolean;
  /** In an organization's team, whether whoever asks may move and delete any of its projects. */
  manage?: boolean;
}

/** With what a write has to know. The limits are the owner's. */
export interface TeamRoom extends TeamForStudio {
  storageMb: number;
  /** Null for no limit. */
  projects: number | null;
}

/** Null for one that nobody saved since its type was kept (ADR 0116). */
export type CloudType = "app" | "game" | null;

export const readCloudType = (value: unknown): CloudType =>
  value === "app" || value === "game" ? value : null;

/** A project in Sprocket Cloud, in a list. */
export interface CloudFile {
  id: string;
  name: string;
  size: number;
  updatedAt: number;
}

export interface TeamProject extends CloudFile {
  /** Whether this person may move it out or put it in the trash: the team's owner, or who added it. */
  manage: boolean;
}

export interface TeamWithProjects {
  id: string;
  name: string;
  owner: string | null;
  mine: boolean;
  projects: TeamProject[];
}

export interface TrashedProject {
  /** The item's own ID, because a project can be in the trash more than once. */
  id: string;
  name: string;
  /** Missing from an older studio. */
  type?: CloudType;
  size: number;
  deletedAt: number;
  /** When it's deleted for good. */
  until: number;
  team: { id: string; name: string } | null;
}

/** Everything that counts toward someone's storage, except what's in the trash. */
export interface KeptInCloud {
  projects: { id: string; name: string; type: CloudType; bytes: number; updatedAt: number }[];
  /** Their projects in lessons (ADR 0118). Missing from an older studio. */
  lessons?: {
    /** The lesson's ID. */
    id: string;
    name: string;
    /** Whether the lesson can still be opened. */
    open: boolean;
    bytes: number;
    updatedAt: number;
  }[];
  /** Copies that people open by link. */
  shared: { id: string; projectId: string; name: string; bytes: number; updatedAt: number }[];
  /** In the teams they own. */
  teams: {
    id: string;
    team: string;
    name: string;
    type: CloudType;
    bytes: number;
    updatedAt: number;
  }[];
}

/** What someone keeps in Sprocket Cloud, in bytes. */
export interface CloudStorage {
  /** Their own projects, lessons, shared ones, and trash. */
  own: number;
  /** The same for the teams they own. */
  teams: number;
  /** How much of both is in the trash. */
  trash: number;
  /** What each of their teams has for itself. The other teams share the rest with their own projects. */
  reserves: { team: string; bytes: number; used: number }[];
}

/** What a team keeps, in bytes, for the people in it. */
export interface TeamStorage {
  used: number;
  /** How much of it is in the trash. */
  trash: number;
  /** Null while it shares its owner's storage. */
  reserve: number | null;
}

/** Why a team's project couldn't be saved, with the server's error. */
export type SaveProblem =
  /** Someone else saved it after this version. */
  | "changed"
  /** It isn't in the team anymore. */
  | "gone"
  /** They aren't in the team anymore. */
  | "left";
