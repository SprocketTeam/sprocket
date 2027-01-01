import { isNotFound } from "@tanstack/react-router";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  addStaff,
  removeStaff,
  setStaff,
  staffAccess,
  staffEmailsFor,
  staffList,
} from "../src/lib/server/staffAccess.ts";
import { staffOverview } from "../src/lib/server/staffOverview.ts";
import { staffPages } from "../src/lib/dashboard/places.ts";
import { needOf } from "../src/lib/staff/actions.ts";
import { may, readRole, type StaffNeed, type StaffRole } from "../src/lib/staff/permissions.ts";
import { NOW, world, type World } from "./people.ts";

const now = vi.hoisted(() => ({
  world: null as World | null,
  user: null as { id: string; email: string; emailVerified: boolean } | null,
  env: "boss@example.com, Second@example.com",
}));

vi.mock("void/db", async (original) => {
  const real = await original<typeof import("void/db")>();
  return Object.defineProperty({ ...real }, "db", { get: () => now.world!.db });
});
vi.mock("void/env", () => ({
  env: {
    get STAFF_EMAILS() {
      return now.env;
    },
  },
}));
// Runs a server function's own code here, after its validator.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let read = (data: unknown) => data;
    const built = {
      validator: (next: typeof read) => {
        read = next;
        return built;
      },
      handler:
        (run: (asked: { data: unknown }) => unknown) =>
        async ({ data }: { data?: unknown } = {}) =>
          run({ data: read(data) }),
    };
    return built;
  },
}));
vi.mock("../src/lib/server/page.ts", () => ({
  getRequest: () => new Request("http://localhost:3000/"),
  originOf: () => "http://localhost:3000",
  keepPrivate: () => {},
}));
vi.mock("../src/lib/server/session.ts", () => ({
  sessionOf: async () => now.user && { user: now.user },
}));
vi.mock("../src/lib/server/auth.ts", () => ({
  auth: () => ({ api: { reviewBans: async () => ({ owners: [{}], active: [] }) } }),
}));
vi.mock("../src/lib/server/bansSession.ts", () => ({ orProblem: async () => ({ problem: "x" }) }));
vi.mock("../src/lib/server/waitlist.ts", () => ({ inviteWaiting: async () => 0 }));
vi.mock("../src/lib/server/studio.ts", () => ({
  askStudio: async () => null,
  fromStudio: async () => null,
}));
vi.mock("../src/lib/server/sharedProjects.ts", () => ({ askShared: async () => [] }));
vi.mock("../src/lib/comments/live.ts", () => ({ site: {} }));
vi.stubGlobal("fetch", async () => Response.json({}, { status: 500 }));

const WAY_IN = ["boss@example.com", "second@example.com"];
const person = (id: string) => ({ id, email: `${id}@example.com`, emailVerified: true });

let w: World;
beforeEach(async () => {
  w = await world("boss", "second", "helper", "pat", "teen");
  w.age("teen", "teen");
  now.world = w;
  now.user = null;
});

const row = (id: string, role: StaffRole) => w.staff(id, role);
const access = (id: string) => staffAccess(w.db, person(id), WAY_IN);

