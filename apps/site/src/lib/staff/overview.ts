import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { staffOverview } from "#lib/server/staffOverview.ts";
import { anyStaff } from "#lib/server/staffOnly.ts";

export const loadOverview = createServerFn().handler(async () =>
  staffOverview(db, await anyStaff()),
);
