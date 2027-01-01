import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { leaveOrganization, removePeople } from "../src/lib/server/managed.ts";
import {
  addToOrgTeam,
  answerOrgTeam,
  createGroups,
  createMemberTeam,
  deleteOrgTeam,
  dropOrgTeams,
  inviteToOrgTeam,
  leaveOrgTeam,
  orgRoster,
  orgTeamForStudio,
  orgTeamPage,
  orgTeamsForStudio,
  orgTeamsWith,
  removeFromOrgTeam,
  renameOrgTeam,
} from "../src/lib/server/orgTeams.ts";
import { createTeam, invite, teamsForStudio } from "../src/lib/server/teams.ts";
import { NOW, world, type World } from "./people.ts";
import { school } from "./school.ts";

const now = vi.hoisted(() => ({ world: null as World | null }));
vi.mock("void/db", async (original) => {
  const real = await original<typeof import("void/db")>();
  return Object.defineProperty({ ...real }, "db", { get: () => now.world!.db });
});

let w: World;
let s: ReturnType<typeof school>;
const calls: string[] = [];
const studio = {
  drop: async (team: string) => !!calls.push(`drop ${team}`),
  leave: async () => true,
  hand: async (team: string, to: string) => !!calls.push(`hand ${team} ${to}`),
};

beforeEach(async () => {
  w = await world("owner", "admin", "teacher", "other", "sam", "kim", "lee", "out");
  now.world = w;
  calls.length = 0;
  s = school(w);
  s.join("owner", "owner");
  s.join("admin", "admin");
  s.join("teacher", "instructor");
  s.join("other", "instructor");
  for (const who of ["sam", "kim", "lee"]) s.join(who);
});

const group = async (people: string[] = ["sam"], who = "teacher") =>
  (await createGroups(w.db, who, "school", [{ name: "Red", people }], NOW))[0]!;
const uses = async (who: string, id: string) => !!(await orgTeamForStudio(w.db, who, id, NOW));
const gone = "There's no team here.";

describe("teams that an instructor makes", () => {
  it("are several at once, with people in them and no invitation", async () => {
    const [red, blue] = await createGroups(
      w.db,
      "teacher",
      "school",
      [
        { name: "Red", people: ["sam", "kim"] },
        { name: "Blue", people: ["lee"] },
      ],
      NOW,
    );
    expect(await uses("sam", red!)).toBe(true);
    expect(await uses("sam", blue!)).toBe(false);
    expect(await uses("lee", blue!)).toBe(true);
    await expect(orgTeamPage(w.db, "sam", blue!, NOW)).rejects.toThrow(gone);
    expect(await orgTeamForStudio(w.db, "sam", red!, NOW)).toEqual({
      id: red,
      name: "Red",
      ownerId: "school",
      owner: "school",
      organization: true,
      manage: false,
      storageMb: 5000,
      projects: null,
    });
    expect((await orgTeamForStudio(w.db, "teacher", red!, NOW))!.manage).toBe(true);
  });

  it("have nobody from outside the organization", async () => {
    await expect(group(["sam", "out"])).rejects.toThrow("Pick people in the organization");
    expect(w.all("select * from org_team")).toEqual([]);
    const id = await group();
    await expect(addToOrgTeam(w.db, "teacher", id, ["out"], NOW)).rejects.toThrow("Pick people");
    await expect(inviteToOrgTeam(w.db, "teacher", id, "out", NOW)).rejects.toThrow("can't invite");
    // Also with a row that shouldn't be there.
    w.run("insert into org_team_member values (?, 'out', 1, 1)", id);
    expect(await uses("out", id)).toBe(false);
    await expect(orgTeamPage(w.db, "out", id, NOW)).rejects.toThrow(gone);
    expect((await orgTeamPage(w.db, "teacher", id, NOW)).people).toHaveLength(2);
  });

  it("are only for instructors and admins to make and change", async () => {
    for (const who of ["sam", "out"]) await expect(group([], who)).rejects.toThrow();
    const id = await group(["sam", "kim"]);
    for (const change of [
      () => renameOrgTeam(w.db, "sam", id, "Mine", NOW),
      () => addToOrgTeam(w.db, "sam", id, ["lee"], NOW),
      () => inviteToOrgTeam(w.db, "sam", id, "lee", NOW),
      () => removeFromOrgTeam(w.db, "sam", id, "kim", NOW),
      () => deleteOrgTeam(w.db, studio, "sam", id, NOW),
    ])
      await expect(change()).rejects.toThrow("manage this team");
    await expect(leaveOrgTeam(w.db, "sam", id, NOW)).rejects.toThrow("Ask them");
    // An instructor who isn't in it learns nothing, and an admin sees who's in it but opens nothing.
    await expect(orgTeamPage(w.db, "other", id, NOW)).rejects.toThrow(gone);
    expect((await orgTeamPage(w.db, "admin", id, NOW)).manage).toBe(true);
    expect(await uses("admin", id)).toBe(false);
    await addToOrgTeam(w.db, "admin", id, ["admin", "other"], NOW);
    expect(await uses("admin", id)).toBe(true);
    await renameOrgTeam(w.db, "other", id, "Green", NOW);
    expect(await orgTeamsForStudio(w.db, "sam", NOW)).toMatchObject([{ name: "Green" }]);
  });

  it("show members usernames, and never emails or IDs", async () => {
    const id = await group(["sam", "kim"]);
    const page = await orgTeamPage(w.db, "sam", id, NOW);
    expect(new Set(page.people.map((p) => p.username))).toEqual(new Set(["kim", "sam", "teacher"]));
    for (const person of page.people) expect([person.email, person.id]).toEqual([null, null]);
    expect((await orgTeamPage(w.db, "teacher", id, NOW)).people[0]!.email).toContain("@");
    await expect(orgRoster(w.db, "sam", "school")).rejects.toThrow("instructors and admins");
    await expect(orgRoster(w.db, "out", "school")).rejects.toThrow("no organization here");
  });

  it("stay when the instructor leaves, and when their account is deleted", async () => {
    const id = await group();
    await removePeople(w.db, "admin", "school", ["teacher"], NOW);
    expect(await uses("teacher", id)).toBe(false);
    expect(await uses("sam", id)).toBe(true);
    w.run("delete from user where id = 'teacher'");
    expect(await uses("sam", id)).toBe(true);
    await addToOrgTeam(w.db, "admin", id, ["other"], NOW);
    expect((await orgTeamForStudio(w.db, "other", id, NOW))!.manage).toBe(true);
  });

  it("end for someone at once when they leave the organization, and when it's suspended", async () => {
    const id = await group(["sam", "kim"]);
    await removePeople(w.db, "admin", "school", ["sam"], NOW);
    expect(await uses("sam", id)).toBe(false);
    expect(w.all("select * from org_team_member where user_id = 'sam'")).toEqual([]);
    w.run("update organization set status = 'suspended'");
    expect(await uses("kim", id)).toBe(false);
    expect(await orgTeamsWith(w.db, "kim", NOW)).toEqual([]);
    await expect(group()).rejects.toThrow("approved");
  });

  it("give their projects to the trash of whoever deletes them", async () => {
    const id = await group();
    await deleteOrgTeam(w.db, studio, "teacher", id, NOW);
    expect(calls.slice(0, 2)).toEqual([`hand ${id} teacher`, `drop ${id}`]);
    expect(await uses("sam", id)).toBe(false);
    const next = await group();
    await expect(
      deleteOrgTeam(w.db, { ...studio, drop: async () => false }, "teacher", next, NOW),
    ).rejects.toThrow("reach Sprocket Studio");
    expect(await uses("sam", next)).toBe(true);
    await expect(dropOrgTeams(w.db, studio, "admin", "school", 5)).rejects.toThrow("Only an owner");
    await group();
    expect(await dropOrgTeams(w.db, studio, "owner", "school", 1)).toBe(false);
    expect(await dropOrgTeams(w.db, studio, "owner", "school", 1)).toBe(true);
    expect(w.all("select * from org_team")).toEqual([]);
  });
});