describe("who is staff", () => {
  it("is everyone in the setting while nobody in the table is elevated", async () => {
    expect(await access("boss")).toEqual({ role: "elevated" });
    expect(await access("pat")).toBeNull();
    // The address isn't theirs until it's verified.
    expect(await staffAccess(w.db, { ...person("boss"), emailVerified: false }, WAY_IN)).toBeNull();
    row("helper", "admin");
    expect(await access("boss")).toEqual({ role: "elevated" });
    expect(await access("helper")).toEqual({ role: "admin" });
  });

  it("is only the table once someone in it is elevated", async () => {
    row("pat", "elevated");
    expect(await access("pat")).toEqual({ role: "elevated" });
    expect(await access("boss")).toBeNull();
    // They delete their account, so the setting lets someone in again.
    w.run("delete from user where id = 'pat'");
    expect(await access("boss")).toEqual({ role: "elevated" });
  });

  it("keeps everyone from the setting as elevated with the first change", async () => {
    await addStaff(w.db, person("boss"), WAY_IN, "@Helper", "support", NOW);
    expect((await staffList(w.db, WAY_IN)).map(({ userId, role }) => [userId, role])).toEqual([
      ["boss", "elevated"],
      ["second", "elevated"],
      ["helper", "support"],
    ]);
    // The setting doesn't bring someone back.
    await removeStaff(w.db, person("boss"), WAY_IN, "second", NOW);
    expect(await access("second")).toBeNull();
  });

  it("is only people in the Sprocket Team organization", async () => {
    row("pat", "elevated");
    await addStaff(w.db, person("pat"), WAY_IN, "helper", "admin", NOW);
    const roles = () =>
      w.all("select user_id, role from member where organization_id = 'sprocket-team' order by 1");
    expect(roles()).toEqual([
      { user_id: "helper", role: "instructor" },
      { user_id: "pat", role: "instructor" },
    ]);
    await setStaff(w.db, person("pat"), WAY_IN, { userId: "helper", role: "elevated" }, NOW);
    expect(roles()[0]).toEqual({ user_id: "helper", role: "owner" });
    // Leaving ends it, and coming back from an invitation doesn't bring it back.
    w.run("delete from member where user_id = 'helper'");
    expect(await access("helper")).toBeNull();
    expect(w.all("select * from staff_member where user_id = 'helper'")).toEqual([]);
    w.join("sprocket-team", "helper", "owner");
    expect(await access("helper")).toBeNull();
    expect(await staffList(w.db, WAY_IN)).toHaveLength(1);
    // A membership somewhere else doesn't count.
    w.organization("club");
    w.join("club", "second", "owner");
    w.run(
      "insert into staff_member (user_id, member_id, role, created_at) values ('second', 'club:second', 'elevated', 1)",
    );
    expect(await access("second")).toBeNull();
    await removeStaff(w.db, person("pat"), WAY_IN, "helper", NOW);
    expect(roles().map(({ user_id }) => user_id)).toEqual(["pat"]);
  });

  it("has a way in again after the organization is deleted", async () => {
    row("pat", "elevated");
    w.run("delete from organization where id = 'sprocket-team'");
    expect(await access("pat")).toBeNull();
    expect(await access("boss")).toEqual({ role: "elevated" });
    w.organization("other");
    w.run("update organization set slug = 'sprocket-team'");
    await addStaff(w.db, person("boss"), WAY_IN, "pat", "support", NOW);
    expect(await access("pat")).toEqual({ role: "support" });
    expect(w.all("select slug from organization where staff_team = 1")).toEqual([
      { slug: expect.stringMatching(/^sprocket-team-\w{8}$/) },
    ]);
  });

  it("lists the setting's people before there's a table", async () => {
    expect((await staffList(w.db, WAY_IN)).map(({ userId }) => userId)).toEqual(["boss", "second"]);
  });
});

