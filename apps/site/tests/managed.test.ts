import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Mail } from "../src/lib/server/email.ts";
import { meets } from "../src/lib/server/follows.ts";
import {
  answerAge,
  answerAsk,
  askToKeep,
  closeOrganization,
  confirmPersonalCode,
  endMembership,
  joinOrganization,
  leaveOrganization,
  leavingByEmail,
  makePersonal,
  managedOf,
  mayCopyFrom,
  nextStep,
  onlyOwnerOf,
  putBack,
  removePeople,
  sendPersonalCode,
  setEndDate,
  setOrgRules,
} from "../src/lib/server/managed.ts";
import {
  deleteLeft,
  endDue,
  forgetLeft,
  mailManaged,
  MAILS_A_DAY,
} from "../src/lib/server/managedDaily.ts";
import { planFor } from "../src/lib/server/plan.ts";
import { syncShares, syncSomeShares } from "../src/lib/server/sharePause.ts";
import { GRACE_DAYS, JOIN_NOTICE } from "../src/lib/organizations/managed.ts";
import { user } from "../db/schema.ts";
import { NOW, world, type World } from "./people.ts";
import { DAY, school, session, signsIn, singleSignOn } from "./school.ts";

const now = vi.hoisted(() => ({ world: null as World | null }));
vi.mock("void/db", async (original) => {
  const real = await original<typeof import("void/db")>();
  return Object.defineProperty({ ...real }, "db", { get: () => now.world!.db });
});

let w: World;
let mail: Mail[];
let s: ReturnType<typeof school>;
const refused = async (email: string) => email.startsWith("banned");
const send = async (sent: Mail) => void mail.push(sent);
const adult = { year: 1990, month: 1 };
const teen = { year: 2012, month: 1 };
const child = { year: 2018, month: 1 };

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  w = await world("owner", "admin", "teacher", "sam", "kim", "pat", "out");
  now.world = w;
  mail = [];
  s = school(w);
  s.join("owner", "owner");
  s.join("admin", "admin");
  s.join("teacher", "instructor");
  s.join("sam");
  s.join("kim");
});

const one = (sql: string) => w.all(sql)[0];
const person = (id: string) => one(`select * from user where id = '${id}'`)!;
const members = () => w.all("select user_id from member order by user_id").map((r) => r.user_id);
const step = async (id: string, at = NOW) =>
  nextStep((await managedOf(w.db, id))!, person(id).age_group as string | null, at);
const lastCode = () => /Your code: (\d{6})/.exec(mail.at(-1)!.text)?.[1] ?? "";

/** Everything someone does before the last button. */
async function prepare(id: string, email = `${id}@home.test`, born = adult) {
  await answerAge(w.db, id, born, NOW);
  await sendPersonalCode(w.db, id, email, { send, refused }, NOW);
  await confirmPersonalCode(w.db, id, lastCode(), NOW);
}
const convert = (id: string, password: string | null = "new") =>
  makePersonal(w.db, id, { password, refused }, NOW);

