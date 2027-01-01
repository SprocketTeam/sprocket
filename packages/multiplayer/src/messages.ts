import {
  isKey,
  isShared,
  MAX_PLAYER_KEYS,
  MAX_ROOM_KEYS,
  MAX_SAYS,
  MOST_PLAYERS,
  type ClientMessage,
  type ServerMessage,
  type Shared,
} from "./protocol.ts";
import { z } from "zod";

// A server closes a connection whose message doesn't fit, so the room's rules only see good ones.

const values = (most: number) =>
  z
    .record(z.string().refine(isKey), z.custom<Shared>(isShared))
    .refine((set) => Object.keys(set).length <= most);

const player = z.number().int().min(1).max(MOST_PLAYERS);

export const clientMessage: z.ZodType<ClientMessage> = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("join"),
    protocol: z.number(),
    name: z.string().max(100),
    session: z.uuid(),
    id: z.string().max(200).optional(),
    how: z.enum(["create", "join", "resume"]),
    share: z
      .string()
      .regex(/^[2-9a-z]{20}$/)
      .optional(),
    version: z.number().optional(),
    own: values(MAX_PLAYER_KEYS),
    away: z.boolean(),
  }),
  z.object({ type: z.literal("share"), set: values(MAX_PLAYER_KEYS) }),
  z.object({ type: z.literal("give"), player, set: values(MAX_PLAYER_KEYS) }),
  z.object({ type: z.literal("room"), set: values(MAX_ROOM_KEYS) }),
  z.object({
    type: z.literal("say"),
    messages: z
      .array(
        z.object({
          name: z.string().refine(isKey),
          value: z.custom<Shared>(isShared),
          to: player.optional(),
        }),
      )
      .max(MAX_SAYS),
  }),
  z.object({
    type: z.literal("manage"),
    locked: z.boolean().optional(),
    size: player.optional(),
    keepDropped: z.boolean().optional(),
    keepPlace: z.number().optional(),
    keepRoom: z.number().optional(),
    remove: player.optional(),
    host: player.optional(),
  }),
  z.object({ type: z.literal("away"), away: z.boolean() }),
  z.object({ type: z.literal("ping"), at: z.number() }),
  z.object({ type: z.literal("leave") }),
]);

// Ours, so already the right shape; checking each one for each player would only cost time.
export const serverMessage = z.custom<ServerMessage>();
