import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { notificationsOf, unreadCount } from "../src/lib/server/notifications.ts";
import {
  answerInvite,
  answerOffer,
  cancelInvite,
  createTeam,
  deleteTeam,
  invite,
  INVITES_A_DAY,
  invitesOf,
  leaveTeam,
  offerTeam,
  ownedTeams,
  removeMember,
  renameTeam,
  teamData,
  teamForStudio,
  teamPage,
  teamsForStudio,
  teamsWith,
} from "../src/lib/server/teams.ts";
import { NOW, OUT, world, type World } from "./people.ts";

const now = vi.hoisted(() => ({ world: null as World | null }));
vi.mock("void/db", async (original) => {
  const real = await original<typeof import("void/db")>();
  return Object.defineProperty({ ...real }, "db", { get: () => now.world!.db });
});

const studio = {
  drop: vi.fn(async (_team: string) => true),
  leave: vi.fn(async (_team: string, _user: string) => true),
  hand: vi.fn(async (_team: string, _user: string, _mb?: number): Promise<boolean | null> => true),
};
beforeEach(() => {
  studio.drop.mockReset().mockResolvedValue(true);
  studio.leave.mockReset().mockResolvedValue(true);
  studio.hand.mockReset().mockResolvedValue(true);
});

async function start(...people: string[]) {
  const w = await world("ana", "ben", "cat", ...people);
  now.world = w;
  const id = await createTeam(w.db, "ana", "Space Team", NOW);
  const ask = (username: string) => invite(w.db, "ana", id, username, NOW);
  const answer = (who: string, yes = true) => answerInvite(w.db, who, id, yes, NOW);
  const join = async (who: string) => {
    await ask(who);
    await answer(who);
  };
  const uses = async (who: string) => !!(await teamForStudio(w.db, who, id, NOW));
  const names = async (who = "ana") =>
    (await teamPage(w.db, who, id, NOW)).people.map((person) => person.username);
  return { w, id, ask, answer, join, uses, names };
}

const plus = (w: World, id: string) => w.run("update user set plan = 'plus' where id = ?", id);

