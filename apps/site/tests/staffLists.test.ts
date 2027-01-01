import { expect, test } from "vite-plus/test";
import {
  bansPage,
  organizationsPage,
  staffUser,
  submissionsPage,
  usersPage,
} from "../src/lib/server/staffLists.ts";
import { submitExtension } from "../src/lib/server/extensionSubmissions.ts";
import { ORG_VIEWS, PAGE_SIZE, readList, USER_VIEWS } from "../src/lib/staff/views.ts";
import { NOW, world, type World } from "./people.ts";

const all = { view: "all", text: "", page: 1 } as const;

const names = (found: Awaited<ReturnType<typeof usersPage>>) =>
  found.people.map(({ username }) => username);

function guard(w: World, child: string, email: string) {
  w.age(child, "child");
  w.run("update user set email = ? where id = ?", `${child}@child.invalid`, child);
  w.run(
    "insert into guardian (id, user_id, email, token_hash, notice_version, agreed_at) values (?, ?, ?, ?, 'x', 1)",
    child,
    child,
    email,
    child,
  );
}

test("a page has only its own part of thousands of accounts, newest first", async () => {
  const w = await world();
  const add = w.sqlite.prepare(
    "insert into user (id, name, email, email_verified, handle, age_group, created_at, updated_at) values (?, '', ?, 1, ?, 'adult', ?, 1)",
  );
  w.sqlite.exec("begin");
  for (let n = 0; n < 3000; n++) add.run(`id${n}`, `p${n}@example.com`, `person_${n}`, n);
  w.sqlite.exec("commit");
  const first = await usersPage(w.db, all, NOW);
  expect([first.total, first.people.length]).toEqual([3000, PAGE_SIZE]);
  expect(names(first)[0]).toBe("person_2999");
  expect(names(await usersPage(w.db, { ...all, page: 60 }, NOW)).at(-1)).toBe("person_0");
  expect(names(await usersPage(w.db, { ...all, text: "@Person_2999" }, NOW))).toEqual([
    "person_2999",
  ]);
  expect((await usersPage(w.db, { ...all, page: 61 }, NOW)).people).toEqual([]);
});

test("search finds a username, an email, or a child's parent, and takes no patterns", async () => {
  const w = await world("ana", "ben", "kid");
  guard(w, "kid", "ana@example.com");
  const find = async (text: string) =>
    names(await usersPage(w.db, { ...all, text }, NOW)).toSorted((a, b) =>
      (a ?? "").localeCompare(b ?? ""),
    );
  expect(await find("ben@")).toEqual(["ben"]);
  expect(await find("ana@example.com")).toEqual(["ana", "kid"]);
  for (const text of ["%", "_", "child.invalid", "\\"]) expect(await find(text), text).toEqual([]);
});

test("each view has its own people, with the children of parents and their emails", async () => {
  const w = await world("ana", "ben", "kid", "tia", "sam");
  guard(w, "kid", "ana@example.com");
  w.age("tia", "teen");
  w.age("sam", null);
  w.run(
    "insert into managed_account (user_id, organization_name, origin, created_at) values ('sam', 'School', 'organization', 1)",
  );
  w.ban("ben");
  const view = async (view: "adults" | "teens" | "children" | "parents" | "managed") =>
    (await usersPage(w.db, { ...all, view }, NOW)).people;
  expect((await view("adults")).map(({ id }) => id)).toEqual(["ana", "ben"]);
  expect(await view("teens")).toMatchObject([{ id: "tia" }]);
  expect(await view("children")).toMatchObject([
    { id: "kid", email: null, parent: "ana@example.com" },
  ]);
  expect(await view("parents")).toMatchObject([
    { id: "ana", children: [{ id: "kid", username: "kid" }] },
  ]);
  expect(await view("managed")).toMatchObject([{ id: "sam", organization: "School" }]);
  expect((await view("adults")).find(({ id }) => id === "ben")?.ban).toBe("account");

  // Nobody becomes a parent with an address that they didn't show is theirs.
  w.run("update user set email_verified = 0 where id = 'ana'");
  expect(await view("parents")).toEqual([]);
  expect((await staffUser(w.db, "ana", NOW))?.children).toEqual([]);
});

test("only bans that count now are listed, also after the account is gone", async () => {
  const w = await world("ana", "ben", "cy", "dan");
  w.ban("ana");
  w.ban("ben", "sharing", NOW + 1000);
  w.ban("cy", "sharing", NOW - 1000);
  w.ban("dan", "account", null, NOW - 1000);
  w.run("delete from user where id = 'ana'");
  const { total, bans } = await bansPage(w.db, { text: "", page: 1 }, NOW);
  expect(total).toBe(2);
  expect(bans).toMatchObject([
    { username: "ana", kind: "account", deleted: true },
    { username: "ben", kind: "sharing", deleted: false, until: NOW + 1000 },
  ]);
  expect((await bansPage(w.db, { text: "ben", page: 1 }, NOW)).total).toBe(1);
  // One account has the ones that ended too.
  expect((await staffUser(w.db, "cy", NOW))?.bans).toMatchObject([{ active: false }]);
  expect(await staffUser(w.db, "ana", NOW)).toBeNull();
});

test("organizations wait at the top, and are found by their owner", async () => {
  const w = await world("ana", "ben");
  w.organization("school");
  w.organization("club", "pending");
  w.join("school", "ana", "owner");
  w.join("school", "ben");
  const found = await organizationsPage(w.db, all);
  expect(found.total).toBe(2);
  expect(found.organizations).toMatchObject([
    { id: "club", status: "pending", members: 0, owners: [] },
    { id: "school", members: 2, owners: [{ name: "ana", email: "ana@example.com" }] },
  ]);
  const ids = async (asked: Partial<Parameters<typeof organizationsPage>[1]>) =>
    (await organizationsPage(w.db, { ...all, ...asked })).organizations.map(({ id }) => id);
  expect(await ids({ text: "ana@example" })).toEqual(["school"]);
  // Only owners, so a member's address doesn't lead to their school.
  expect(await ids({ text: "ben@example" })).toEqual([]);
  expect(await ids({ view: "suspended" })).toEqual([]);
});

test("submissions are found by name and by who sent them", async () => {
  const w = await world("ana");
  const fields = {
    name: "Dice",
    url: "https://example.org/dice.ts",
    repository: "https://github.com/ana/dice",
    notes: "Rolls dice.",
  };
  await submitExtension(w.db, "ana", fields);
  const find = async (text: string, view: "waiting" | "approved" = "waiting") =>
    (await submissionsPage(w.db, { view, text, page: 1 })).total;
  expect([await find("dice"), await find("ana"), await find("cards")]).toEqual([1, 1, 0]);
  expect(await find("dice", "approved")).toBe(0);
});

test("an address with something else in it shows the first view and page", () => {
  const first = { view: "all", text: "", page: 1 };
  for (const given of [null, "x", { view: "nobody", page: "-1", query: {} }, { page: "1.5" }])
    expect(readList(USER_VIEWS, given)).toEqual(first);
  expect(readList(ORG_VIEWS, { view: "pending", query: 42, page: "3" })).toEqual({
    view: "pending",
    text: "42",
    page: 3,
  });
});