describe("a member's own team", () => {
  const make = (who = "sam") => createMemberTeam(w.db, who, "school", "Ours", NOW);

  it("is off until the organization turns it on", async () => {
    await expect(make()).rejects.toThrow("Only instructors and admins");
    // Teams outside the organization stay closed to them either way.
    await expect(createTeam(w.db, "sam", "Outside", NOW)).rejects.toThrow("can't use teams");
    s.rules("allowed", "admins", true);
    await expect(make("out")).rejects.toThrow("no organization here");
    await make();
    await expect(createTeam(w.db, "sam", "Outside", NOW)).rejects.toThrow("can't use teams");
  });

  it("asks people of the same organization, who can say no or leave", async () => {
    s.rules("allowed", "admins", true);
    const id = await make();
    const answers = [];
    for (const who of ["out", "nobody"])
      answers.push(await inviteToOrgTeam(w.db, "sam", id, who, NOW).catch((e: Error) => e.message));
    expect(new Set(answers).size).toBe(1);
    await inviteToOrgTeam(w.db, "sam", id, "kim", NOW);
    expect(await uses("kim", id)).toBe(false);
    await answerOrgTeam(w.db, "kim", id, true, NOW);
    expect(await uses("kim", id)).toBe(true);
    await expect(addToOrgTeam(w.db, "sam", id, ["lee"], NOW)).rejects.toThrow("Invite them");
    await leaveOrgTeam(w.db, "kim", id, NOW);
    expect(await uses("kim", id)).toBe(false);
    w.block("lee", "sam");
    await expect(inviteToOrgTeam(w.db, "sam", id, "lee", NOW)).rejects.toThrow("can't invite");
  });

  it("goes on without its maker managing it once the setting is off", async () => {
    s.rules("allowed", "admins", true);
    const id = await make();
    s.rules("allowed");
    expect((await orgTeamForStudio(w.db, "sam", id, NOW))!.manage).toBe(false);
    await expect(renameOrgTeam(w.db, "sam", id, "X", NOW)).rejects.toThrow("manage this team");
    await renameOrgTeam(w.db, "admin", id, "X", NOW);
  });
});

describe("teams outside the organization", () => {
  it("never have a member in them, and come back with a personal account", async () => {
    s.join("out", "member", "personal");
    const id = await createTeam(w.db, "owner", "Friends", NOW);
    await expect(invite(w.db, "owner", id, "sam", NOW)).rejects.toThrow("can't invite that person");
    w.run("insert into team_member values (?, 'out', 1)", id);
    expect(await teamsForStudio(w.db, "out", NOW)).toEqual([]);
    await leaveOrganization(w.db, "out", "school", NOW);
    expect(await teamsForStudio(w.db, "out", NOW)).toHaveLength(1);
  });

  it("don't mix with someone banned", async () => {
    const id = await group();
    w.ban("sam");
    expect(await uses("sam", id)).toBe(false);
  });
});
