import { defineExtension, type BlockBehavior, type Extension, type Value } from "@sprocket/lang";
import { roomsUrl } from "@sprocket/course";
import { roomsOff } from "./roomsOff.ts";
import {
  MAX_PLAYERS,
  PROBLEMS,
  RETRY_FOR,
  RoomClient,
  type OpenSocket,
  type RoomEvent,
  type Secrets,
  type Shared,
  type Socket,
} from "@sprocket/multiplayer";
import { NETWORKING_BLOCKS } from "@sprocket/multiplayer/blocks";
import { createNetworkingDevtools } from "./devtools.ts";
import { NETWORKING } from "./ids.ts";
import { matchPlace, sharedProject } from "./matchPlace.ts";
import { Monitor, THIS_PAGE } from "./monitor.ts";
import { PublicRooms } from "./publicRooms.ts";
import { addressOf, isSprocket, jsonValue, OFFLINE, WebClient } from "./web.ts";

// Networking (ADR 0061): web requests, a connection to any server, and rooms. In a room the host's copy
// of the game decides what happens; the rooms server (apps/rooms) keeps who's in it and what the host set.
// In a match (ADR 0067) the project's server scripts decide, and no player is the host.

const README = `# Networking

Blocks for getting things from the web, talking to a server, and playing together.

## Web requests

**text from (url)** downloads a page or file, and **send (text) to (url) and get response** posts to one. If it didn't work, the **request problem** says why. Use **(path) in JSON (text)** to read one value from an answer.

## Connections

**connect to (url)** opens a WebSocket to a server of yours. Send text over it, and use **when the connection gets a message** for what comes back.

## Rooms

Up to ${MAX_PLAYERS} players in a room. One player makes a room and gets a code. The others join with it.

- Everyone has a **player number**, counting from 1. It stays the same if their connection drops and comes back.
- Each player **shares** what only they decide, like where they are.
- One player is the **host**. Only the host sets the room's values and the players' values, like the round's timer and everyone's score. If the host leaves or hides the game's tab, another player becomes the host.
- **Messages** are for things that happen once, like a wave or a sound. They aren't kept for players who join later.

\`\`\`ts
await joinRoom(code, name);
share("x", this.position.x);
if (isHost()) setRoomValue("phase", "play");
\`\`\`

## Public rooms

**create public room as (name)** makes a room that anyone playing your game can join. **codes of public rooms** is a list of the ones with space.

\`\`\`ts
const codes = await publicRoomCodes();
if (codes.length > 0) await joinRoom(codes[0], name);
else await createPublicRoom(name);
\`\`\`

- This works when people play from your project's link. In the studio, in exports, and on your own server, the room is private and the list is empty.
- Other players see the code, the number of players, and the capacity. They see names only after they join.
- Text with rude words, links, or contact details isn't sent in a public room.

## Matches

In a match the server decides, so a player who changes their game can't change the score.

- Turn on **Run on Server** for a script file. It sets the room's values and the players' values, and hears what players share and send.
- **join a match as (name)** hops into a match with space, or starts one. There's no code and no host.
- Players **share** what they want to do, like which way to move, and draw what the server set. **smooth (x) of player (2)** glides between the values that arrive.
- **I am the host** is false for every player and true in a script on the server.

Run plays a match in this page, only for you. Others join when you share the project with a link.

## Your own server

Run the rooms server from Sprocket's docs on your computer or a host, and put **set room server to (url)** before you create or join a room. Then:

- A room can hold as many players as your server allows, 100 to start with.
- **create room with code (code) as (name)** lets you pick the code.
- Places and empty rooms can be kept for days instead of minutes.

## When someone drops

- **keep dropped players in the room** leaves them in the game until their place is given up. **player (1) is connected** tells who dropped.
- **keep a dropped player's place** and **keep the empty room** set for how long.
- **set my player ID** gives a player the same place when they open the game again on the same device.

## Good to know

- Many sites don't allow requests from other sites, so some addresses only work in a browser tab.
- Never put a password or a secret key in a project. Anyone who opens it can read them.
- Projects that you share with a link can't send text that players type to other players. Names are fine, and so are fixed phrases and emotes.
- Anyone with the code can join a room. Only public rooms check shared text and messages, so share a private room's code only with people you know.
- In a room the host's computer decides the score, so a host who changes the game can cheat. Use a match when that matters.
`;