describe("who can use a team", () => {
  it("is its owner, and people who said yes", async () => {
    const { w, id, ask, answer, uses, names } = await start();
    expect(await uses("ana")).toBe(true);
    await ask("ben");
    // An invitation alone opens nothing.
    expect(await uses("ben")).toBe(false);
    await expect(teamPage(w.db, "ben", id, NOW)).rejects.toThrow("There's no team here.");
    await answer("ben");
    expect(await uses("ben")).toBe(true);
    expect(await names("ben")).toEqual(["ana", "ben"]);
    expect(await uses("cat")).toBe(false);
    await expect(teamPage(w.db, "cat", id, NOW)).rejects.toThrow("There's no team here.");
    expect(await teamsForStudio(w.db, "cat", NOW)).toEqual([]);
    expect(await teamsForStudio(w.db, "ben", NOW)).toEqual([
      { id, name: "Space Team", ownerId: "ana", owner: "ana" },
    ]);
  });

  it("changes at once when someone leaves or is removed", async () => {
    const { w, id, join, uses } = await start();
    await join("ben");
    await join("cat");
    await removeMember(w.db, studio, "ana", id, "ben", NOW);
    expect(await uses("ben")).toBe(false);
    expect(studio.leave).toHaveBeenCalledWith(id, "ben");
    // Also when the studio didn't hear about their links.
    vi.spyOn(console, "error").mockImplementation(() => {});
    studio.leave.mockResolvedValue(false);
    await leaveTeam(w.db, studio, "cat", id, NOW);
    expect(await uses("cat")).toBe(false);
    await expect(leaveTeam(w.db, studio, "ana", id, NOW)).rejects.toThrow("Hand the team");
    vi.restoreAllMocks();
  });

  for (const [who, make] of Object.entries(OUT))
    it(`never has ${who}`, async () => {
      const { w, id, ask, answer, join, uses, names } = await start("out", "late");
      await join("late");
      await ask("out");
      make(w, "out");
      await expect(answer("out")).rejects.toThrow("Your account can't use teams.");
      expect(await invitesOf(w.db, "out", NOW)).toEqual([]);
      await expect(createTeam(w.db, "out", "Mine", NOW)).rejects.toThrow("Your account can't");
      await expect(ask("out")).rejects.toThrow("You can't invite that person.");
      expect(await uses("out")).toBe(false);
      // Someone in a team who becomes one loses it, and their name, but still can be removed.
      if (who === "an organization's member") w.join("school", "late");
      else make(w, "late");
      expect(await uses("late")).toBe(false);
      expect(await teamsWith(w.db, "late", NOW)).toEqual([]);
      expect(await names()).toEqual(["ana", null]);
      await removeMember(w.db, studio, "ana", id, "late", NOW);
      expect(await names()).toEqual(["ana"]);
    });

  it("lets a team go on when its owner is banned, and nobody new come in", async () => {
    const { w, id, ask, answer, join, uses } = await start();
    await join("ben");
    await ask("cat");
    w.ban("ana");
    expect(await uses("ana")).toBe(false);
    expect(await uses("ben")).toBe(true);
    expect((await teamForStudio(w.db, "ben", id, NOW))!.owner).toBeNull();
    expect(await invitesOf(w.db, "cat", NOW)).toEqual([]);
    await expect(answer("cat")).rejects.toThrow("isn't there anymore");
  });

  it("lets only the owner change it", async () => {
    const { w, id, join, ask } = await start();
    await join("ben");
    await ask("cat");
    for (const change of [
      () => renameTeam(w.db, "ben", id, "Mine", NOW),
      () => invite(w.db, "ben", id, "cat", NOW),
      () => cancelInvite(w.db, "ben", id, "cat", NOW),
      () => removeMember(w.db, studio, "ben", id, "ana", NOW),
      () => offerTeam(w.db, "ben", id, "ben", NOW),
      () => deleteTeam(w.db, studio, "ben", id, NOW),
    ])
      await expect(change()).rejects.toThrow("Only the team's owner can do this.");
    await expect(deleteTeam(w.db, studio, "cat", id, NOW)).rejects.toThrow("no team here");
    // IDs are only for the owner's buttons.
    const seen = await teamPage(w.db, "ben", id, NOW);
    expect(seen.people.map((person) => person.id)).toEqual([null, null]);
    expect(seen.invites).toEqual([]);
    expect(studio.drop).not.toHaveBeenCalled();
  });
});

describe("invitations", () => {
  it("tell someone once, and stop showing after they answer", async () => {
    const { w, id, ask, answer } = await start();
    await ask("ben");
    expect(await invitesOf(w.db, "ben", NOW)).toEqual([
      { id, name: "Space Team", from: "ana", people: 1 },
    ]);
    const list = async () =>
      (await notificationsOf(w.db, "ben", 1, NOW))!.items.map(({ kind, team }) => [kind, team]);
    expect(await list()).toEqual([["team-invite", "Space Team"]]);
    await answer("ben", false);
    expect(await list()).toEqual([]);
    expect(await invitesOf(w.db, "ben", NOW)).toEqual([]);
    w.run("update notification set read_at = 1");
    await ask("ben");
    // The same one again, so asking over and over isn't a way to bother someone.
    expect(await unreadCount(w.db, "ben", NOW)).toBe(0);
    await answer("ben");
    expect(await list()).toEqual([]);
  });

  it("aren't between people who blocked each other, whoever did it", async () => {
    for (const [by, blocked] of [
      ["ana", "ben"],
      ["ben", "ana"],
    ] as const) {
      const { w, ask, answer, uses } = await start();
      await ask("ben");
      w.block(by, blocked);
      expect(await invitesOf(w.db, "ben", NOW)).toEqual([]);
      expect(await unreadCount(w.db, "ben", NOW)).toBe(0);
      await expect(answer("ben")).rejects.toThrow("isn't there anymore");
      expect(await uses("ben")).toBe(false);
      w.run("delete from team_invite");
      await expect(ask("ben")).rejects.toThrow("You can't invite that person.");
    }
  });

  it("give one answer for nobody, a hidden profile, and a block", async () => {
    const { w, ask } = await start("teen", "blocker");
    w.age("teen", "teen");
    w.block("blocker", "ana");
    const answers = await Promise.all(
      ["nobody", "teen", "blocker"].map((name) => ask(name).catch((e: Error) => e.message)),
    );
    expect(new Set(answers).size).toBe(1);
    w.show("teen", true);
    await ask("teen");
  });

  it("need an invitation that's still there", async () => {
    const { w, id, ask, answer, uses } = await start();
    await expect(answer("ben")).rejects.toThrow("isn't there anymore");
    await ask("ben");
    await cancelInvite(w.db, "ana", id, "ben", NOW);
    await expect(answer("ben")).rejects.toThrow("isn't there anymore");
    expect(await uses("ben")).toBe(false);
  });

  it("have a daily limit", async () => {
    const { w, id, ask } = await start();
    plus(w, "ana");
    for (let n = 0; n < INVITES_A_DAY; n++) {
      await ask("ben");
      await cancelInvite(w.db, "ana", id, "ben", NOW);
    }
    await expect(ask("ben")).rejects.toThrow("too many times today");
  });
});

