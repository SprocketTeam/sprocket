import {
  cleanName,
  CLOSE,
  isKey,
  MAX_PLAYER_KEYS,
  MAX_PLAYERS,
  MAX_ROOM_KEYS,
  PROTOCOL,
  cleanId,
  type ClientMessage,
  type Said,
  type Shared,
  type PlayerInfo,
  type Refusal,
  type RoomRules,
  type ServerMessage,
  type Values,
} from "./protocol.ts";

// The rules of a room, apart from Void so tests can run them. A room sleeps between messages, so
// nothing is kept in memory: who's in it and what the host set are stored, and what changes many
// times a second (where players are) rides on each connection.

/** How long a dropped player's number and score are kept for them. */
export const KEEP_PLACE = 30_000;
/** How long an empty room is kept, for when everyone drops at once. */
export const KEEP_ROOM = 60_000;

/** What a server allows. A host's own choices stay within these. */
export interface Limits {
  players: number;
  /** The longest a dropped player's place, and an empty room, can be kept, in seconds. */
  keepPlace: number;
  keepRoom: number;
}

export const LIMITS: Limits = { players: MAX_PLAYERS, keepPlace: 300, keepRoom: 600 };

/** Heard nothing for this long: the connection is dead, even if it never closed. */
export const SILENT = 12_000;
/** Browsers slow a hidden tab's timers to once a minute. */
export const SILENT_AWAY = 150_000;

/** How often a public room says it's still there when nothing changes. The list drops one after 25 minutes. */
export const LIST_AGAIN = 10 * 60_000;
/** Changes to a public room's numbers go to the list together. */
export const LIST_GAP = 15_000;
// The studio's database has a daily limit on writes: a few go out at once, and then one every 5 minutes.
export const LIST_BURST = 8;
export const LIST_REFILL = 5 * 60_000;

// A game sends about 12 messages a second.
const BURST = 60;
const PER_SECOND = 30;

interface Member {
  number: number;
  id?: string;
  name: string;
  session: string;
  /** The connection they're on; none while they're gone. */
  connection?: string;
  leftAt?: number;
  /** Dropped, and still shown to the others. */
  shown?: boolean;
  /** What they shared, kept from when they dropped. */
  own?: Values;
  away: boolean;
  given: Values;
}

/** A public room's part of the record (ADR 0091). It stays when the list says no, and so do its rules about text. */
export interface PublicListing {
  /** The shared project that its creator's game says it is. */
  share: string;
  /** Not asked yet. Only the join that made the room asks first, because it has the address. */
  opening?: boolean;
  /** The list took it at least once. */
  accepted?: boolean;
  /** The project has no list for it, so it's never asked again. */
  over?: boolean;
  /** What the list says now; nothing while the room isn't on it. */
  told?: Seats;
  at: number;
  allowance: number;
}

/** All that anyone outside the room can see of it. */
export interface Seats {
  players: number;
  capacity: number;
}

export interface PublicList {
  /** `later`: not now, so ask again. `no`: never. `from` is the creator's network address, given once. */
  tell(share: string, seats: Seats, from?: string): Promise<"listed" | "later" | "no">;
  remove(share: string): Promise<void>;
}

export interface RoomRecord {
  openedAt: number;
  host: number;
  members: Member[];
  values: Values;
  /** Nobody new gets in; dropped players still come back. */
  locked?: boolean;
  size?: number;
  keepDropped?: boolean;
  /** Seconds. */
  keepPlace?: number;
  keepRoom?: number;
  emptyAt?: number;
  listing?: PublicListing;
}

/** What rides on each connection. */
export interface ConnectionState {
  number?: number;
  own: Values;
  away: boolean;
  heardAt: number;
  allowance: number;
  /** In a public room, where text is checked. */
  strangers?: boolean;
  /** The network address, only until they join. */
  from?: string;
}

export interface Connection {
  readonly id: string;
  readonly state: ConnectionState | undefined;
  setState(state: ConnectionState): void;
  send(message: ServerMessage): Promise<void>;
  close(code: number, reason: string): void;
}

export interface RoomHost {
  connections(): Connection[];
  /** Not async: a wait between loading and saving would let two events overwrite each other. */
  load(): RoomRecord | undefined;
  save(record: RoomRecord): void;
  now(): number;
  /** Whether others may see this name; one they may not becomes "Player 2". */
  allowsName?(name: string): boolean;
  /** Whether strangers may see this text, in a public room. */
  allowsText?(text: string): boolean;
  /** Without it, every room is private. */
  publicList?: PublicList;
  /** Without them, the limits of Sprocket's own server. */
  limits?: Limits;
  /** A match (ADR 0067): scripts on the server decide, so no player is the host. */
  server?: ServerSide;
}

