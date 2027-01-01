import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { invitationFor } from "../src/lib/server/managed.ts";
import { cancelOrgInvite, inviteToOrg } from "../src/lib/server/orgInvites.ts";
import { orgPage } from "../src/lib/server/orgPage.ts";
import {
  addToOrgTeam,
  createGroups,
  createMemberTeam,
  inviteToOrgTeam,
} from "../src/lib/server/orgTeams.ts";
import { createTeam, invite, offerTeamTo, teamPage } from "../src/lib/server/teams.ts";
import { findUsernames, MOST_FOUND, SEARCHES_A_DAY } from "../src/lib/server/usernameSearch.ts";
import { readScope, type UsernameScope } from "../src/lib/people/usernameScope.ts";
import { NOW, OUT, world, type World } from "./people.ts";
import { school } from "./school.ts";

const now = vi.hoisted(() => ({ world: null as World | null }));
vi.mock("void/db", async (original) => {
  const real = await original<typeof import("void/db")>();
  return Object.defineProperty({ ...real }, "db", { get: () => now.world!.db });
});

let w: World;
const find = async (scope: UsernameScope, text: string, me = "owner") =>
  (await findUsernames(w.db, me, scope, text, NOW)).map(({ username }) => username);

beforeEach(async () => {
  w = await world("owner", "sam", "sammy", "sam_b", "samuel", "kim");
  now.world = w;
});

describe("a team's invitations", () => {
  let team: UsernameScope & { id: string };
  beforeEach(async () => {
    team = { for: "team", id: await createTeam(w.db, "owner", "Red", NOW) };
  });

  test("finds usernames that start with it, shortest first, from three letters", async () => {
    expect(await find(team, "sam")).toEqual(["sam", "sam_b", "sammy", "samuel"]);
    expect(await find(team, "@SAMM")).toEqual(["sammy"]);
    expect(await find(team, "sam_")).toEqual(["sam_b"]);
    for (const text of ["sa", "", "  sa ", "amm", "sa%", "___", "sam'--"])
      expect(await find(team, text)).toEqual([]);
  });

  test("has no emails or IDs", async () => {
    expect(await findUsernames(w.db, "owner", team, "sammy", NOW)).toEqual([
      { username: "sammy", color: "gray", badge: null },
    ]);
  });

  test("never has more than eight", async () => {
    const add = w.sqlite.prepare(
      "insert into user (id, name, email, email_verified, handle, age_group, created_at, updated_at) values (?, '', ?, 1, ?, 'adult', 1, 1)",
    );
    for (let n = 0; n < 20; n++) add.run(`x${n}`, `x${n}@example.com`, `many_${n}`);
    expect(await find(team, "many")).toHaveLength(MOST_FOUND);
  });

  for (const [who, make] of Object.entries(OUT))
    test(`never finds ${who}`, async () => {
      make(w, "sammy");
      expect(await find(team, "sammy")).toEqual([]);
    });

  test("never finds a hidden profile, or a block in either direction", async () => {
    w.show("sam", false);
    w.age("samuel", "teen");
    w.block("owner", "sammy");
    w.block("sam_b", "owner");
    expect(await find(team, "sam")).toEqual([]);
  });

  test("leaves out who's in it or invited, and finds exactly who can be invited", async () => {
    await invite(w.db, "owner", team.id, "sam", NOW);
    w.run("insert into team_member values (?, 'sammy', 1)", team.id);
    const left = await find(team, "sam");
    expect(left).toEqual(["sam_b", "samuel"]);
    for (const username of left) await invite(w.db, "owner", team.id, username, NOW);
    expect(await find(team, "owner")).toEqual([]);
  });

  test("only answers the team's owner", async () => {
    await expect(find(team, "sam", "kim")).rejects.toThrow("There's no team here.");
    w.run("insert into team_member values (?, 'kim', 1)", team.id);
    await expect(find(team, "sam", "kim")).rejects.toThrow("Only the team's owner");
  });

  test("has a limit each day", async () => {
    w.run("insert into ai_day values (?, ?)", "2026-12-24:username-search:owner", SEARCHES_A_DAY);
    expect(await find(team, "sam")).toEqual([]);
  });

  test("a new owner is someone in the team", async () => {
    const owner: UsernameScope = { for: "team-owner", id: team.id };
    w.run("insert into team_member values (?, 'sammy', 1)", team.id);
    expect(await find(owner, "sam")).toEqual(["sammy"]);
    await expect(offerTeamTo(w.db, "owner", team.id, "sam", NOW)).rejects.toThrow("in the team");
    await offerTeamTo(w.db, "owner", team.id, "sammy", NOW);
    const page = await teamPage(w.db, "owner", team.id, NOW);
    expect(page.people.find(({ asked }) => asked)?.username).toBe("sammy");
  });
});