describe("changing staff", () => {
  const set = (me: string, userId: string, role: StaffRole) =>
    setStaff(w.db, person(me), WAY_IN, { userId, role }, NOW);

  it("is only for elevated ones, and anyone else hears that there's nothing", async () => {
    row("pat", "elevated");
    row("helper", "admin");
    for (const me of ["helper", "boss", "teen"]) {
      const nothing = { status: 404 };
      await expect(set(me, me, "elevated")).rejects.toMatchObject(nothing);
      await expect(addStaff(w.db, person(me), WAY_IN, me, "admin")).rejects.toMatchObject(nothing);
      await expect(removeStaff(w.db, person(me), WAY_IN, "pat")).rejects.toMatchObject(nothing);
    }
    await set("pat", "helper", "support");
    expect(await access("helper")).toEqual({ role: "support" });
  });

  it("can't take away the last elevated one, also when two go at once", async () => {
    row("pat", "elevated");
    await expect(set("pat", "pat", "admin")).rejects.toThrow("only elevated admin");
    await expect(removeStaff(w.db, person("pat"), WAY_IN, "pat")).rejects.toThrow(
      "only elevated admin",
    );
    row("helper", "elevated");
    const both = await Promise.allSettled([
      set("pat", "helper", "support"),
      set("helper", "pat", "support"),
    ]);
    expect(both.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(w.all("select user_id from staff_member where role = 'elevated'")).toHaveLength(1);
  });

  it("takes only adults with a verified email", async () => {
    const add = (name: string) => addStaff(w.db, person("boss"), WAY_IN, name, "support", NOW);
    await expect(add("teen")).rejects.toThrow("18 or older");
    await expect(add("nobody")).rejects.toThrow("Nobody has");
    w.run("update user set email_verified = 0 where id = 'pat'");
    await expect(add("pat")).rejects.toThrow("verify");
    expect(w.all("select * from staff_member")).toEqual([]);
  });

  it("gives only roles that there are", async () => {
    expect(readRole("admin")).toBe("admin");
    expect(readRole("owner")).toBeNull();
    row("pat", "elevated");
    row("helper", "support");
    now.user = person("pat");
    const asked = { do: "set", userId: "helper", role: "owner" } as never;
    await expect(team.changeStaff({ data: asked })).rejects.toThrow("Pick a role");
    expect(await access("helper")).toEqual({ role: "support" });
  });
});

it("emails go only to who may act on them", async () => {
  row("pat", "elevated");
  row("helper", "admin");
  row("second", "support");
  const [helper, pat, second] = ["helper", "pat", "second"].map((id) => `${id}@example.com`);
  const emails = async (need: StaffNeed) => (await staffEmailsFor(w.db, WAY_IN, need)).toSorted();
  expect(await emails("extensions")).toEqual([helper, pat]);
  expect(await emails("reports")).toEqual([helper, pat, second]);
  expect(await emails("elevated")).toEqual([pat]);
});

it("the staff dashboard shows only pages that someone may open", () => {
  const pages = (role: StaffRole) => staffPages({ role }).map(({ label }) => label);
  expect(pages("support")).toEqual(["Overview", "Reports", "Users"]);
  expect(pages("admin")).toEqual(["Overview", "Reports", "Users", "News", "Extension Store"]);
  expect(pages("elevated")).toEqual(expect.arrayContaining(["Orgs", "Explore", "Staff"]));
});

it("the overview has only the numbers that someone may see", async () => {
  w.organization("club", "pending");
  w.ban("teen");
  const see = (role: StaffRole) => staffOverview(w.db, { role }, NOW);
  expect(await see("support")).toMatchObject({
    comments: 0,
    extensions: null,
    organizations: null,
    users: { all: 5, banned: 1 },
  });
  expect(await see("admin")).toMatchObject({ extensions: 0, organizations: null });
  expect(await see("elevated")).toMatchObject({ extensions: 0, organizations: 1 });
});

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

const reports = await import("../src/lib/reports/staff.ts");
const reviews = await import("../src/lib/reports/reviewText.ts");
const news = await import("../src/lib/news/managePosts.ts");
const picks = await import("../src/lib/explore/managePicks.ts");
const extensions = await import("../src/lib/extensions/submissions.ts");
const organizations = await import("../src/lib/staff/organizations.ts");
const team = await import("../src/lib/staff/team.ts");

const overview = await import("../src/lib/staff/overview.ts");

it("the overview isn't there for anyone who isn't staff", async () => {
  row("pat", "elevated");
  for (const user of [null, person("teen"), person("boss")]) {
    now.user = user;
    await expect(overview.loadOverview()).rejects.toSatisfy(isNotFound);
  }
  row("helper", "support");
  now.user = person("helper");
  expect(await overview.loadOverview()).toMatchObject({ extensions: null });
});

const post = { title: "Hi", slug: "hi", summary: "Hi", body: "Hi" };
const act = (action: string) => () => reports.act({ data: form({ action, id: "x" }) });

/** Everything that staff load or do, and what each one needs. */
const EVERYTHING: [name: string, run: () => Promise<unknown>, need: StaffNeed][] = [
  ["reports", () => reports.loadReports(), "reports"],
  ["text reviews", () => reviews.loadTextReviews(), "reports"],
  [
    "a text review's answer",
    () => reviews.answerTextReview({ data: { id: "x", approved: true } }),
    "reports",
  ],
  ["users", () => reports.loadUsers({ data: {} }), "users"],
  ["one user", () => reports.loadUser({ data: "pat" }), "users"],
  ...["week", "ban", "lift", "parent-email"].map(
    (action) => [action, act(action), "bans"] as [string, () => Promise<unknown>, StaffNeed],
  ),
  ...[
    "remove-comment",
    "keep-comment",
    "dismiss-profile",
    "username",
    "remove",
    "dismiss",
    "restore",
  ].map(
    (action) => [action, act(action), "reports"] as [string, () => Promise<unknown>, StaffNeed],
  ),
  ...["close-sign-ups", "open-sign-ups", "something else"].map(
    (action) => [action, act(action), "elevated"] as [string, () => Promise<unknown>, StaffNeed],
  ),
  ["posts", () => news.loadPosts(), "news"],
  ["a new post", () => news.checkStaff(), "news"],
  ["saving a post", () => news.savePostNow({ data: { form: post, publish: false } }), "news"],
  ["unpublishing a post", () => news.unpublishPostNow({ data: { id: "x", version: 1 } }), "news"],
  ["deleting a post", () => news.deletePostNow({ data: { id: "x", version: 1 } }), "news"],
  ["extensions", () => extensions.loadStaffSubmissions({ data: {} }), "extensions"],
  [
    "an extension's answer",
    () => extensions.answer({ data: { id: "x", approved: true, answer: "" } }),
    "extensions",
  ],
  ["Explore's projects", () => picks.loadPicks(), "elevated"],
  ["removing from Explore", () => picks.removePickedProject({ data: { id: "x" } }), "elevated"],
  [
    "adding to Explore",
    () =>
      picks.savePickedProject({
        data: { form: { link: "", shelf: "game", summary: "", featured: false } },
      }),
    "elevated",
  ],
  ["organizations", () => organizations.loadOrganizations({ data: {} }), "elevated"],
  [
    "an organization's review",
    () => organizations.decideOrganization({ data: form({ id: "x", action: "suspend" }) }),
    "elevated",
  ],
  ["staff", () => team.loadStaff(), "elevated"],
  ["changing staff", () => team.changeStaff({ data: { do: "remove", userId: "x" } }), "elevated"],
];

describe.each(EVERYTHING)("%s", (_, run, need) => {
  const missing = () =>
    run().then(
      () => false,
      (error: unknown) => isNotFound(error),
    );

  const ROLES: StaffRole[] = ["support", "admin"];

  it("isn't there for anyone whose role doesn't have it", async () => {
    row("pat", "elevated");
    const without = ROLES.filter((role) => !may({ role }, need));
    ["helper", "second"].slice(0, without.length).forEach((id, i) => row(id, without[i]!));
    for (const user of [
      null,
      person("teen"),
      person("boss"),
      ...["helper", "second"].map(person),
    ].slice(0, 3 + without.length)) {
      now.user = user;
      expect(await missing(), user?.id).toBe(true);
    }
  });

  it("is there for each role that has it", async () => {
    row("pat", "elevated");
    row("helper", "admin");
    row("second", "support");
    for (const [id, role] of [
      ["pat", "elevated"],
      ["helper", "admin"],
      ["second", "support"],
    ] as const) {
      if (!may({ role }, need)) continue;
      now.user = person(id);
      expect(await missing(), id).toBe(false);
    }
  });
});

it("every form's action has its need, and an unknown one is only for elevated ones", () => {
  expect(needOf("constructor")).toBe("elevated");
  expect(needOf(undefined)).toBe("elevated");
  expect(may({ role: "admin" }, needOf("ban"))).toBe(true);
  expect(may({ role: "support" }, needOf("ban"))).toBe(false);
});

it("which organization someone is in is only for elevated ones", async () => {
  w.organization("school");
  w.join("school", "teen");
  w.run(
    "insert into managed_account (user_id, organization_id, organization_name, origin, created_at) values ('teen', 'school', 'school', 'organization', 1)",
  );
  row("pat", "elevated");
  row("helper", "support");
  now.user = person("helper");
  const one = await reports.loadUser({ data: "teen" });
  expect([one.organization, one.organizations]).toEqual([null, []]);
  const all = await reports.loadUsers({ data: { view: "managed" } });
  // The view itself would say it too.
  expect([all.asked.view, all.people.length, all.signUps]).toEqual(["all", 5, null]);
  expect(all.people.every(({ organization }) => organization === null)).toBe(true);
  now.user = person("pat");
  expect((await reports.loadUser({ data: "teen" })).organization).toBe("school");
  expect((await reports.loadUsers({ data: { view: "managed" } })).people).toHaveLength(1);
});
