import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { PageError } from "#lib/pageError.ts";
import { getRequest } from "#lib/server/page.ts";
import { forgetView, forgetViews, recordView, setKeepsViews } from "#lib/server/projectViews.ts";
import { sessionOf } from "#lib/server/session.ts";
import { askShared } from "#lib/server/sharedProjects.ts";

const viewer = async () => (await sessionOf(getRequest()))?.user.id;

/** The page sends this itself, because its loader also runs when someone only points at a link. */
export const opened = createServerFn({ method: "POST" })
  .validator((id: string) => String(id))
  .handler(async ({ data: id }) => {
    const me = await viewer();
    if (me) await recordView(db, askShared, me, id);
  });

export type HistoryChange = { do: "remove"; id: string } | { do: "clear" | "keep" | "stop" };

export const changeHistory = createServerFn({ method: "POST" })
  .validator((data: HistoryChange): unknown => data)
  .handler(async ({ data }) => {
    const me = await viewer();
    if (!me) throw new PageError(401, "Sign in first.");
    const { do: what, id } = (data ?? {}) as Record<string, unknown>;
    if (what === "remove" && typeof id === "string") return forgetView(db, me, id);
    if (what === "clear") return forgetViews(db, me);
    if (what === "keep" || what === "stop") return setKeepsViews(db, me, what === "keep");
    throw new PageError(400, "Pick what to do.");
  });