describe("an organization", () => {
  const scope: UsernameScope = { for: "organization", id: "school" };
  let s: ReturnType<typeof school>;
  beforeEach(() => {
    s = school(w);
    s.join("owner", "owner");
  });
  const pending = async (me = "owner") => (await orgPage(w.db, me, "school"))!.org.invitations;

  test("invites by username without showing the email", async () => {
    s.join("kim", "admin");
    expect(await find(scope, "sam")).toContain("sammy");
    await inviteToOrg(w.db, "owner", "school", "sammy", "member", Date.now());
    const [one] = await pending();
    expect(one).toMatchObject({ email: null, username: "sammy", role: "member" });
    expect(JSON.stringify(await orgPage(w.db, "kim", "school"))).not.toContain("sammy@");
    expect((await invitationFor(w.db, "sammy@example.com", one!.id))?.role).toBe("member");
    expect(await invitationFor(w.db, "sam@example.com", one!.id)).toBeNull();
    await expect(
      inviteToOrg(w.db, "owner", "school", "sammy", "member", Date.now()),
    ).rejects.toThrow("can't invite");
    await expect(cancelOrgInvite(w.db, "sam", "school", one!.id)).rejects.toThrow();
    await cancelOrgInvite(w.db, "kim", "school", one!.id);
    expect(await pending()).toEqual([]);
  });

  test("an invitation with an email still shows it, and never whose it is", async () => {
    w.run(
      "insert into invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id) values ('i', 'school', 'sam@example.com', 'member', 'pending', ?, 1, 'owner')",
      Date.now() + 1000,
    );
    expect((await pending())[0]).toMatchObject({ email: "sam@example.com", username: null });
  });

  test("only its admins search and invite, and only an owner makes an owner", async () => {
    s.join("kim", "admin");
    s.join("sam", "instructor");
    await expect(find(scope, "sam", "sam")).rejects.toThrow("Only the organization's admins");
    await expect(find(scope, "sam", "samuel")).rejects.toThrow("There's no organization here.");
    await expect(inviteToOrg(w.db, "sam", "school", "sammy", "member", NOW)).rejects.toThrow();
    await expect(inviteToOrg(w.db, "kim", "school", "sammy", "owner", NOW)).rejects.toThrow(
      "Only an owner",
    );
    await expect(inviteToOrg(w.db, "kim", "school", "sammy", "boss", NOW)).rejects.toThrow("role");
    expect(await find(scope, "sam", "kim")).not.toContain("sam");
    w.show("sammy", false);
    await expect(inviteToOrg(w.db, "kim", "school", "sammy", "member", NOW)).rejects.toThrow();
  });

  test("a member only finds people they're in a team with, and can invite anyone in it by hand", async () => {
    for (const id of ["sam", "sammy", "samuel"]) s.join(id);
    s.join("kim", "instructor");
    w.run("update organization set member_teams = 1");
    const id = await createMemberTeam(w.db, "sam", "school", "Mine", NOW);
    const mine: UsernameScope = { for: "organization-team", id };
    expect(await find(mine, "sam", "sam")).toEqual([]);
    const [both] = await createGroups(w.db, "kim", "school", [{ name: "R", people: ["sam"] }], NOW);
    await addToOrgTeam(w.db, "kim", both!, ["sammy"], NOW);
    expect(await find(mine, "sam", "sam")).toEqual(["sammy"]);
    await inviteToOrgTeam(w.db, "sam", id, "samuel", NOW);
    await inviteToOrgTeam(w.db, "sam", id, "sammy", NOW);
    expect(await find(mine, "sam", "sam")).toEqual([]);
    expect(await find({ for: "organization-team", id: both! }, "sam", "kim")).toEqual(["samuel"]);
  });
});

test("staff find anyone, and add only adults with a verified email", async () => {
  w.age("sam", "child");
  w.age("sammy", "teen");
  w.run("update user set email_verified = 0 where id = 'sam_b'");
  expect(await find({ for: "new-staff" }, "sam")).toEqual(["samuel"]);
  w.run("insert into staff_member (user_id, created_at) values ('samuel', 1)");
  expect(await find({ for: "new-staff" }, "sam")).toEqual([]);
  expect(await findUsernames(w.db, "owner", { for: "user" }, "sam", NOW)).toHaveLength(4);
  expect((await findUsernames(w.db, "owner", { for: "user" }, "sammy", NOW))[0]?.id).toBe("sammy");
});

test("only a place that exists is read", () => {
  expect(readScope({ for: "team", id: "x" })).toEqual({ for: "team", id: "x" });
  expect(readScope({ for: "user", id: "x" })).toEqual({ for: "user" });
  for (const bad of [
    null,
    "team",
    {},
    { for: "team" },
    { for: "team", id: 1 },
    { for: "x", id: "" },
  ])
    expect(readScope(bad)).toBeNull();
});
