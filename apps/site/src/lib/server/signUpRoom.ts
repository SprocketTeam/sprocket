import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import * as z from "zod";
import type { AgeAnswer } from "./age.ts";

// Room for a set number of accounts, then a waitlist (ADR 0083).

const DAY = 24 * 60 * 60 * 1000;
export const INVITE_DAYS = 7;
export const FULL = "SIGN_UPS_FULL";
export const CLOSED = "SIGN_UPS_CLOSED";

export interface Waiting {
  id: string;
  email: string;
  createdAt: Date;
  invitedAt: Date | null;
}

type Where = { field: string; value: string | Date; operator?: "gt" };

interface Reads {
  count: (query: { model: string; where?: Where[] }) => Promise<number>;
  findOne: <T>(query: { model: string; where: Where[] }) => Promise<T | null>;
}

/** How many more accounts fit, after the places held for people who were invited. */
export async function roomLeft(adapter: Reads, limit: number): Promise<number> {
  const [users, held] = await Promise.all([
    adapter.count({ model: "user" }),
    adapter.count({
      model: "waitlist",
      where: [
        {
          field: "invitedAt",
          operator: "gt",
          value: new Date(Date.now() - INVITE_DAYS * DAY),
        },
      ],
    }),
  ]);
  return limit - users - held;
}

const invited = (waiting: Waiting | null) =>
  !!waiting?.invitedAt && new Date(waiting.invitedAt).getTime() > Date.now() - INVITE_DAYS * DAY;

export interface RoomOptions {
  limit: () => number;
  /** Staff closed sign-ups, also for people who were invited. */
  closed: () => Promise<boolean>;
  /** Sprocket's own accounts always fit. */
  skips: (email: string) => boolean;
  /** The age screen's answer, so nobody under 13 leaves an email. */
  age: (headers: Headers | undefined) => Promise<AgeAnswer | undefined>;
}

export function signUpRoom({ limit, closed, skips, age }: RoomOptions) {
  const byEmail = (email: string) => ({
    model: "waitlist",
    where: [{ field: "email", value: email.toLowerCase() }],
  });
  return {
    id: "sign-up-room",
    schema: {
      waitlist: {
        fields: {
          email: { type: "string", required: true, unique: true },
          createdAt: { type: "date", required: true },
          invitedAt: { type: "date", required: false },
        },
      },
    },
    init: ({ adapter }) => ({
      options: {
        databaseHooks: {
          user: {
            create: {
              before: async (user) => {
                if (skips(user.email)) return;
                if (await closed())
                  throw new APIError("FORBIDDEN", {
                    code: CLOSED,
                    message: "New accounts are paused right now. You can join the waitlist.",
                  });
                if ((await roomLeft(adapter, limit())) > 0) return;
                if (invited(await adapter.findOne<Waiting>(byEmail(user.email)))) return;
                throw new APIError("FORBIDDEN", {
                  code: FULL,
                  message: "Sprocket is full right now. You can join the waitlist.",
                });
              },
              after: async (user) => {
                await adapter.deleteMany(byEmail(user.email));
              },
            },
          },
        },
      },
    }),
    endpoints: {
      /** The same answer for an address that's on it already. */
      joinWaitlist: createAuthEndpoint(
        "/waitlist/join",
        {
          method: "POST",
          body: z.object({
            email: z
              .string()
              .trim()
              .toLowerCase()
              .max(320)
              .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter an email address."),
          }),
        },
        async (c) => {
          const { adapter } = c.context;
          const verdict = (await age(c.headers ?? c.request?.headers))?.verdict;
          if (verdict !== "adult" && verdict !== "teen")
            throw new APIError("FORBIDDEN", { message: "Enter when you were born first." });
          if (!(await closed()) && (await roomLeft(adapter, limit())) > 0)
            throw new APIError("BAD_REQUEST", {
              message: "There's room now. Refresh the page to create your account.",
            });
          const waiting = await adapter.findOne<Waiting>(byEmail(c.body.email));
          // Their invitation ran out, so they wait for another one.
          if (waiting?.invitedAt && !invited(waiting))
            await adapter.update({ ...byEmail(c.body.email), update: { invitedAt: null } });
          if (!waiting)
            await adapter
              .create({
                model: "waitlist",
                data: { email: c.body.email, createdAt: new Date(), invitedAt: null },
              })
              .catch(async (error: unknown) => {
                // Sent twice at once.
                if (!(await adapter.findOne(byEmail(c.body.email)))) throw error;
              });
          return c.json({ ok: true });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