/** What a match's scripts hear about the players. */
export interface ServerSide {
  joined(player: number): void;
  left(player: number): void;
  dropped(player: number): void;
  shared(player: number, key: string, value: Shared): void;
  message(from: number, said: Said): void;
}

const clockOf = (record: RoomRecord, now: number) => (now - record.openedAt) / 1000;

const here = (record: RoomRecord) => record.members.filter((m) => m.connection);

const placeKept = (record: RoomRecord) =>
  record.keepPlace === undefined ? KEEP_PLACE : record.keepPlace * 1000;

const isKept = (record: RoomRecord, member: Member, now: number) =>
  !!member.connection || now - (member.leftAt ?? 0) < placeKept(record);

/** When an empty room ends, which is no sooner than the places in it. Nothing while someone is there. */
export function overAt(record: RoomRecord): number | undefined {
  if (record.emptyAt === undefined) return undefined;
  const kept = record.keepRoom === undefined ? KEEP_ROOM : record.keepRoom * 1000;
  return Math.max(
    record.emptyAt + kept,
    ...record.members.map((m) => (m.leftAt ?? 0) + placeKept(record)),
  );
}

/** Nobody can come back to it, so its code is free. */
export function isOver(record: RoomRecord, now: number) {
  const at = overAt(record);
  return at !== undefined && now > at;
}

const within = (seconds: number, most: number) => Math.min(most, Math.max(0, seconds));

const limitsOf = (host: RoomHost) => host.limits ?? LIMITS;

function newState(now: number): ConnectionState {
  return { own: {}, away: false, heardAt: now, allowance: BURST };
}

/** `into` with `set` added, leaving out bad keys and what's past the limit. */
export function merged(into: Values, set: Values, most: number): Values {
  const next = { ...into };
  let count = Object.keys(next).length;
  for (const [key, value] of Object.entries(set)) {
    if (!isKey(key)) continue;
    if (!Object.hasOwn(next, key) && ++count > most) break;
    next[key] = value;
  }
  return next;
}

/** Without the text that strangers may not see. */
function shown(host: RoomHost, set: Values): Values {
  return Object.fromEntries(Object.entries(set).filter(([, value]) => allowed(host, value)));
}

const allowed = (host: RoomHost, value: Shared) =>
  typeof value !== "string" || host.allowsText?.(value) !== false;

/** One closed socket must not keep the others from hearing. */
async function tell(connection: Connection, message: ServerMessage) {
  try {
    await connection.send(message);
  } catch {
    // It closed; its own close event tidies up.
  }
}

function shut(connection: Connection, code: number, reason: string) {
  try {
    connection.close(code, reason);
  } catch {
    // Already closed.
  }
}

async function tellOthers(host: RoomHost, but: string, message: ServerMessage) {
  await Promise.all(
    host
      .connections()
      .filter((c) => c.id !== but && c.state?.number)
      .map((c) => tell(c, message)),
  );
}

/** The host stays while they're looking at the game; otherwise it's the lowest number who is. */
function pickHost(host: RoomHost, record: RoomRecord): number {
  if (host.server) return 0;
  const present = here(record);
  const current = present.find((m) => m.number === record.host);
  if (current && !current.away) return current.number;
  const ordered = present.toSorted((a, b) => a.number - b.number);
  return (ordered.find((m) => !m.away) ?? current ?? ordered[0])?.number ?? 0;
}

/** In a match, what a player shares goes only to the server, so the others never see it. */
const infoOf = (member: Member, connections: Connection[], match = false): PlayerInfo => ({
  number: member.number,
  ...(member.id && { id: member.id }),
  name: member.name,
  own: match ? {} : sharedBy(member, connections),
  given: member.given,
  ...(!member.connection && { dropped: true }),
});

export const sharedBy = (member: Member, connections: Connection[]): Values =>
  connections.find((c) => c.id === member.connection)?.state?.own ?? member.own ?? {};

export async function refuse(connection: Connection, reason: Refusal) {
  await tell(connection, { type: "refused", reason });
  shut(connection, CLOSE.refused, reason);
}

