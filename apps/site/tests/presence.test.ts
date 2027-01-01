import { describe, expect, it } from "vite-plus/test";
import { listOf, ONLINE_FOR, peopleOn } from "../src/lib/server/follows.ts";
import {
  markSeen,
  offlineAllowedIn,
  onlineIn,
  presenceOf,
  setOffline,
  setOfflineAllowed,
  WRITE_EVERY,
} from "../src/lib/server/presence.ts";
import { MINUTE, NOW, OUT, world, type World } from "./people.ts";

async function dot(w: World, viewer: string | null, owner: string, at = NOW) {
  const found = await peopleOn(w.db, viewer, owner, at);
  const onProfile = !found.gone && !!found.relation?.online;
  if (viewer) {
    const lists = await listOf(w.db, viewer, viewer, "following", 1, at);
    const inList = !!lists?.people.find((p) => p.username === owner)?.online;
    expect(inList).toBe(onProfile);
  }
  return onProfile;
}
const seenAt = (w: World, id: string) =>
  w.all(`select seen_at from presence where user_id = '${id}'`)[0]?.seen_at ?? null;

async function friends() {
  const w = await world("ana", "ben", "cat");
  w.follow("ana", "ben");
  w.follow("ben", "ana");
  return w;
}

describe("friends", () => {
  it("see the dot for five minutes, and nobody else does", async () => {
    const w = await friends();
    w.follow("cat", "ben");
    w.here("ben");
    expect(await dot(w, "ana", "ben")).toBe(true);
    expect(await dot(w, "cat", "ben")).toBe(false);
    expect(await dot(w, null, "ben")).toBe(false);
    expect(await dot(w, "ana", "ben", NOW + ONLINE_FOR)).toBe(false);
    w.block("ben", "ana");
    expect(await dot(w, "ana", "ben")).toBe(false);
  });

  it("don't see it after a profile is hidden, in either direction", async () => {
    const w = await friends();
    w.here("ana");
    w.here("ben");
    w.show("ben", false);
    expect(await dot(w, "ana", "ben")).toBe(false);
    expect(await dot(w, "ben", "ana")).toBe(false);
  });

  it("can be teens who show their profile", async () => {
    const w = await friends();
    w.here("ben");
    w.age("ben", "teen");
    expect(await dot(w, "ana", "ben")).toBe(false);
    w.show("ben", true);
    expect(await dot(w, "ana", "ben")).toBe(true);
  });

  for (const [who, make] of Object.entries(OUT))
    it(`never include ${who}`, async () => {
      const w = await friends();
      w.here("ana");
      w.here("ben");
      make(w, "ben");
      expect(await dot(w, "ana", "ben")).toBe(false);
      expect(await dot(w, "ben", "ana")).toBe(false);
    });
});

describe("saving when someone was here", () => {
  it("writes once in a while", async () => {
    const w = await friends();
    await markSeen(w.db, "ana", NOW);
    await markSeen(w.db, "ana", NOW + MINUTE);
    expect(seenAt(w, "ana")).toBe(NOW);
    await markSeen(w.db, "ana", NOW + WRITE_EVERY);
    expect(seenAt(w, "ana")).toBe(NOW + WRITE_EVERY);
  });

  it("keeps nothing that nobody could see", async () => {
    const w = await friends();
    await markSeen(w.db, "cat", NOW);
    w.age("ben", "child");
    await markSeen(w.db, "ben", NOW);
    w.ban("ana");
    await markSeen(w.db, "ana", NOW);
    expect(w.all("select * from presence")).toEqual([]);
  });

  it("forgets it once nobody can see it", async () => {
    const w = await friends();
    await markSeen(w.db, "ana", NOW);
    w.show("ana", false);
    await markSeen(w.db, "ana", NOW + MINUTE);
    expect(seenAt(w, "ana")).toBeNull();
  });
});