describe("limits", () => {
  const crowd = Array.from({ length: 16 }, (_, n) => `p${n}`);

  it("are 15 people with the owner, and none when the owner's own plan is paid", async () => {
    const { w, id, ask, join, names } = await start(...crowd);
    for (const name of crowd.slice(0, 13)) await join(name);
    await ask("p13");
    await expect(ask("p14")).rejects.toThrow("A team can have 15 people");
    await answerInvite(w.db, "p13", id, true, NOW);
    expect(await names()).toHaveLength(15);
    await expect(ask("p14")).rejects.toThrow("A team can have 15 people");
    plus(w, "ana");
    await join("p14");
    expect(await names()).toHaveLength(16);
    // The owner stopped paying: everyone stays, and nobody else comes in.
    w.run("update user set plan = 'free'");
    expect(await names()).toHaveLength(16);
    await expect(ask("p15")).rejects.toThrow("A team can have 15 people");
  });

  it("hold when two people accept at once", async () => {
    const { w, id, join, ask, names } = await start(...crowd);
    for (const name of crowd.slice(0, 13)) await join(name);
    plus(w, "ana");
    await ask("p13");
    await ask("p14");
    w.run("update user set plan = 'free'");
    const answers = await Promise.allSettled(
      ["p13", "p14"].map((who) => answerInvite(w.db, who, id, true, NOW)),
    );
    expect(answers.map((a) => a.status).toSorted()).toEqual(["fulfilled", "rejected"]);
    expect(await names()).toHaveLength(15);
  });

  it("go by the best of the owner's own plan and their organizations'", async () => {
    const { w, id } = await start();
    expect(await teamForStudio(w.db, "ana", id, NOW)).toMatchObject({ projects: 5 });
    w.organization("school");
    w.join("school", "ana", "admin");
    expect(await teamForStudio(w.db, "ana", id, NOW)).toMatchObject({
      projects: null,
      storageMb: 5000,
    });
    w.run("update organization set status = 'suspended'");
    expect(await teamForStudio(w.db, "ana", id, NOW)).toMatchObject({ projects: 5 });
  });
});

