import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { readPicks, removePick, savePick } from "#lib/server/picks.ts";
import { staffOnly } from "#lib/server/staffOnly.ts";
import { askShared } from "#lib/server/sharedProjects.ts";
import { askStudio } from "#lib/server/studio.ts";
import type { PickForm } from "./picks.ts";

/** A public project's address has its number, and a pick keeps its id. */
async function withId(form: object): Promise<object> {
  const link = "link" in form && typeof form.link === "string" ? form.link : "";
  const number = /\/projects\/([1-9]\d{0,8})(?:[/?#]|$)/.exec(link.trim())?.[1];
  const response = number ? await askStudio(number) : null;
  const found = response?.ok ? ((await response.json()) as { id: string }) : null;
  return found ? { ...form, link: found.id } : form;
}

const fields = (data: unknown) => (data && typeof data === "object" ? data : {});

export const loadPicks = createServerFn().handler(async () => {
  await staffOnly("elevated");
  return (await readPicks(db, askShared)).managed;
});

export const savePickedProject = createServerFn({ method: "POST" })
  // The handler reads it, because a validator that refuses it would answer before the staff check.
  .validator((data: { form: PickForm; editing?: string }): unknown => data)
  .handler(async ({ data }): Promise<{ problem?: string }> => {
    await staffOnly("elevated");
    const { form, editing } = fields(data) as { form?: unknown; editing?: unknown };
    const id = typeof editing === "string" ? editing : undefined;
    return { problem: await savePick(db, askShared, await withId(fields(form)), id) };
  });

export const removePickedProject = createServerFn({ method: "POST" })
  .validator((data: { id: string }): unknown => data)
  .handler(async ({ data }): Promise<{ problem?: string }> => {
    await staffOnly("elevated");
    const { id } = fields(data) as { id?: unknown };
    if (typeof id !== "string") return { problem: "Pick what to remove." };
    await removePick(db, id);
    return {};
  });