describe("appearing offline", () => {
  it("hides the dot from friends and keeps no time", async () => {
    const w = await friends();
    await markSeen(w.db, "ben", NOW);
    expect(await setOffline(w.db, "ben", true, NOW)).toBe("done");
    expect(seenAt(w, "ben")).toBeNull();
    await markSeen(w.db, "ben", NOW + MINUTE);
    expect(seenAt(w, "ben")).toBeNull();
    expect(await dot(w, "ana", "ben")).toBe(false);
    await setOffline(w.db, "ben", false, NOW);
    await markSeen(w.db, "ben", NOW);
    expect(await dot(w, "ana", "ben")).toBe(true);
  });

  it("works on an organization's admins too, unless it says otherwise", async () => {
    const w = await friends();
    w.run(
      "insert into user (id, name, email, handle, created_at, updated_at) values ('head', '', 'head', 'head', 1, 1)",
    );
    w.organization("school");
    w.join("school", "head", "owner");
    w.join("school", "ben", "instructor");
    await markSeen(w.db, "ben", NOW);
    expect(await onlineIn(w.db, "school", "head", NOW)).toEqual(["ben"]);
    await setOffline(w.db, "ben", true, NOW);
    await markSeen(w.db, "ben", NOW);
    expect(await onlineIn(w.db, "school", "head", NOW)).toEqual([]);

    expect(await setOfflineAllowed(w.db, "school", "head", false, NOW)).toBe("done");
    expect(await presenceOf(w.db, "ben")).toEqual({
      offline: true,
      organizations: [{ name: "school", offlineAllowed: false }],
    });
    await markSeen(w.db, "ben", NOW);
    expect(seenAt(w, "ben")).toBe(NOW);
    expect(await onlineIn(w.db, "school", "head", NOW)).toEqual(["ben"]);
    expect(await dot(w, "ana", "ben")).toBe(false);

    await setOfflineAllowed(w.db, "school", "head", true, NOW);
    expect(seenAt(w, "ben")).toBeNull();
    expect(await onlineIn(w.db, "school", "head", NOW)).toEqual([]);
  });

  it("keeps the time for another organization that needs it", async () => {
    const w = await world("head", "ben");
    for (const org of ["one", "two"]) {
      w.organization(org, "approved", false);
      w.join(org, "head", "owner");
      w.join(org, "ben");
    }
    w.here("ben", NOW, true);
    await setOfflineAllowed(w.db, "one", "head", true, NOW);
    expect(seenAt(w, "ben")).toBe(NOW);
    expect(await onlineIn(w.db, "one", "head", NOW)).toEqual([]);
    expect(await onlineIn(w.db, "two", "head", NOW)).toEqual(["ben"]);
  });

  it("isn't for a child", async () => {
    const w = await world("kid");
    w.age("kid", "child");
    expect(await presenceOf(w.db, "kid")).toBeNull();
    expect(await setOffline(w.db, "kid", true, NOW)).toBe("refused");
    expect(w.all("select * from presence")).toEqual([]);
  });
});

describe("an organization's dots", () => {
  it("are for its owners and admins, and only after it's approved", async () => {
    const w = await world("head", "admin", "teacher", "pupil", "kid", "gone", "stranger");
    w.organization("school");
    w.join("school", "head", "owner");
    w.join("school", "admin", "admin");
    w.join("school", "teacher", "instructor");
    for (const id of ["pupil", "kid", "gone"]) w.join("school", id);
    for (const id of ["pupil", "kid", "gone", "stranger"]) w.here(id);
    w.age("kid", "child");
    w.ban("gone");
    const seen = (viewer: string) => onlineIn(w.db, "school", viewer, NOW);
    expect(await seen("head")).toEqual(["pupil"]);
    expect(await seen("admin")).toEqual(["pupil"]);
    for (const id of ["teacher", "pupil", "stranger"]) expect(await seen(id)).toEqual([]);
    w.run("update organization set status = 'suspended'");
    expect(await seen("head")).toEqual([]);
  });

  it("have a rule that only they can change", async () => {
    const w = await world("head", "teacher");
    w.organization("school");
    w.join("school", "head", "owner");
    w.join("school", "teacher", "instructor");
    expect(await offlineAllowedIn(w.db, "school", "teacher")).toBeNull();
    expect(await setOfflineAllowed(w.db, "school", "teacher", false, NOW)).toBe("missing");
    expect(await offlineAllowedIn(w.db, "school", "head")).toBe(true);
  });
});