describe("joining with an account of one's own", () => {
  const invite = (role = "member", email = "pat@example.com", expires = NOW + DAY) =>
    w.run(
      "insert into invitation (id, organization_id, email, role, status, expires_at, created_at, inviter_id) values ('i', 'school', ?, ?, 'pending', ?, 1, 'admin')",
      email,
      role,
      expires,
    );
  const join = (who: string, more: object = {}) =>
    joinOrganization(
      w.db,
      who,
      "i",
      { agreed: JOIN_NOTICE, age: undefined, pause: async () => true, ...more },
      NOW,
    );

  it("needs their yes, and says so in the data", async () => {
    invite();
    for (const agreed of [undefined, true, "2020-01-01"])
      await expect(join("pat", { agreed })).rejects.toThrow("will manage your account");
    expect(members()).not.toContain("pat");
    await join("pat");
    expect(members()).toContain("pat");
    expect(await managedOf(w.db, "pat")).toMatchObject({
      origin: "personal",
      noticeVersion: JOIN_NOTICE,
      organizationId: "school",
      leaving: false,
      sharesPaused: true,
    });
    await expect(join("pat")).rejects.toThrow("isn't there anymore");
  });

  it("is only for whoever the invitation is for, with a verified email", async () => {
    invite();
    await expect(join("out")).rejects.toThrow("isn't there anymore");
    w.run("update user set email_verified = 0 where id = 'pat'");
    await expect(join("pat")).rejects.toThrow("Verify your email");
    w.run("update user set email_verified = 1 where id = 'pat'");
    w.age("pat", "child");
    await expect(join("pat")).rejects.toThrow("can't do that");
  });

  it("ends with the invitation", async () => {
    invite("member", "pat@example.com", NOW - 1);
    await expect(join("pat")).rejects.toThrow("isn't there anymore");
  });

  it("changes nothing when the studio can't hide what they shared", async () => {
    invite();
    await expect(join("pat", { pause: async () => false })).rejects.toThrow(
      "reach Sprocket Studio",
    );
    expect(await managedOf(w.db, "pat")).toBeNull();
    await join("pat");
  });

  it("asks someone without an age, and takes nobody under 13", async () => {
    invite();
    w.age("pat", null);
    await expect(join("pat")).rejects.toThrow("when you were born");
    await expect(join("pat", { age: { verdict: "under" } })).rejects.toThrow("make you an account");
    await join("pat", { age: { verdict: "teen", adultFrom: "2030-02" } });
    expect(person("pat")).toMatchObject({ age_group: "teen", adult_from: "2030-02", name: "" });
  });

  it("is with one organization at a time, and doesn't manage an owner", async () => {
    const other = school(w, "club");
    other.join("pat", "member", "personal");
    invite();
    await expect(join("pat")).rejects.toThrow("club manages your account");
    w.run("update invitation set role = 'owner', email = 'out@example.com'");
    await join("out", { agreed: undefined });
    expect(await managedOf(w.db, "out")).toBeNull();
  });
});

describe("an account that was someone's own", () => {
  beforeEach(() => {
    s.join("pat", "member", "personal");
    signsIn(w, "pat");
    signsIn(w, "pat", "google");
  });

  it("is theirs again whenever they want, also when the organization turned leaving off", async () => {
    singleSignOn(w, "school");
    signsIn(w, "pat", "org-school");
    session(w, "pat");
    s.rules("off");
    await leaveOrganization(w.db, "pat", "school", NOW);
    expect(members()).not.toContain("pat");
    // Their own ways in stay, and the organization's is gone with every session.
    expect(w.all("select provider_id from account where user_id = 'pat' order by 1")).toEqual([
      { provider_id: "credential" },
      { provider_id: "google" },
    ]);
    expect(w.all("select * from session")).toEqual([]);
    const row = (await managedOf(w.db, "pat"))!;
    expect([row.leaving, row.deleted, !!row.personalAt]).toEqual([false, null, true]);
    expect((await planFor("pat")).hidden).toBe(false);
  });

  it("is never deleted, however it ends", async () => {
    await removePeople(w.db, "admin", "school", ["pat"], NOW);
    const later = NOW + 1000 * DAY;
    for (let day = 0; day < 5; day++)
      await mailManaged({ db: w.db, send, origin: "http://s.test", now: later + day * DAY });
    expect(
      await deleteLeft({ db: w.db, send, forget: async () => true, origin: "", now: later * 2 }),
    ).toBe(0);
    expect(mail.map((m) => m.subject)).toEqual([
      "school doesn't manage your Sprocket account anymore",
    ]);
    expect(person("pat").email).toBe("pat@example.com");
  });
});

