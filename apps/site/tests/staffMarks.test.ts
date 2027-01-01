import { expect, test } from "vite-plus/test";
import { BADGES, readBadge } from "@sprocket/ui/lib/badges";
import { profilesShown } from "../src/lib/server/owners.ts";
import { organizationsPage, staffUser } from "../src/lib/server/staffLists.ts";
import { letOrganizationSwitch, markUser } from "../src/lib/server/staffMarks.ts";
import { NOW, world } from "./people.ts";

test("a badge is one of the list, and can go away again", async () => {
  const w = await world("ana");
  for (const { id } of BADGES) {
    await markUser(w.db, "ana", { badge: id });
    expect((await staffUser(w.db, "ana", NOW))?.badge).toBe(id);
    expect((await profilesShown(w.db, ["ana"], NOW)).get("ana")).toBe(id);
  }
  for (const badge of ["admin", 1, {}])
    await expect(markUser(w.db, "ana", { badge })).rejects.toThrow("Pick a badge.");
  await markUser(w.db, "ana", { badge: null });
  expect((await staffUser(w.db, "ana", NOW))?.badge).toBeNull();
  await expect(markUser(w.db, "ben", { badge: null })).rejects.toThrow("doesn't exist");
  expect(readBadge("toString")).toBeNull();
});

test("switching is for one account or a whole organization, and changes nothing else", async () => {
  const w = await world("ana");
  w.organization("school");
  await markUser(w.db, "ana", { badge: "verified" });
  await markUser(w.db, "ana", { switching: true, plan: "plus" });
  expect(await staffUser(w.db, "ana", NOW)).toMatchObject({ switching: true, badge: "verified" });
  expect(w.all("select plan from user")).toEqual([{ plan: "free" }]);
  await expect(markUser(w.db, "ana", { switching: "yes" })).rejects.toThrow();
  await expect(markUser(w.db, "ana", {})).rejects.toThrow();
  await letOrganizationSwitch(w.db, "school", true);
  const { organizations } = await organizationsPage(w.db, { view: "all", text: "", page: 1 });
  expect(organizations[0]?.switching).toBe(true);
  await expect(letOrganizationSwitch(w.db, "school", 1)).rejects.toThrow();
  await expect(letOrganizationSwitch(w.db, "other", true)).rejects.toThrow("isn't there");
});
