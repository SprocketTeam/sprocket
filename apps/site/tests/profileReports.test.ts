import { beforeEach, expect, test, vi } from "vite-plus/test";
import { COMMENT_LIMITS } from "../src/lib/comments/comments.ts";
import {
  dismissProfile,
  hasReported,
  reportedProfiles,
  reportProfile,
  sentReports,
} from "../src/lib/server/profileReports.ts";
import { profileMail, type ProfileAlert } from "../src/lib/server/staffAlert.ts";
import { NOW, OUT, world, type World } from "./people.ts";

let w: World;
let told: ProfileAlert[];
let tellStaff: (alert: ProfileAlert) => Promise<unknown>;
const report = (by: string, username: string, reason: unknown = "bullying", now = NOW) =>
  reportProfile({ db: w.db, tellStaff, now }, by, username, reason);
const rows = () => w.all("select * from profile_report order by reporter_id");
const says = (id: string, profile: object, name = "") =>
  w.run("update user set profile = ?, name = ? where id = ?", JSON.stringify(profile), name, id);

beforeEach(async () => {
  w = await world("ana", "ben", "cat", "dan");
  told = [];
  tellStaff = async (alert) => void told.push(alert);
});

test("staff see who it's about, why, and what the profile said then", async () => {
  says("ana", { bio: "Rude bio", named: true }, "Ana Smith");
  expect(await report("ben", "ana", "language")).toBeUndefined();
  expect(await report("cat", "ana", "username", NOW + 1)).toBeUndefined();
  expect(await reportedProfiles(w.db)).toEqual([
    {
      userId: "ana",
      username: "ana",
      name: "Ana Smith",
      bio: "Rude bio",
      reports: [
        { reason: "username", at: NOW + 1, said: null },
        { reason: "language", at: NOW, said: null },
      ],
    },
  ]);
  says("ana", { bio: "Nice bio" });
  const [found] = await reportedProfiles(w.db);
  expect(found).toMatchObject({ name: "", bio: "Nice bio" });
  expect(found!.reports[0]!.said).toEqual({ username: "ana", name: "Ana Smith", bio: "Rude bio" });
});

test("a name or bio that nobody sees isn't copied", async () => {
  says("ana", { bio: "Hidden" }, "Ana Smith");
  w.age("ana", "teen");
  w.run(`update user set profile = '{"bio":"Hidden","shown":true}' where id = 'ana'`);
  await report("ben", "ana");
  expect(rows()).toMatchObject([{ name: "", bio: "" }]);
});

test("a second report by the same person adds nothing, until staff dismiss the first", async () => {
  await report("ben", "ana", "language");
  expect(await report("ben", "ana", "danger")).toBeUndefined();
  expect(rows()).toMatchObject([{ reporter_id: "ben", reason: "language" }]);
  expect(told).toHaveLength(1);
  expect(await hasReported(w.db, "ben", "ana")).toBe(true);
  expect(await hasReported(w.db, "ana", "ben")).toBe(false);

  await report("ben", "cat");
  await dismissProfile(w.db, "ana");
  expect(rows()).toMatchObject([{ user_id: "cat" }]);
  await report("ben", "ana", "danger");
  expect(rows()).toHaveLength(2);
});

test("nobody reports their own profile, or one they can't see", async () => {
  expect(await report("ana", "ana")).toBeTruthy();
  expect(await report("ana", "nobody")).toBeTruthy();
  w.show("ben", false);
  expect(await report("ana", "ben")).toBeTruthy();
  w.block("cat", "ana");
  expect(await report("ana", "cat")).toBeTruthy();
  for (const reason of ["copied", "nope", null])
    expect(await report("ana", "dan", reason)).toBe("Pick a reason.");
  expect(rows()).toEqual([]);
  expect(told).toEqual([]);
});

test("someone they blocked can still be reported", async () => {
  w.block("ana", "ben");
  expect(await report("ana", "ben")).toBeUndefined();
  expect(rows()).toHaveLength(1);
});

for (const [who, make] of Object.entries(OUT))
  test(`${who} can't report a profile`, async () => {
    make(w, "ben");
    expect(await report("ben", "ana")).toBeTruthy();
    expect(rows()).toEqual([]);
  });

test("the day's limit is the one that comment reports have", async () => {
  w.run("insert into ai_day values ('2026-12-24:report:ben', ?)", COMMENT_LIMITS.reportsPerDay - 1);
  expect(await report("ben", "ana")).toBeUndefined();
  expect(await report("ben", "cat")).toMatch(/tomorrow/);
  expect(rows()).toHaveLength(1);
  expect(await report("ben", "cat", "bullying", NOW + 24 * 60 * 60 * 1000)).toBeUndefined();
});

test("any number of reports leaves the profile up", async () => {
  for (const by of ["ben", "cat", "dan"]) await report(by, "ana", "danger");
  expect(w.all("select profile from user where id = 'ana'")).toEqual([{ profile: null }]);
  w.run("delete from profile_report where reporter_id = 'ben'");
  expect(await report("ben", "ana", "danger")).toBeUndefined();
});

test("staff hear about the first report and the first severe one, without whose it is", async () => {
  await report("ben", "ana", "other");
  await report("cat", "ana", "language");
  await report("dan", "ana", "danger");
  expect(told).toEqual([
    { level: "new", reason: "other" },
    { level: "severe", reason: "danger" },
  ]);
  expect(profileMail(told[0]!, "https://x.test").text).toContain(
    "https://x.test/dashboard/staff/reports",
  );
  vi.spyOn(console, "error").mockImplementationOnce(() => {});
  tellStaff = () => Promise.reject(new Error("No mail today."));
  expect(await report("ben", "cat")).toBeUndefined();
  expect(rows()).toHaveLength(4);
});

test("small reports send ten emails a day, and severe ones still go out", async () => {
  w.run("insert into ai_day values ('2026-12-24:profile-alerts', 10)");
  await report("ben", "ana", "other");
  expect(told).toEqual([]);
  await report("ben", "cat", "danger");
  expect(told).toEqual([{ level: "severe", reason: "danger" }]);
});

test("reports go with either account, and only the sender downloads them", async () => {
  await report("ben", "ana");
  await report("ana", "cat");
  await report("cat", "dan");
  expect(await sentReports(w.db, "ben")).toMatchObject([{ username: "ana", reason: "bullying" }]);
  expect(await sentReports(w.db, "dan")).toEqual([]);
  w.run("delete from user where id = 'ana'");
  expect(rows()).toMatchObject([{ user_id: "dan", reporter_id: "cat" }]);
});
