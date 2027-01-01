import { expect, test } from "vite-plus/test";
import { blockedBetween, notify } from "../src/lib/server/notify.ts";
import { addPerson, database } from "./database.ts";

test("someone hears about a thing once, and never from a person they blocked", async () => {
  const { db, sqlite } = await database();
  for (const id of ["ana", "ben", "cat"]) addPerson(sqlite, id);
  const like = { kind: "like", userId: "ana", actorId: "ben", shareId: "s1" } as const;
  await notify(db, like);
  await notify(db, like);
  await notify(db, { ...like, actorId: "ana" });
  sqlite.exec("insert into block values ('ana', 'cat', 1)");
  await notify(db, { ...like, actorId: "cat" });
  expect(await blockedBetween(db, "cat", "ana")).toBe(true);
  expect(sqlite.prepare("select kind, actor_id from notification").all()).toEqual([
    { kind: "like", actor_id: "ben" },
  ]);
});