/** Another player's game could send any type, so a value that doesn't match `otherwise` isn't used. */
const typed = (value: Shared | undefined, otherwise: Value): Value =>
  value !== undefined && typeof value === typeof otherwise ? value : otherwise;

type NetworkEvent =
  | "room"
  | "value"
  | "host"
  | "message"
  | "joined"
  | "left"
  | "dropped"
  | "connection"
  | "closed"
  | "online"
  | "offline";

/** The hats listening now. A game drawn in two places listens twice, so each hat counts once. */
function hats() {
  const listening = new Map<() => void, { event: NetworkEvent; name?: string; times: number }>();
  return {
    fire: (event: NetworkEvent, name?: string) => {
      // A copy: a script it starts can change what's listening.
      const now = [...listening];
      for (const [fire, hat] of now)
        if (hat.event === event && (hat.name === undefined || hat.name === name)) fire();
    },
    on: (event: NetworkEvent, fire: () => void, name?: string) => {
      const hat = listening.get(fire) ?? { event, name, times: 0 };
      hat.times++;
      listening.set(fire, hat);
      return () => {
        if (--hat.times === 0) listening.delete(fire);
      };
    },
  };
}

export interface Networking {
  extension: Extension;
  /** Networking (Studio Helper), which watches this copy. */
  devtools: Extension;
  room: RoomClient;
  goneOnline: (online: boolean) => void;
}