async function join(
  host: RoomHost,
  connection: Connection,
  state: ConnectionState,
  message: Extract<ClientMessage, { type: "join" }>,
) {
  if (state.number) return;
  if (message.protocol !== PROTOCOL) return refuse(connection, "version");
  const now = host.now();
  let record = host.load();
  if (record && isOver(record, now)) record = undefined;
  const before = record?.members.find((m) => m.session === message.session);
  // An empty room can be joined only when its host asked to keep it.
  const open = !!record && (here(record).length > 0 || record.keepRoom !== undefined || !!before);
  if (message.how === "create" && record && !before) return refuse(connection, "taken");
  if (message.how === "join" && !open && !host.server) return refuse(connection, "missing");

  const isNew = !record;
  record ??= { openedAt: now, host: 0, members: [], values: {} };
  const share = isNew && message.how === "create" && !host.server ? message.share : undefined;
  if (share && host.publicList)
    record.listing = { share, opening: true, at: now, allowance: LIST_BURST };
  const strangers = !!record.listing;
  const asked = cleanId(message.id ?? "");
  const id = strangers && !allowed(host, asked) ? "" : asked;
  if (id && record.members.some((m) => m !== before && m.id === id && isKept(record, m, now)))
    return refuse(connection, "id");
  delete record.emptyAt;
  const gone = record.members.filter((m) => m !== before && !isKept(record, m, now));
  record.members = record.members.filter((m) => !gone.includes(m));
  let member = before;
  const replaced = before?.connection;
  if (!member) {
    if (record.locked) return refuse(connection, "locked");
    const { players } = limitsOf(host);
    if (record.members.length >= Math.min(record.size ?? players, players))
      return refuse(connection, "full");
    const numbers = new Set(record.members.map((m) => m.number));
    let free = 1;
    while (numbers.has(free)) free++;
    member = { number: free, name: "", session: message.session, away: false, given: {} };
    record.members.push(member);
  }
  const name = cleanName(message.name);
  const fine = host.allowsName?.(name) !== false && (!strangers || allowed(host, name));
  member.name = name && fine ? name : `Player ${member.number}`;
  member.connection = connection.id;
  member.id = id || member.id || crypto.randomUUID();
  member.away = message.away;
  const own = merged(
    member.own ?? {},
    strangers ? shown(host, message.own) : message.own,
    MAX_PLAYER_KEYS,
  );
  delete member.own;
  delete member.leftAt;
  delete member.shown;
  const hostBefore = record.host;
  record.host = pickHost(host, record);
  host.save(record);
  const { from, ...known } = state;
  connection.setState({
    ...known,
    number: member.number,
    own,
    away: message.away,
    ...(strangers && { strangers }),
  });

  const connections = host.connections();
  if (replaced && replaced !== connection.id) {
    const old = connections.find((c) => c.id === replaced);
    if (old) shut(old, CLOSE.replaced, "Connected again");
  }
  await tell(connection, {
    type: "welcome",
    you: member.number,
    host: record.host,
    clock: clockOf(record, now),
    players: record.members
      .filter((m) => m.connection || m.shown)
      .map((m) => infoOf(m, connections, !!host.server && m !== member)),
    room: record.values,
    most: limitsOf(host).players,
    ...(host.server && { server: true }),
    ...(isPublic(record) && { public: true }),
  });
  await tellGone(host, gone);
  await tellOthers(host, connection.id, {
    type: "joined",
    player: infoOf(member, connections, !!host.server),
  });
  host.server?.joined(member.number);
  if (record.host !== hostBefore)
    await tellOthers(host, connection.id, { type: "host", host: record.host });
  if (share) {
    await updateList(host, { from });
    const open = isPublic(host.load());
    if (!open) await tell(connection, { type: "public", public: false });
  }
}

const isPublic = (record: RoomRecord | undefined) =>
  !!record?.listing?.accepted && !record.listing.over;

/** What the list should say, or nothing for a room that nobody new can join. A full one stays, and isn't shown. */
function seatsOf(host: RoomHost, record: RoomRecord): Seats | undefined {
  if (record.locked || !here(record).length) return undefined;
  const { players } = limitsOf(host);
  const capacity = Math.min(record.size ?? players, players);
  const taken = record.members.filter((m) => isKept(record, m, host.now())).length;
  return { players: Math.min(taken, capacity), capacity };
}

/**
 * Tells the list what changed, if anything did. It runs after messages, and never on a timer, so a
 * public room sleeps as much as a private one.
 */