describe("handing a team over", () => {
  it("needs a yes and room, and the owner before stays in it", async () => {
    const { w, id, ask, join, uses } = await start();
    await join("ben");
    await expect(offerTeam(w.db, "ana", id, "cat", NOW)).rejects.toThrow("Pick someone");
    const take = (yes = true) => answerOffer(w.db, studio, "ben", id, yes, NOW);
    await expect(take()).rejects.toThrow("The owner took this back.");
    await offerTeam(w.db, "ana", id, "ben", NOW);
    expect((await notificationsOf(w.db, "ben", 1, NOW))!.items).toMatchObject([
      { kind: "team-owner", team: "Space Team" },
    ]);
    studio.hand.mockResolvedValueOnce(false);
    await expect(take()).rejects.toThrow("You don't have room");
    studio.hand.mockResolvedValueOnce(null);
    await expect(take()).rejects.toThrow("Couldn't reach Sprocket Studio");
    expect((await teamPage(w.db, "ana", id, NOW)).mine).toBe(true);
    await ask("cat");
    await take();
    expect(studio.hand).toHaveBeenLastCalledWith(id, "ben", 100);
    expect(await teamForStudio(w.db, "ana", id, NOW)).toMatchObject({ ownerId: "ben" });
    expect(await uses("ana")).toBe(true);
    expect((await teamPage(w.db, "ben", id, NOW)).people).toMatchObject([
      { username: "ben", owner: true },
      { username: "ana", owner: false },
    ]);
    expect(await invitesOf(w.db, "cat", NOW)).toEqual([]);
    await expect(renameTeam(w.db, "ana", id, "Mine", NOW)).rejects.toThrow("Only the team's");
  });

  it("goes back when the owner changes their mind during the answer", async () => {
    const { w, id, join } = await start();
    await join("ben");
    await offerTeam(w.db, "ana", id, "ben", NOW);
    studio.hand.mockImplementationOnce(async () => {
      await offerTeam(w.db, "ana", id, null, NOW);
      return true;
    });
    await expect(answerOffer(w.db, studio, "ben", id, true, NOW)).rejects.toThrow("took this back");
    expect(studio.hand).toHaveBeenLastCalledWith(id, "ana");
    expect((await teamPage(w.db, "ana", id, NOW)).mine).toBe(true);
  });

  it("ends when that person leaves", async () => {
    const { w, id, join } = await start();
    await join("ben");
    await offerTeam(w.db, "ana", id, "ben", NOW);
    await leaveTeam(w.db, studio, "ben", id, NOW);
    expect(w.all("select hand_to from team")).toEqual([{ hand_to: null }]);
  });
});

describe("deleting", () => {
  it("a team waits for the studio to move its projects", async () => {
    const { w, id, join, uses } = await start();
    await join("ben");
    studio.drop.mockResolvedValueOnce(false);
    await expect(deleteTeam(w.db, studio, "ana", id, NOW)).rejects.toThrow("Couldn't reach");
    expect(await uses("ben")).toBe(true);
    await deleteTeam(w.db, studio, "ana", id, NOW);
    expect(await uses("ben")).toBe(false);
    expect(w.all("select * from team_member")).toEqual([]);
  });

  it("the owner's account ends the team, and a member's leaves it", async () => {
    const { w, id, join, names } = await start();
    await join("ben");
    await join("cat");
    expect(await ownedTeams(w.db, "ana")).toEqual([{ id, name: "Space Team", people: 3 }]);
    expect(await ownedTeams(w.db, "ben")).toEqual([]);
    w.run("delete from user where id = 'cat'");
    expect(await names()).toEqual(["ana", "ben"]);
    w.run("delete from user where id = 'ana'");
    expect(await teamsForStudio(w.db, "ben", NOW)).toEqual([]);
    expect(w.all("select * from team")).toEqual([]);
  });
});

describe("a team's name", () => {
  it("goes through the checks for public text", async () => {
    const { w, id } = await start();
    for (const [name, problem] of [
      ["", "Enter a name."],
      ["x".repeat(41), "at most 40"],
      ["shit team", "a word that isn't allowed"],
      ["ana@example.com", "can't have an email"],
      ["Join discord.gg/abc", "can't have"],
    ] as const) {
      await expect(createTeam(w.db, "ana", name, NOW)).rejects.toThrow(problem);
      await expect(renameTeam(w.db, "ana", id, name, NOW)).rejects.toThrow(problem);
    }
    await renameTeam(w.db, "ana", id, "  Moon\u202e  Team ", NOW);
    expect((await teamPage(w.db, "ana", id, NOW)).name).toBe("Moon Team");
  });
});

it("is in Download My Data", async () => {
  const { w, id, join, ask } = await start();
  await join("ben");
  await ask("cat");
  const since = new Date(NOW).toISOString();
  expect(await teamData(w.db, "ben")).toEqual({
    teams: [{ name: "Space Team", owner: false, since }],
    teamInvitations: [],
  });
  expect(await teamData(w.db, "ana")).toMatchObject({ teams: [{ owner: true }] });
  expect(await teamData(w.db, "cat")).toEqual({
    teams: [],
    teamInvitations: [{ team: "Space Team", at: since }],
  });
  expect(id).toBeTruthy();
});