describe("an account that the organization made", () => {
  it("can't leave by itself", async () => {
    await expect(leaveOrganization(w.db, "sam", "school", NOW)).rejects.toThrow("Ask an admin");
  });

  it("becomes personal with everything in it, and no way in that the organization had", async () => {
    singleSignOn(w, "school");
    for (const way of ["credential", "google", "org-school"]) signsIn(w, "sam", way);
    await removePeople(w.db, "admin", "school", ["sam"], NOW);
    expect(await step("sam")).toBe("age");
    await prepare("sam");
    session(w, "sam");
    expect(await step("sam")).toBe("ready");
    await convert("sam");
    expect(person("sam")).toMatchObject({
      id: "sam",
      email: "sam@home.test",
      age_group: "adult",
      handle: "sam",
    });
    expect(w.all("select provider_id, password from account where user_id = 'sam'")).toEqual([
      { provider_id: "credential", password: "new" },
    ]);
    expect(w.all("select * from session")).toEqual([]);
    expect(await leavingByEmail(w.db, "sam@school.edu")).toBeNull();
    await expect(convert("sam")).rejects.toThrow("personal already");
    // The rest of the grace period is only for the courses.
    expect(await planFor("sam")).toMatchObject({ hidden: false, plan: { id: "free" } });
    expect((await planFor("sam")).features).toEqual(["academy.extra"]);
    vi.setSystemTime(NOW + GRACE_DAYS * DAY);
    expect((await planFor("sam")).features).toEqual([]);
  });

  it("isn't converted before the end, by someone else, or half ready", async () => {
    await prepare("sam");
    expect(await step("sam")).toBe("time");
    await expect(convert("sam")).rejects.toThrow("can't change now");
    await expect(convert("out")).rejects.toThrow("personal already");
    await removePeople(w.db, "admin", "school", ["kim"], NOW);
    await expect(convert("kim")).rejects.toThrow("can't change now");
    await answerAge(w.db, "kim", adult, NOW);
    await expect(convert("kim")).rejects.toThrow("can't change now");
  });

  it("needs a password or a passkey", async () => {
    await prepare("sam");
    await endMembership(w.db, org(), ["sam"], NOW);
    await expect(convert("sam", null)).rejects.toThrow("Set a password");
    w.run(
      "insert into passkey (id, public_key, user_id, credential_id, counter, device_type, backed_up) values ('k', 'x', 'sam', 'c', 0, 'x', 0)",
    );
    signsIn(w, "sam");
    await convert("sam", null);
    expect(w.all("select * from account")).toEqual([]);
  });

  it("keeps a teen a teen", async () => {
    await prepare("sam", "sam@home.test", teen);
    await endMembership(w.db, org(), ["sam"], NOW);
    w.run("update user set name = 'Sam Real' where id = 'sam'");
    await convert("sam");
    expect(person("sam")).toMatchObject({ age_group: "teen", adult_from: "2030-02", name: "" });
  });

  it("can be put back, and then nothing converts it", async () => {
    await prepare("sam");
    await removePeople(w.db, "admin", "school", ["sam"], NOW);
    await expect(putBack(w.db, "teacher", "school", "sam", NOW)).rejects.toThrow("admins");
    await putBack(w.db, "admin", "school", "sam", NOW);
    expect(members()).toContain("sam");
    await expect(convert("sam")).rejects.toThrow("can't change now");
    await expect(putBack(w.db, "admin", "school", "sam", NOW)).rejects.toThrow("isn't leaving");
  });
});

const org = () => ({
  ...(one("select * from organization where id = 'school'") as { id: string; name: string }),
  leaving: String(one("select leaving from organization where id = 'school'")!.leaving),
  leavingBy: "admins",
  memberTeams: false,
  usernameSignIn: true,
  switching: false,
  staffTeam: false,
  offlineAllowed: true,
  slug: "school",
  logo: null,
  metadata: null,
  plan: "organization",
  status: "approved",
  domain: null,
  seats: 0,
  createdAt: new Date(1),
});

describe("age", () => {
  beforeEach(() => removePeople(w.db, "admin", "school", ["sam", "kim"], NOW));

  it("comes first, and an unknown one never gives an email of their own", async () => {
    await expect(
      sendPersonalCode(w.db, "sam", "sam@home.test", { send, refused }, NOW),
    ).rejects.toThrow("a parent has to agree");
    expect(mail).toEqual([]);
  });

  it("keeps the first answer, so nobody tries another year", async () => {
    await answerAge(w.db, "sam", child, NOW);
    expect(await step("sam")).toBe("parent");
    await answerAge(w.db, "sam", adult, NOW);
    expect(await step("sam")).toBe("parent");
    await expect(
      sendPersonalCode(w.db, "sam", "sam@home.test", { send, refused }, NOW),
    ).rejects.toThrow("a parent has to agree");
    // Also with an email that got in some other way.
    w.run("update managed_account set personal_email = 'sam@home.test' where user_id = 'sam'");
    await expect(convert("sam")).rejects.toThrow("can't change now");
  });

  it("goes on by itself when they turn 13", async () => {
    await answerAge(w.db, "sam", { year: 2014, month: 1 }, NOW);
    expect(await step("sam")).toBe("parent");
    expect(await step("sam", Date.UTC(2027, 1, 1))).toBe("email");
  });

  it("hides them from everyone until the account is personal", async () => {
    expect(await planFor("sam")).toMatchObject({ hidden: true, vouchedFor: true });
    expect(
      await w.db.select({ id: user.id }).from(user).where(meets(w.db, NOW)),
    ).not.toContainEqual({ id: "sam" });
  });
});

