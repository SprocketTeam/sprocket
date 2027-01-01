import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vite-plus/test";

const folder = new URL("../db/migrations/", import.meta.url);
const files = readdirSync(folder)
  .filter((file) => file.endsWith(".sql"))
  .sort();
const at = files.findIndex((file) => file.startsWith("20270101062558"));

/** Staff from before: an elevated one and a supporter, and an organization with Sprocket Team's address. */
function migrated(status: string) {
  const db = new DatabaseSync(":memory:");
  const apply = (file: string) => db.exec(readFileSync(new URL(file, folder), "utf8"));
  files.slice(0, at).forEach(apply);
  for (const id of ["boss", "pat"])
    db.exec(
      `insert into user (id, name, email, email_verified, created_at, updated_at) values ('${id}', '', '${id}@example.com', 1, 1, 1)`,
    );
  db.exec(`insert into staff_member (user_id, role, created_at) values ('boss', 'elevated', 1), ('pat', 'support', 1);
    insert into organization (id, name, slug, status, created_at) values ('first', 'Sprocket Team', 'sprocket-team', '${status}', 1);
    insert into member (id, organization_id, user_id, role, created_at) values ('m', 'first', 'boss', 'owner', 1)`);
  apply(files[at]!);
  const all = (sql: string) =>
    db
      .prepare(sql)
      .all()
      .map((row) => ({ ...row }));
  const staff = all(
    "select s.user_id as who, s.role, m.role as org_role, o.id as org from staff_member s join member m on m.id = s.member_id and m.user_id = s.user_id join organization o on o.id = m.organization_id and o.staff_team = 1 order by 1",
  );
  return { db, all, staff };
}

test("staff join the Sprocket Team organization that's there, with their roles", () => {
  const { db, all, staff } = migrated("approved");
  expect(staff).toEqual([
    { who: "boss", role: "elevated", org_role: "owner", org: "first" },
    { who: "pat", role: "support", org_role: "instructor", org: "first" },
  ]);
  expect(all("select id from member")).toHaveLength(2);
  db.exec("delete from member where user_id = 'pat'");
  expect(all("select user_id from staff_member")).toEqual([{ user_id: "boss" }]);
});

test("an organization that staff didn't approve never becomes the staff one", () => {
  const { all, staff } = migrated("pending");
  expect(staff.map(({ who, org }) => [who, org])).toEqual([
    ["boss", "sprocket-team"],
    ["pat", "sprocket-team"],
  ]);
  expect(all("select id from organization where staff_team = 1")).toEqual([
    { id: "sprocket-team" },
  ]);
});