async function updateList(host: RoomHost, opening?: { from?: string }) {
  const { publicList } = host;
  const record = host.load();
  const listing = record?.listing;
  if (!publicList || !record || !listing || listing.over) return;
  if (listing.opening && !opening) return;
  const now = host.now();
  const { share, told } = listing;
  const seats = seatsOf(host, record);
  if (!seats) {
    if (!told) return;
    delete listing.told;
    host.save(record);
    return publicList.remove(share).catch(() => {});
  }
  const since = now - listing.at;
  const same = told?.players === seats.players && told.capacity === seats.capacity;
  if (told && since < (same ? LIST_AGAIN : LIST_GAP)) return;
  const allowance = Math.min(LIST_BURST, listing.allowance + since / LIST_REFILL);
  if (allowance < 1) return;
  // Kept before asking, so what happens meanwhile doesn't ask again.
  delete listing.opening;
  Object.assign(listing, { told: seats, at: now, allowance: allowance - 1 });
  host.save(record);
  const answer = await publicList.tell(share, seats, opening?.from).catch(() => "later" as const);

  const after = host.load();
  if (!after?.listing || after.openedAt !== record.openedAt) return;
  const before = isPublic(after);
  if (answer === "listed") after.listing.accepted = true;
  // Matches no room, so it's told again soon, and still removed if the list has it after all.
  else after.listing.told = { players: 0, capacity: 0 };
  if (answer === "no") after.listing.over = true;
  host.save(after);
  if (isPublic(after) !== before)
    await tellOthers(host, "", { type: "public", public: isPublic(after) });
  // It closed while the list was adding it.
  if (answer === "listed" && !seatsOf(host, after)) await publicList.remove(share).catch(() => {});
}

/** Tells about dropped players who were still shown and whose places are now given up. */
async function tellGone(host: RoomHost, gone: Member[]) {
  for (const { shown, number } of gone)
    if (shown) {
      await tellOthers(host, "", { type: "left", player: number });
      host.server?.left(number);
    }
}

/** Someone's connection ended. `forGood` gives their number up at once. */
async function depart(host: RoomHost, connection: Connection, forGood: boolean) {
  const connectionId = connection.id;
  const record = host.load();
  const member = record?.members.find((m) => m.connection === connectionId);
  // Not found when they never joined, or connected again and this is the old socket.
  if (!record || !member) return;
  const now = host.now();
  delete member.connection;
  member.leftAt = now;
  const own = connection.state?.own;
  if (own) member.own = own;
  const stays = !forGood && !!record.keepDropped && placeKept(record) > 0;
  if (stays) member.shown = true;
  if (forGood) record.members = record.members.filter((m) => m !== member);
  const hostBefore = record.host;
  record.host = pickHost(host, record);
  if (!here(record).length) record.emptyAt = now;
  host.save(record);
  await tellOthers(host, connectionId, {
    type: stays ? "dropped" : "left",
    player: member.number,
  });
  if (stays) host.server?.dropped(member.number);
  else host.server?.left(member.number);
  if (record.host !== hostBefore)
    await tellOthers(host, connectionId, { type: "host", host: record.host });
}

/** Lets go of connections that went silent without closing, like a laptop that lost its Wi-Fi. */
export async function sweep(host: RoomHost) {
  const now = host.now();
  for (const connection of host.connections()) {
    const { state } = connection;
    if (!state || now - state.heardAt < (state.away ? SILENT_AWAY : SILENT)) continue;
    await depart(host, connection, false);
    shut(connection, CLOSE.silent, "Not heard from");
  }
  const record = host.load();
  const gone = record?.members.filter((m) => m.shown && !isKept(record, m, now)) ?? [];
  if (!record || !gone.length) return;
  record.members = record.members.filter((m) => !gone.includes(m));
  host.save(record);
  await tellGone(host, gone);
}

/** What the host changes about the room, or what a match's scripts do (`by` is 0). */
export async function manage(
  host: RoomHost,
  change: RoomRules & { remove?: number; host?: number },
  by: number,
) {
  const record = host.load();
  if (!record) return;
  const limits = limitsOf(host);
  if (change.locked !== undefined) record.locked = change.locked;
  if (change.size !== undefined) record.size = Math.min(limits.players, Math.max(1, change.size));
  if (change.keepPlace !== undefined) record.keepPlace = within(change.keepPlace, limits.keepPlace);
  if (change.keepRoom !== undefined) record.keepRoom = within(change.keepRoom, limits.keepRoom);
  if (change.keepDropped !== undefined) record.keepDropped = change.keepDropped;
  const hidden = record.keepDropped ? [] : record.members.filter((m) => m.shown);
  const next = here(record).find((m) => m.number === change.host);
  if (next && !next.away && !host.server) record.host = next.number;
  const unseen = hidden.map((m) => ({ ...m }));
  for (const m of hidden) delete m.shown;
  host.save(record);
  await tellGone(host, unseen);
  if (record.host !== by) await tellOthers(host, "", { type: "host", host: record.host });
  const gone = record.members.find((m) => m.number === change.remove);
  if (!gone || gone.number === by) return;
  const line = host.connections().find((c) => c.id === gone.connection);
  if (line) {
    await depart(host, line, true);
    return refuse(line, "removed");
  }
  // Dropped just now: their place isn't kept.
  record.members = record.members.filter((m) => m !== gone);
  host.save(record);
  return tellGone(host, [gone]);
}