describe("the personal email", () => {
  beforeEach(async () => {
    await removePeople(w.db, "admin", "school", ["sam", "kim"], NOW);
    await answerAge(w.db, "sam", adult, NOW);
    await answerAge(w.db, "kim", adult, NOW);
  });
  const ask = (who: string, email: string) =>
    sendPersonalCode(w.db, who, email, { send, refused }, NOW);

  it("isn't an organization's, a banned one, or made up", async () => {
    school(w, "club");
    for (const email of ["sam2@school.edu", "sam@mail.school.edu", "SAM@Club.edu"])
      await expect(ask("sam", email)).rejects.toThrow("doesn't belong to an organization");
    await expect(ask("sam", "banned@home.test")).rejects.toThrow("can't be used");
    for (const email of ["", "sam", "a b@c.d"]) await expect(ask("sam", email)).rejects.toThrow();
  });

  it("can't take over an address that has an account, and doesn't say so", async () => {
    await ask("sam", "pat@example.com");
    expect(mail[0]).toMatchObject({ to: "pat@example.com" });
    expect(mail[0]!.text).not.toMatch(/\d{6}/);
    await expect(confirmPersonalCode(w.db, "sam", "", NOW)).rejects.toThrow("isn't right");
    expect((await managedOf(w.db, "sam"))!.personalEmail).toBeNull();
  });

  it("needs the code from that inbox, by the one who asked, with few tries", async () => {
    await ask("sam", "sam@home.test");
    const code = lastCode();
    await expect(confirmPersonalCode(w.db, "kim", code, NOW)).rejects.toThrow();
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++)
      await expect(confirmPersonalCode(w.db, "sam", wrong, NOW)).rejects.toThrow("isn't right");
    await expect(confirmPersonalCode(w.db, "sam", code, NOW)).rejects.toThrow("Get a new one");
    await ask("sam", "sam@home.test");
    await expect(confirmPersonalCode(w.db, "sam", lastCode(), NOW + 61 * 60_000)).rejects.toThrow(
      "Get a new one",
    );
    await confirmPersonalCode(w.db, "sam", lastCode(), NOW);
  });

  it("goes to whoever is first when two want the same one", async () => {
    await prepare("sam", "same@home.test");
    await prepare("kim", "same@home.test");
    await convert("sam");
    await expect(convert("kim")).rejects.toThrow("can't change now");
    expect(person("kim").email).toBe("kim@school.edu");
  });

  it("is limited each day", async () => {
    for (let i = 0; i < 5; i++) await ask("sam", `s${i}@home.test`);
    await expect(ask("sam", "s9@home.test")).rejects.toThrow("Try again tomorrow");
  });
});