export function createNetworking(open: OpenSocket, secrets?: Secrets): Networking {
  const { fire, on } = hats();
  let got = { from: 0, value: "" as Shared };
  let changed = 0;
  const monitor = new Monitor();
  const watched = monitor.watch(open);
  const room = new RoomClient(
    watched,
    (event: RoomEvent) => {
      if (event.type === "message") {
        got = { from: event.from, value: event.value };
        fire("message", event.name);
      } else if (event.type === "room") fire("room", event.key);
      else {
        changed = event.player;
        fire(event.type, event.type === "value" ? event.key : undefined);
      }
    },
    secrets,
  );
  const web = new WebClient(
    (event) => fire(event === "message" ? "connection" : "closed"),
    monitor,
  );
  const publicRooms = new PublicRooms();
  const createPublicRoom = async (name: string) => {
    const share = room.server ? undefined : sharedProject();
    await room.create(name, share);
    if (room.inRoom && !room.isPublic)
      monitor.note("room", {
        text: "This room is private",
        detail: share
          ? "The list of public rooms didn't take it."
          : "Public rooms need a project played from its link, on Sprocket's server.",
      });
    return undefined as never;
  };
  const publicRoomCodes = async () => {
    const share = sharedProject();
    if (!share) {
      monitor.note("room", {
        text: "No list of public rooms",
        detail: "A project has one when it's played from its link.",
      });
      return [];
    }
    if (roomsOff()) {
      if (!room.inRoom) room.problem = PROBLEMS.notAllowed;
      return [];
    }
    const problem = monitor.offline ? OFFLINE : await publicRooms.find(share);
    if (problem && !room.inRoom) room.problem = problem;
    return problem ? [] : publicRooms.rooms.map(({ code }) => code);
  };
  // The checker makes sure of these types before a project runs.
  const run = (action: (...args: never[]) => Value | Promise<Value> | void): BlockBehavior => ({
    run: ({ args }) => action(...(args as never[])),
  });
  const when = (event: NetworkEvent): BlockBehavior => ({
    listen: (_fields, start) => on(event, start),
  });
  const seconds = (typed: number) => Math.max(0, typed || 0);
  const setServer = (typed: string) => {
    const url = addressOf(typed, ["wss:", "ws:"]);
    if (!typed.trim()) room.server = "";
    // Not an address, so joining says so instead of quietly going to Sprocket's server.
    else if (!url || isSprocket(url)) room.server = "none";
    else room.server = url.origin + url.pathname.replace(/\/$/, "");
  };
  const joinMatch = async (name: string) => {
    const place = await matchPlace();
    await room.joinMatch(
      name,
      place && "open" in place
        ? { open: () => monitor.watch(place.open)("1", "", THIS_PAGE) }
        : place,
    );
    return undefined as never;
  };
  const extension = defineExtension({
    id: NETWORKING,
    name: "Networking",
    version: "1.0.0",
    publisher: "Sprocket Team",
    description: `Web requests, connections to a server, rooms for up to ${MAX_PLAYERS} players, and matches run by the server.`,
    readme: README,
    color: "#0CA678",
    module: "@sprocket/networking",
    permissions: ["blocks", "network"],
    // Its code comes with the studio, because a sandbox has no sockets. People see it as approved.
    builtIn: true,
    trusted: true,
    contributes: {
      blocks: NETWORKING_BLOCKS,
    },
    stopped: () => {
      room.leave();
      room.server = "";
      room.id = "";
      room.retryFor = RETRY_FOR;
      publicRooms.forget();
      web.stop();
      got = { from: 0, value: "" };
      changed = 0;
    },
    behaviors: {
      createRoom: run((name: string) => room.create(name) as Promise<undefined>),
      joinRoom: run((code: string, name: string) => room.join(code, name) as Promise<undefined>),
      createPublicRoom: run(createPublicRoom),
      isRoomPublic: run(() => room.isPublic),
      publicRoomCodes: run(publicRoomCodes),
      publicRoomPlayers: run((code: string) => publicRooms.seats(code).players),
      publicRoomCapacity: run((code: string) => publicRooms.seats(code).capacity),
      joinMatch: run(joinMatch),
      inMatch: run(() => room.inMatch),
      leaveRoom: run(() => room.leave()),
      inRoom: run(() => room.inRoom),
      reconnecting: run(() => room.status === "reconnecting"),
      roomProblem: run(() => room.problem),
      roomCode: run(() => room.code),
      myNumber: run(() => room.me),
      isHost: run(() => room.isHost),
      hostNumber: run(() => room.host),
      playerCount: run(() => room.count),
      playerHere: run((player: number) => room.has(player)),
      playerName: run((player: number) => room.nameOf(player)),
      share: run((value: Shared, key: string) => room.share(key, value)),
      playerValue: run((key: string, player: number, otherwise: Shared) =>
        typed(room.valueOf(player, key), otherwise),
      ),
      smoothValue: run((key: string, player: number, otherwise: Shared) =>
        typed(room.smooth(player, key), otherwise),
      ),
      setPlayerValue: run((key: string, player: number, value: Shared) =>
        room.give(player, key, value),
      ),
      setRoomValue: run((key: string, value: Shared) => room.setRoom(key, value)),
      roomValue: run((key: string, otherwise: Shared) => typed(room.roomValue(key), otherwise)),
      roomValueAlone: run((key: string) => room.roomValue(key) ?? ""),
      roomTimer: run(() => room.clock()),
      sendMessage: run((name: string, value: Shared) => room.say(name, value)),
      sendMessageTo: run((name: string, value: Shared, player: number) =>
        room.say(name, value, player),
      ),
      onMessage: { listen: ({ NAME }, start) => on("message", start, String(NAME)) },
      messageValue: run((otherwise: Shared) => typed(got.value, otherwise)),
      messageFrom: run(() => got.from),
      onPlayerJoin: when("joined"),
      onPlayerLeave: when("left"),
      changedPlayer: run(() => changed),
      onRoomValue: { listen: ({ KEY }, start) => on("room", start, String(KEY)) },
      onPlayerValue: { listen: ({ KEY }, start) => on("value", start, String(KEY)) },
      onHostChange: when("host"),
      playerNumbers: run(() => room.numbers),
      lockRoom: run(() => room.manage({ locked: true })),
      unlockRoom: run(() => room.manage({ locked: false })),
      setRoomSize: run((size: number) =>
        room.manage({ size: Math.min(room.most, Math.max(1, Math.round(size) || 1)) }),
      ),
      removePlayer: run((player: number) => {
        if (room.has(player)) room.manage({ remove: player });
      }),
      makeHost: run((player: number) => {
        if (room.has(player)) room.manage({ host: player });
      }),
      setRoomServer: run(setServer),
      createRoomWithCode: run(
        (code: string, name: string) => room.createWith(code, name) as Promise<undefined>,
      ),
      setPlayerId: run((id: string) => void (room.id = id)),
      playerId: run((player: number) => room.idOf(player)),
      playerConnected: run((player: number) => room.isConnected(player)),
      onPlayerDrop: when("dropped"),
      keepDropped: run((keep: boolean) => room.manage({ keepDropped: keep })),
      keepPlaces: run((time: number) => room.manage({ keepPlace: seconds(time) })),
      keepRoom: run((time: number) => room.manage({ keepRoom: seconds(time) })),
      reconnectFor: run((time: number) => void (room.retryFor = seconds(time))),
      fetchText: {
        run: ({ args: [url], signal }) => web.request(url as string, undefined, signal),
      },
      sendText: {
        run: ({ args: [body, url], signal }) => web.request(url as string, body as string, signal),
      },
      requestProblem: run(() => web.problem),
      requestStatus: run(() => web.status),
      jsonValue: run((path: string, json: string, otherwise: Shared) =>
        jsonValue(json, path, otherwise),
      ),
      isOnline: run(() => navigator.onLine && !monitor.offline),
      onOnlineChange: {
        listen: ({ STATE }, start) => on(STATE === "online" ? "online" : "offline", start),
      },
      connectTo: run((url: string) => web.connect(url) as Promise<undefined>),
      sendOver: run((message: string) => web.send(message)),
      disconnect: run(() => web.disconnect()),
      connected: run(() => web.connected),
      connectionProblem: run(() => web.connectionProblem),
      onConnectionMessage: when("connection"),
      connectionMessage: run(() => web.message),
      onConnectionClose: when("closed"),
    },
  });
  const goneOnline = (online: boolean) => fire(online ? "online" : "offline");
  const devtools = createNetworkingDevtools({ room, web, monitor }, goneOnline);
  return { extension, devtools, room, goneOnline };
}