/** `from` is their network address, for the list of public rooms to count. It's forgotten when they join. */
export function connected(host: RoomHost, connection: Connection, from?: string) {
  connection.setState({ ...newState(host.now()), ...(from && { from }) });
}

const MAY_CHANGE_LIST = new Set<ClientMessage["type"]>(["join", "manage", "ping", "leave"]);

export async function received(host: RoomHost, connection: Connection, message: ClientMessage) {
  await handle(host, connection, message);
  if (MAY_CHANGE_LIST.has(message.type)) await updateList(host);
}

async function handle(host: RoomHost, connection: Connection, message: ClientMessage) {
  const now = host.now();
  const last = connection.state ?? newState(now);
  const allowance =
    Math.min(BURST, last.allowance + ((now - last.heardAt) / 1000) * PER_SECOND) - 1;
  if (allowance < 0) return shut(connection, CLOSE.flooded, "Too many messages");
  const state = { ...last, heardAt: now, allowance };
  connection.setState(state);

  if (message.type === "join") {
    await sweep(host);
    return join(host, connection, state, message);
  }
  if (!state.number) return;
  switch (message.type) {
    case "share": {
      const set = state.strangers ? shown(host, message.set) : message.set;
      const own = merged(state.own, set, MAX_PLAYER_KEYS);
      connection.setState({ ...state, own });
      if (host.server) {
        for (const key of Object.keys(message.set))
          if (Object.hasOwn(own, key) && own[key] !== state.own[key])
            host.server.shared(state.number, key, own[key]!);
        return;
      }
      return tellOthers(host, connection.id, {
        type: "share",
        player: state.number,
        set,
      });
    }
    case "room":
    case "give": {
      const record = host.load();
      if (!record) return;
      const member =
        message.type === "give"
          ? record.members.find((m) => m.number === message.player)
          : undefined;
      if (message.type === "give" && !member) return;
      const current = member ? member.given : record.values;
      const say = (set: Values): ServerMessage =>
        member ? { type: "give", player: member.number, set } : { type: "room", set };
      if (record.host !== state.number) {
        // They were the host a moment ago and already changed their copy: put it back.
        const back = Object.fromEntries(
          Object.keys(message.set).flatMap((k) =>
            Object.hasOwn(current, k) ? [[k, current[k]!]] : [],
          ),
        );
        return tell(connection, say(back));
      }
      const set = record.listing ? shown(host, message.set) : message.set;
      const next = merged(current, set, member ? MAX_PLAYER_KEYS : MAX_ROOM_KEYS);
      if (member) member.given = next;
      else record.values = next;
      host.save(record);
      return tellOthers(host, connection.id, say(set));
    }
    case "say": {
      const from = state.number;
      if (host.server) {
        for (const { name, value } of message.messages) host.server.message(from, { name, value });
        return;
      }
      const said = state.strangers
        ? message.messages.filter((m) => allowed(host, m.value))
        : message.messages;
      await Promise.all(
        host.connections().map(async (c) => {
          const to = c.state?.number;
          if (!to || c.id === connection.id) return;
          const messages = said
            .filter((m) => m.to === undefined || m.to === to)
            .map(({ name, value }) => ({ name, value }));
          if (messages.length) await tell(c, { type: "said", from, messages });
        }),
      );
      return;
    }
    case "manage": {
      const record = host.load();
      if (!record || record.host !== state.number) return;
      return manage(host, message, state.number);
    }
    case "away": {
      connection.setState({ ...state, away: message.away });
      const record = host.load();
      const member = record?.members.find((m) => m.connection === connection.id);
      if (!record || !member) return;
      member.away = message.away;
      const hostBefore = record.host;
      record.host = pickHost(host, record);
      host.save(record);
      if (record.host !== hostBefore)
        await tellOthers(host, "", { type: "host", host: record.host });
      return;
    }
    case "ping": {
      const record = host.load();
      if (record)
        await tell(connection, { type: "pong", at: message.at, clock: clockOf(record, now) });
      return sweep(host);
    }
    case "leave":
      await depart(host, connection, true);
      return shut(connection, CLOSE.left, "Left");
  }
}

export async function disconnected(host: RoomHost, connection: Connection) {
  await depart(host, connection, false);
  await updateList(host);
}