describe("what the organization picked", () => {
  it("By request: waits for a yes from whoever may give it", async () => {
    s.rules("request");
    await expect(askToKeep(w.db, "sam", NOW)).rejects.toThrow("can't ask for this now");
    await removePeople(w.db, "admin", "school", ["sam"], NOW);
    expect(await step("sam")).toBe("ask");
    await askToKeep(w.db, "sam", NOW);
    expect(await step("sam")).toBe("waiting");
    const answer = (who: string, yes = true) => answerAsk(w.db, who, "school", "sam", yes);
    await expect(answer("teacher")).rejects.toThrow("can't answer");
    await expect(answer("kim")).rejects.toThrow("can't answer");
    await expect(answer("out")).rejects.toThrow("no organization here");
    s.rules("request", "instructors");
    await expect(answer("kim")).rejects.toThrow("can't answer");
    await answer("teacher", false);
    expect(await step("sam")).toBe("refused");
    await expect(convert("sam")).rejects.toThrow("can't change now");
    await askToKeep(w.db, "sam", NOW);
    await answer("teacher");
    expect(await step("sam")).toBe("age");
    // A yes stays, also when they turn it off later.
    s.rules("off");
    expect(await step("sam")).toBe("age");
  });

  it("nobody answers for themselves or for another organization", async () => {
    s.rules("request", "instructors");
    await setEndDate(w.db, "owner", "school", ["admin", "sam"], "2027-01-05", NOW);
    await askToKeep(w.db, "admin", NOW);
    await expect(answerAsk(w.db, "admin", "school", "admin", true)).rejects.toThrow("Someone else");
    const club = school(w, "club");
    club.join("out", "admin", "personal");
    await askToKeep(w.db, "sam", NOW);
    await expect(answerAsk(w.db, "out", "club", "sam", true)).rejects.toThrow("isn't there");
  });

  it("Off: can't become personal, and what was true when they left still counts", async () => {
    s.rules("off");
    await removePeople(w.db, "admin", "school", ["sam"], NOW);
    expect(await step("sam")).toBe("off");
    await expect(prepare("sam")).rejects.toThrow("can't become a personal one");
    expect(await mayCopyFrom(w.db, "sam")).toBeNull();
    s.rules("allowed");
    expect(await step("sam")).toBe("email");
    await removePeople(w.db, "admin", "school", ["kim"], NOW);
    s.rules("off");
    expect(await step("kim")).toBe("age");
    expect(await mayCopyFrom(w.db, "kim")).toBe("school");
  });

  it("only admins set it", async () => {
    const rules = {
      leaving: "off",
      leavingBy: "admins",
      memberTeams: true,
      usernameSignIn: false,
    } as const;
    for (const who of ["teacher", "sam", "out"])
      await expect(setOrgRules(w.db, who, "school", rules)).rejects.toThrow();
    await setOrgRules(w.db, "admin", "school", rules);
    expect(one("select leaving, member_teams from organization")).toEqual({
      leaving: "off",
      member_teams: 1,
    });
  });
});

describe("who ends someone's time", () => {
  it("is an admin of that organization, and only for its people", async () => {
    const club = school(w, "club");
    club.join("out", "admin", "personal");
    for (const who of ["teacher", "sam"])
      for (const run of [
        () => removePeople(w.db, who, "school", ["kim"], NOW),
        () => setEndDate(w.db, who, "school", ["kim"], "2027-06-30", NOW),
      ])
        await expect(run()).rejects.toThrow("admins");
    await expect(removePeople(w.db, "out", "school", ["kim"], NOW)).rejects.toThrow(
      "no organization",
    );
    await expect(removePeople(w.db, "out", "club", ["kim"], NOW)).rejects.toThrow("Pick people");
    await expect(removePeople(w.db, "admin", "school", ["owner"], NOW)).rejects.toThrow("owner");
    await expect(removePeople(w.db, "admin", "school", ["admin"], NOW)).rejects.toThrow("yourself");
    await expect(leaveOrganization(w.db, "owner", "school", NOW)).rejects.toThrow("needs an owner");
    expect(members()).toHaveLength(6);
  });

  it("can be a date for many at once, which counts after that day", async () => {
    for (const day of ["2026-12-23", "2027-02-30", "soon", "2060-01-01"])
      await expect(setEndDate(w.db, "admin", "school", ["sam"], day, NOW)).rejects.toThrow("Pick");
    await setEndDate(w.db, "admin", "school", ["sam", "kim"], "2026-12-31", NOW);
    session(w, "sam");
    await endDue({ db: w.db, now: Date.UTC(2026, 11, 31, 23) });
    expect(members()).toContain("sam");
    expect(await endDue({ db: w.db, now: Date.UTC(2027, 0, 1) })).toBe(2);
    expect(members()).not.toContain("sam");
    expect(w.all("select * from session")).toEqual([]);
  });

  it("closing the organization gives everyone the grace period", async () => {
    singleSignOn(w, "school");
    signsIn(w, "sam", "org-school");
    s.join("pat", "member", "personal");
    s.rules("request");
    await removePeople(w.db, "admin", "school", ["kim"], NOW);
    await askToKeep(w.db, "kim", NOW);
    await expect(closeOrganization(w.db, "admin", "school", NOW)).rejects.toThrow("Only an owner");
    await closeOrganization(w.db, "owner", "school", NOW);
    expect(w.all("select * from organization")).toEqual([]);
    expect(w.all("select * from account where provider_id = 'org-school'")).toEqual([]);
    // Nobody is left to answer.
    expect(await step("sam")).toBe("age");
    expect(await step("kim")).toBe("age");
    expect(await managedOf(w.db, "sam")).toMatchObject({
      organizationName: "school",
      leaving: true,
    });
    expect((await managedOf(w.db, "pat"))!.personalAt).not.toBeNull();
    expect((await planFor("sam")).features).toEqual(["academy.extra"]);
  });

  it("isn't a last owner's own account being deleted, which would leave nobody to run it", async () => {
    expect(await onlyOwnerOf(w.db, "owner")).toBe("school");
    expect(await onlyOwnerOf(w.db, "admin")).toBeNull();
    s.join("out", "owner");
    expect(await onlyOwnerOf(w.db, "owner")).toBeNull();
  });

  it("closing one that is off keeps it off", async () => {
    s.rules("off");
    await closeOrganization(w.db, "owner", "school", NOW);
    expect(await step("sam")).toBe("off");
  });
});