function openSocket(code: string, server: string, match?: string): Socket {
  if (roomsOff()) throw new DOMException("Rooms are off.", "NotAllowedError");
  const path = match ? `matches/${match}/${code}` : `rooms/${code}`;
  // A WebSocket's handlers take events the client doesn't need, so its type is wider.
  return new WebSocket(`${server || roomsUrl()}/${path}`) as unknown as Socket;
}

const SECRET = "sprocket:player:";
const secrets: Secrets = {
  get: (key) => localStorage.getItem(SECRET + key),
  set: (key, secret) => {
    try {
      localStorage.setItem(SECRET + key, secret);
    } catch {
      // Storage is full: the ID still works until the page closes.
    }
  },
};

const { extension, devtools, room, goneOnline } = createNetworking(openSocket, secrets);

if (typeof document !== "undefined") {
  // Browsers pause games in hidden tabs, so a hidden player shouldn't be the host.
  const hidden = () => room.setAway(document.hidden);
  const gone = () => room.close();
  const online = () => goneOnline(true);
  const offline = () => {
    room.networkLost();
    goneOnline(false);
  };
  hidden();
  document.addEventListener("visibilitychange", hidden);
  addEventListener("pagehide", gone);
  addEventListener("online", online);
  addEventListener("offline", offline);
  import.meta.hot?.dispose(() => {
    extension.stopped?.();
    devtools.deactivate?.();
    document.removeEventListener("visibilitychange", hidden);
    removeEventListener("pagehide", gone);
    removeEventListener("online", online);
    removeEventListener("offline", offline);
  });
}

export const networking = extension;
export const networkingDevtools = devtools;
