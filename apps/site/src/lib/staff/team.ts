import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { PageError } from "#lib/pageError.ts";
import { staffEmails } from "#lib/server/gate.ts";
import { addStaff, removeStaff, setStaff, staffList } from "#lib/server/staffAccess.ts";
import { staffOnly } from "#lib/server/staffOnly.ts";
import { readRole, type StaffRole } from "./permissions.ts";

export const loadStaff = createServerFn().handler(async () => {
  const { user } = await staffOnly("elevated");
  return { me: user.id, staff: await staffList(db, staffEmails()) };
});

export type StaffChange =
  | { do: "add"; username: string; role: StaffRole }
  | { do: "set"; userId: string; role: StaffRole }
  | { do: "remove"; userId: string };

export const changeStaff = createServerFn({ method: "POST" })
  // The handler reads it, because a validator that refuses it would answer before the staff check.
  .validator((data: StaffChange): unknown => data)
  .handler(async ({ data }) => {
    const { user } = await staffOnly("elevated");
    const asked = (data ?? {}) as Record<string, unknown>;
    const text = (value: unknown) => (typeof value === "string" ? value : "");
    const pickedRole = () => {
      const role = readRole(asked.role);
      if (!role) throw new PageError(400, "Pick a role.");
      return role;
    };
    if (asked.do === "add")
      await addStaff(db, user, staffEmails(), text(asked.username), pickedRole());
    else if (asked.do === "remove") await removeStaff(db, user, staffEmails(), text(asked.userId));
    else if (asked.do === "set")
      await setStaff(db, user, staffEmails(), {
        userId: text(asked.userId),
        role: pickedRole(),
      });
    else throw new PageError(400, "Pick what to do.");
  });
