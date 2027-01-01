import { parseArgs } from "node:util";
import { MOST_PLAYERS } from "./protocol.ts";
import { DEFAULTS, serve } from "./serve.ts";

const HELP = `A rooms server for Sprocket games.

  node rooms-server.mjs [options]

  --port <number>         The port to listen on (${DEFAULTS.port}, or PORT)
  --players <number>      The most players in a room (${DEFAULTS.players})
  --keep-place <seconds>  The longest a game can keep a dropped player's place (${DEFAULTS.keepPlace})
  --keep-room <seconds>   The longest a game can keep an empty room (${DEFAULTS.keepRoom})
  --origin <address>      Only let games on this site connect. Can be given more than once.
  --help                  Show this`;

function numberFrom(name: string, typed: string | undefined, otherwise: number, most: number) {
  if (typed === undefined) return otherwise;
  const value = Number(typed);
  if (!Number.isInteger(value) || value < 0 || value > most)
    throw new Error(`--${name} is a whole number from 0 to ${most}.`);
  return value;
}

const FOREVER = 365 * 24 * 60 * 60;

try {
  const { values } = parseArgs({
    options: {
      port: { type: "string" },
      players: { type: "string" },
      "keep-place": { type: "string" },
      "keep-room": { type: "string" },
      origin: { type: "string", multiple: true },
      help: { type: "boolean" },
    },
  });
  if (values.help) console.log(HELP);
  else {
    const players = numberFrom("players", values.players, DEFAULTS.players, MOST_PLAYERS);
    const { port } = await serve({
      port: numberFrom("port", values.port ?? process.env.PORT, DEFAULTS.port, 65_535),
      players: Math.max(1, players),
      keepPlace: numberFrom("keep-place", values["keep-place"], DEFAULTS.keepPlace, FOREVER),
      keepRoom: numberFrom("keep-room", values["keep-room"], DEFAULTS.keepRoom, FOREVER),
      origins: (values.origin ?? []).map((site) => new URL(site).origin),
    });
    console.log(`Rooms are open at ws://localhost:${port}, with up to ${players} players in each.`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
