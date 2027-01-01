import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  sessionMiddleware,
} from "better-auth/api";
import * as z from "zod";
import { thisMonth, type AgeAnswer } from "./age.ts";
import { peopleIn } from "./bans.ts";
import { isChild } from "./childAccounts.ts";

// Accounts for people from 13 to 17 (ADR 0074): a username, never a name or a picture.

export type AgeGroup = "child" | "teen" | "adult";

/** Google and GitHub send a name and a picture, which a teen's account doesn't keep. */
export const withAgeGroup = <T extends object>(user: T, answer: AgeAnswer | undefined) =>
  answer?.verdict === "teen"
    ? {
        ...user,
        name: "",
        image: null,
        ageGroup: "teen" as const,
        adultFrom: answer.adultFrom ?? null,
      }
    : { ...user, ageGroup: answer?.verdict === "adult" ? ("adult" as const) : null };

interface Grouped {
  id: string;
  ageGroup?: string | null;
  adultFrom?: string | null;
}

/** Whether a teen's account can become a full one now. */
export const canSwitch = (from: string | null | undefined, today: Date) =>
  !!from && from <= thisMonth(today);

const isTeen = (user: object) => (user as Grouped).ageGroup === "teen";

export const teenAccounts = () =>
  ({
    id: "teen-accounts",
    schema: {
      user: {
        fields: {
          ageGroup: { type: "string", required: false, input: false },
          adultFrom: { type: "string", required: false, input: false, returned: false },
        },
      },
    },
    init: () => ({
      options: {
        databaseHooks: {
          // Google's has the person's name in it, and nothing reads it after they sign in.
          account: {
            create: { before: async (account) => ({ data: { ...account, idToken: null } }) },
            update: {
              before: async (account) =>
                "idToken" in account ? { data: { ...account, idToken: null } } : undefined,
            },
          },
        },
      },
    }),
    hooks: {
      before: [
        {
          matcher: (c) => c.path === "/update-user",
          handler: createAuthMiddleware(async (c) => {
            const body = c.body as { name?: unknown; image?: unknown } | undefined;
            if (body?.name === undefined && body?.image === undefined) return;
            if ((await peopleIn(c)).some((user) => isTeen(user) || isChild(user)))
              throw new APIError("FORBIDDEN", {
                message: "Your account has a username instead of a name.",
              });
          }),
        },
      ],
    },
    endpoints: {
      switchToFullAccount: createAuthEndpoint(
        "/full-account",
        {
          method: "POST",
          body: z.object({ name: z.string() }),
          use: [sessionMiddleware],
        },
        async (c) => {
          const { adapter, internalAdapter } = c.context;
          const { id } = c.context.session.user;
          const user = await adapter.findOne<Grouped>({
            model: "user",
            where: [{ field: "id", value: id }],
          });
          if (!user || !isTeen(user))
            throw new APIError("BAD_REQUEST", { message: "You have a full account already." });
          if (!canSwitch(user.adultFrom, new Date()))
            throw new APIError("FORBIDDEN", { message: "You can switch when you're 18." });
          const name = c.body.name.trim();
          if (!name || name.length > 80)
            throw new APIError("BAD_REQUEST", { message: "Enter a name." });
          await internalAdapter.updateUser(id, { ageGroup: "adult", adultFrom: null, name });
          return c.json({ ok: true });
        },
      ),
    },
  }) satisfies BetterAuthPlugin;