describe("the daily job", () => {
  const job = async (at: number, forget = async () => true) => {
    const world = { db: w.db, send, origin: "http://s.test", now: at, forget };
    return [await endDue(world), await deleteLeft(world), await mailManaged(world)];
  };

  it("emails before the end and three times after, then deletes", async () => {
    await setEndDate(w.db, "admin", "school", ["sam"], "2027-03-31", NOW);
    for (let day = 0; day < 250; day++) await job(NOW + day * DAY);
    expect(mail.map((m) => [m.to, m.subject])).toEqual([
      ["sam@school.edu", "Your time in school on Sprocket ends on March 31, 2027"],
      ...["June 30", "June 30", "June 30"].map((d) => [
        "sam@school.edu",
        `Your Sprocket account will be deleted on ${d}, 2027`,
      ]),
    ]);
    expect(w.all("select id from user where id = 'sam'")).toEqual([]);
    expect(w.all("select id from user where id = 'kim'")).toHaveLength(1);
  });

  it("deletes nothing without the emails, and a late one gives a week", async () => {
    await removePeople(w.db, "admin", "school", ["sam"], NOW);
    const late = NOW + 400 * DAY;
    const gone = () => !w.all("select id from user where id = 'sam'").length;
    await deleteLeft({ db: w.db, send, forget: async () => true, origin: "", now: late });
    expect(gone()).toBe(false);
    for (let day = 0; day < 9; day++) await job(late + day * DAY);
    expect(gone()).toBe(false);
    await job(late + 9 * DAY);
    expect(gone()).toBe(true);
  });

  it("keeps an account whose request nobody answered a while longer, and one the studio still has", async () => {
    s.rules("request");
    await removePeople(w.db, "admin", "school", ["sam"], NOW);
    await askToKeep(w.db, "sam", NOW);
    const there = () => w.all("select id from user where id = 'sam'").length;
    for (let day = 0; day < 119; day++) await job(NOW + day * DAY);
    expect(there()).toBe(1);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await job(NOW + 121 * DAY, async () => false);
    expect(there()).toBe(1);
    await job(NOW + 122 * DAY);
    expect(there()).toBe(0);
    vi.restoreAllMocks();
  });

  it("sends a part each day, and forgets a personal account's row at the end", async () => {
    await removePeople(w.db, "admin", "school", ["sam", "kim"], NOW);
    expect(MAILS_A_DAY).toBeLessThan(95);
    s.join("pat", "member", "personal");
    await leaveOrganization(w.db, "pat", "school", NOW);
    expect(await forgetLeft({ db: w.db, now: NOW + 89 * DAY })).toBe(0);
    expect(await forgetLeft({ db: w.db, now: NOW + 91 * DAY })).toBe(1);
    expect(await managedOf(w.db, "sam")).not.toBeNull();
  });
});

describe("links to what someone shared", () => {
  it("stop while they're a member, and come back when the account is theirs", async () => {
    const paused = new Set<string>();
    let down = false;
    const pause = async (id: string, on: boolean) => {
      if (down) return false;
      if (on) paused.add(id);
      else paused.delete(id);
      return true;
    };
    s.join("pat", "member", "personal");
    await syncShares(w.db, "pat", pause);
    expect([...paused]).toEqual(["pat"]);
    await leaveOrganization(w.db, "pat", "school", NOW);
    down = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    await syncShares(w.db, "pat", pause);
    vi.restoreAllMocks();
    expect([...paused]).toEqual(["pat"]);
    down = false;
    await syncSomeShares(w.db, pause, 200);
    expect(paused.has("pat")).toBe(false);
    // An instructor may share.
    expect(paused.has("teacher")).toBe(false);
  });
});
