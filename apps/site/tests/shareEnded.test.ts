import type { DatabaseSync } from "node:sqlite";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import type { Database } from "../src/lib/server/notify.ts";
import {
  dropLeftovers,
  dropShares,
  MOST_SHARES,
  readShareIds,
} from "../src/lib/server/shareEnded.ts";
import { addPerson, database } from "./database.ts";

let sqlite: DatabaseSync;
let db: Database;
const TABLES = [
  "comment",
  "comment_report",
  "notification",
  "pick",
  "profile_pin",
  "project_like",
  "project_view",
  "text_review",
];
const shareId = (n: number) =>
  String(n)
    .replace(/\d/g, (digit) => "bcdefghijk"[Number(digit)]!)
    .padStart(20, "a");
const counts = () =>
  TABLES.map((table) => sqlite.prepare(`select count(*) as n from ${table}`).get()?.n);

function fill(id: string) {
  sqlite.exec(`
    insert into comment values ('c-${id}', '${id}', 'ana', 'Hi', 'waiting', 1);
    insert into comment_report values ('c-${id}', 'ben', 'adult', 1, null);
    insert into notification (id, user_id, kind, actor_id, share_id, created_at) values ('n-${id}', 'ana', 'like', 'ben', '${id}', 1);
    insert into pick values ('${id}', 'game', '', 0, 1);
    insert into profile_pin values ('ana', '${id}', 1);
    insert into project_like values ('${id}', 'ben', 1);
    insert into project_view values ('ben', '${id}', 1);
    insert into text_review values ('t-${id}', 'comment', 'ana', 'c-${id}', 'Hi', 'S1', 1);
    insert into text_review values ('l-${id}', 'tagline', 'ana', '${id}', 'Line', 'S1', 1);
    insert into text_review values ('p-${id}', 'project', 'ana', '${id}', 'Name', 'S1', 1);
  `);
}

beforeEach(async () => {
  ({ sqlite, db } = await database());
  addPerson(sqlite, "ana");
  addPerson(sqlite, "ben");
});

test("everything about an ended share goes, and nothing else", async () => {
  const [gone, stays] = [shareId(2), shareId(3)];
  fill(gone);
  fill(stays);
  sqlite.exec(
    `insert into notification (id, user_id, kind, actor_id, created_at) values ('f', 'ana', 'follow', 'ben', 1);
     insert into text_review values ('b', 'bio', 'ana', 'ana', 'Bio', 'S1', 1);`,
  );
  await dropShares(db, [gone]);
  await dropShares(db, [gone]);
  expect(counts()).toEqual([1, 1, 2, 1, 1, 1, 1, 4]);
  for (const table of TABLES)
    expect(JSON.stringify(sqlite.prepare(`select * from ${table}`).all())).not.toContain(gone);
});

test("only a short list of real ids is read", () => {
  const id = shareId(2);
  expect(readShareIds([id])).toEqual([id]);
  for (const bad of [null, id, [], [1], [""], ["x"], Array<string>(MOST_SHARES + 1).fill(id)])
    expect(readShareIds(bad)).toBeNull();
});

test("the daily job finds what stayed, wherever it starts", async () => {
  const ids = Array.from({ length: 120 }, (_, i) => shareId(i));
  for (const id of ids) sqlite.prepare("insert into project_like values (?, 'ana', 1)").run(id);
  fill(shareId(500));
  const shared = new Set(ids.filter((_, i) => i % 2));
  const ended = vi.fn(async (asked: string[]) => asked.filter((id) => !shared.has(id)));
  expect(await dropLeftovers(db, ended, shareId(60))).toBe(61);
  expect(counts()).toEqual([0, 0, 0, 0, 0, 60, 0, 0]);
  for (const [asked] of ended.mock.calls) expect(asked.length).toBeLessThanOrEqual(MOST_SHARES);
});

test("nothing goes when the studio doesn't answer, or names a share nobody asked about", async () => {
  fill(shareId(2));
  const before = counts();
  await expect(dropLeftovers(db, async () => null)).rejects.toThrow();
  expect(await dropLeftovers(db, async () => [shareId(3)])).toBe(0);
  expect(counts()).toEqual(before);
});
