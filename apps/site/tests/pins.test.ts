import type { ListedProject } from "@sprocket/course";
import { beforeEach, expect, test } from "vite-plus/test";
import { MOST_PINS } from "../src/lib/profile/pinned.ts";
import {
  listedWithPins,
  pinnedIds,
  pinProject,
  PINS_A_DAY,
  unpinProject,
} from "../src/lib/server/pins.ts";
import { NOW, OUT, world, type World } from "./people.ts";

const id = (n: number) => String(n).replace(/[01]/g, "z").padStart(20, "a");
const [ONE, TWO, THREE, FOUR, BENS] = [id(2), id(3), id(4), id(5), id(6)] as [
  string,
  string,
  string,
  string,
  string,
];

let w: World;
/** What the studio lists: only public projects that aren't hidden or deleted. */
let listed: Record<string, string[]>;
let offline: boolean;
const ask = async (userId: string): Promise<ListedProject[] | null> =>
  offline
    ? null
    : (listed[userId] ?? []).map((one, i) => ({ id: one, number: i + 1, name: one, updatedAt: 1 }));
let at = NOW;
const pin = (share: string, who = "ana") => pinProject(w.db, ask, who, share, at++);
const pinned = async (who = "ana") =>
  (await listedWithPins(w.db, ask, who))?.filter((one) => one.pinned).map((one) => one.id);

beforeEach(async () => {
  w = await world("ana", "ben");
  listed = { ana: [ONE, TWO, THREE, FOUR], ben: [BENS] };
  offline = false;
  at = NOW;
});

test("pinned projects come first, in the order they were pinned", async () => {
  expect(await pin(THREE)).toBe("pinned");
  expect(await pin(ONE)).toBe("pinned");
  expect(await pin(ONE)).toBe("pinned");
  const all = await listedWithPins(w.db, ask, "ana");
  expect(all!.map((one) => [one.id, one.pinned])).toEqual([
    [THREE, true],
    [ONE, true],
    [TWO, false],
    [FOUR, false],
  ]);
  await unpinProject(w.db, "ana", THREE);
  expect(await pinned()).toEqual([ONE]);
});

test("there are three at most, also when they come at once", async () => {
  expect(MOST_PINS).toBe(3);
  const answers = await Promise.all([ONE, TWO, THREE, FOUR].map((share) => pin(share)));
  expect(answers.filter((answer) => answer === "pinned")).toHaveLength(3);
  expect(answers).toContain("full");
  expect(await pinned()).toHaveLength(3);
});

test("a pin stops showing with its project, doesn't take a place, and never shows a fourth", async () => {
  for (const share of [ONE, TWO, THREE]) await pin(share);
  listed.ana = [TWO, THREE, FOUR];
  expect(await pinned()).toEqual([TWO, THREE]);
  expect(await pin(FOUR)).toBe("pinned");
  listed.ana = [ONE, TWO, THREE, FOUR];
  expect(await pinned()).toEqual([ONE, TWO, THREE]);
});

test("nobody pins or unpins somebody else's", async () => {
  expect(await pin(BENS)).toBe("gone");
  expect(await pin(BENS, "ben")).toBe("pinned");
  await unpinProject(w.db, "ana", BENS);
  expect(await pinned("ben")).toEqual([BENS]);
  expect(await pinnedIds(w.db, "ana")).toEqual([]);
});

test("a project that isn't public, or isn't a project, can't be pinned", async () => {
  listed.ana = [ONE];
  expect(await pin(TWO)).toBe("gone");
  expect(await pin("' or 1=1")).toBe("gone");
  offline = true;
  expect(await pin(ONE)).toBe("offline");
  expect(await listedWithPins(w.db, ask, "ana")).toBeNull();
});

for (const [who, make] of Object.entries(OUT))
  test(`${who} can't pin`, async () => {
    make(w, "ana");
    expect(await pin(ONE)).toBe("refused");
    expect(await pinnedIds(w.db, "ana")).toEqual([]);
  });

test("the day has a limit, and pins go with the account", async () => {
  await pin(ONE);
  w.run("update ai_day set used = ?", PINS_A_DAY);
  expect(await pin(TWO)).toBe("often");
  w.run("delete from user where id = 'ana'");
  expect(w.all("select * from profile_pin")).toEqual([]);
});
