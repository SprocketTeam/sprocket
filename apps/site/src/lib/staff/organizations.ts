import { createServerFn } from "@tanstack/react-start";
import { db, eq } from "void/db";
import { organization } from "../../../db/schema.ts";
import { readDecision } from "#lib/server/orgReview.ts";
import { organizationsPage } from "#lib/server/staffLists.ts";
import { staffOnly } from "#lib/server/staffOnly.ts";
import { ORG_VIEWS, readList } from "./views.ts";

export const loadOrganizations = createServerFn()
  .validator((asked: unknown) => readList(ORG_VIEWS, asked))
  .handler(async ({ data }) => {
    await staffOnly("elevated");
    return { asked: data, ...(await organizationsPage(db, data)) };
  });

/** Gives back what went wrong, if something did. */
export const decideOrganization = createServerFn({ method: "POST" })
  // The handler reads it, because a validator that refuses it would answer before the staff check.
  .validator((form: FormData): unknown => form)
  .handler(async ({ data: form }) => {
    await staffOnly("elevated");
    if (!(form instanceof FormData)) return "Missing organization.";
    const decision = readDecision(form);
    if ("error" in decision) return decision.error;
    const changed = await db
      .update(organization)
      .set({ status: decision.status })
      .where(eq(organization.id, decision.id))
      .returning({ id: organization.id });
    return changed.length ? null : "That organization isn't there anymore.";
  });
