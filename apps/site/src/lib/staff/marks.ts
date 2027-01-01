import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import type { Badge } from "@sprocket/ui/lib/badges";
import { letOrganizationSwitch, markUser } from "#lib/server/staffMarks.ts";
import { staffOnly } from "#lib/server/staffOnly.ts";

const fields = (data: unknown) => (data ?? {}) as Record<string, unknown>;

export const changeUser = createServerFn({ method: "POST" })
  // The handler reads it, because a validator that refuses it would answer before the staff check.
  .validator((data: { id: string; badge?: Badge | null; switching?: boolean }): unknown => data)
  .handler(async ({ data }) => {
    await staffOnly("elevated");
    const { id, ...asked } = fields(data);
    await markUser(db, String(id), asked);
  });

export const changeOrganization = createServerFn({ method: "POST" })
  .validator((data: { id: string; switching: boolean }): unknown => data)
  .handler(async ({ data }) => {
    await staffOnly("elevated");
    const { id, switching } = fields(data);
    await letOrganizationSwitch(db, String(id), switching);
  });
