// What a game and the rooms server say to each other (ADR 0061). Everything is a small JSON message.

export const PROTOCOL = 1;
export const MAX_PLAYERS = 8;
/** The largest room any server can have; each sets how many it allows. */
export const MOST_PLAYERS = 1000;
export const MAX_NAME = 16;
export const MAX_ID = 64;
/** Longest text value, longest key, and most keys a player or a room can have. */
export const MAX_TEXT = 200;
export const MAX_KEY = 40;
export const MAX_PLAYER_KEYS = 24;
export const MAX_ROOM_KEYS = 100;
/** A match keeps more, for things like pickups and shots. */
export const MAX_MATCH_KEYS = 500;
/** Most room messages in one send; the rest wait for the next. */
export const MAX_SAYS = 20;

// No 0, O, 1, I, or L, which look alike when someone reads a code out.
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 5;

export type Shared = number | string | boolean;
export type Values = Record<string, Shared>;

export interface PlayerInfo {
  /** From 1, and the same until they leave for good. */
  number: number;
  /** Never given to anyone else, unlike the number. Everyone in the room sees it. */
  id?: string;
  name: string;
  /** What the player shares about themselves. */
  own: Values;
  /** What the host set on them, like a score. It wins over `own`. */
  given: Values;
  /** Their connection dropped, and the host keeps dropped players in the room. */
  dropped?: boolean;
}

/** A message for everyone else in the room, or for one player with `to`. It isn't kept. */
export interface Said {
  name: string;
  value: Shared;
}

/** What the host can set about the room. The server keeps numbers within its own limits. */
export interface RoomRules {
  locked?: boolean;
  size?: number;
  /** Dropped players stay in the room, marked as dropped, until their place is given up. */
  keepDropped?: boolean;
  /** Seconds a dropped player's number and values are kept. */
  keepPlace?: number;
  /** Seconds the room is kept with nobody in it. */
  keepRoom?: number;
}

export type ClientMessage =
  | {
      type: "join";
      protocol: number;
      name: string;
      /** A secret only this player and the server know, to get their place back after a dropped connection. */
      session: string;
      /** The ID to have; without one, the server makes it up. */
      id?: string;
      /** `create`: only a new room. `join`: only one with people in it. `resume`: back after a drop. */
      how: "create" | "join" | "resume";
      /** With `create`: list the room for anyone who plays this shared project (ADR 0091). */
      share?: string;
      /** A match: the version of the shared project this copy opened. */
      version?: number;
      own: Values;
      away: boolean;
    }
  | { type: "share"; set: Values }
  | { type: "give"; player: number; set: Values }
  | { type: "room"; set: Values }
  | { type: "say"; messages: (Said & { to?: number })[] }
  /** The host only. */
  | ({ type: "manage"; remove?: number; host?: number } & RoomRules)
  | { type: "away"; away: boolean }
  | { type: "ping"; at: number }
  | { type: "leave" };

export type Refusal =
  | "missing"
  | "taken"
  | "full"
  | "locked"
  | "removed"
  | "version"
  | "id"
  /** A match: the project was shared again since this copy opened. */
  | "outdated"
  /** Its scripts have problems, or ran past a limit. */
  | "broken"
  /** They did nothing for a long time. */
  | "idle"
  /** It ran as long as a match can, or nobody was playing. */
  | "over"
  /** Matches are turned off, or this month's are used up. */
  | "off";

export type ServerMessage =
  | {
      type: "welcome";
      you: number;
      host: number;
      /** Seconds since the room opened, the same clock for everyone. */
      clock: number;
      players: PlayerInfo[];
      room: Values;
      /** The most players this server allows in a room. */
      most?: number;
      /** A match: the server decides, and `host` is 0. */
      server?: boolean;
      /** Strangers can find it in the project's list. */
      public?: boolean;
    }
  /** Whether the room is one that strangers can find. The player who asked always gets an answer. */
  | { type: "public"; public: boolean }
  | { type: "refused"; reason: Refusal }
  | { type: "joined"; player: PlayerInfo }
  | { type: "left"; player: number }
  | { type: "dropped"; player: number }
  | { type: "host"; host: number }
  | { type: "share"; player: number; set: Values }
  | { type: "give"; player: number; set: Values }
  | { type: "room"; set: Values }
  /** What a match changed since the last one: the room's values, and the players'. */
  | { type: "sync"; room?: Values; players?: Record<number, Values> }
  /** From 0, it's from a match's scripts. */
  | { type: "said"; from: number; messages: Said[] }
  | { type: "pong"; at: number; clock: number };

export const CLOSE = {
  left: 4000,
  refused: 4001,
  /** Too many messages. */
  flooded: 4002,
  /** Not heard from for a while. */
  silent: 4003,
  /** The same player connected again. */
  replaced: 4004,
} as const;

export function makeCode(random: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++)
    code += CODE_LETTERS[Math.floor(random() * CODE_LETTERS.length)];
  return code;
}

/** A code as typed, without its spaces, dashes, or small letters; empty when it can't be one. */
export function cleanCode(typed: string): string {
  const code = typed.toUpperCase().replace(/[\s-]/g, "");
  return code.length === CODE_LENGTH && Array.from(code).every((c) => CODE_LETTERS.includes(c))
    ? code
    : "";
}

/** A room's code on someone's own server, where it can be any short name, like `CLASS-4B`. */
export function cleanOwnCode(typed: string): string {
  const code = typed.trim().toUpperCase().replace(/\s+/g, "-");
  return cleanCode(typed) || (/^[A-Z0-9_-]{1,64}$/.test(code) ? code : "");
}

export const cleanId = (typed: string) =>
  Array.from(typed.replace(/\p{C}/gu, "").trim()).slice(0, MAX_ID).join("");

export function cleanName(typed: string): string {
  const plain = typed
    .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(plain).slice(0, MAX_NAME).join("").trim();
}

export const isShared = (value: unknown): value is Shared =>
  typeof value === "boolean" ||
  (typeof value === "number" && Number.isFinite(value)) ||
  (typeof value === "string" && value.length <= MAX_TEXT);

// `__proto__` as a key would change the object instead of adding to it.
export const isKey = (key: string) =>
  key.length > 0 && key.length <= MAX_KEY && key !== "__proto__";
