import { addPerson, database } from "./database.ts";

export const NOW = Date.UTC(2026, 11, 24, 12);
export const MINUTE = 60_000;

/** A database with people in it, and the things that change what they may do. */
export async function world(...people: string[]) {
  const { db, sqlite } = await database();
  for (const id of people) addPerson(sqlite, id);
  const run = (sql: string, ...values: (string | number | null)[]) =>
    sqlite.prepare(sql).run(...values);
  let next = 0;
  return {
    db,
    sqlite,
    run,
    all: (sql: string) =>
      sqlite
        .prepare(sql)
        .all()
        .map((row) => ({ ...row })),
    age: (id: string, group: string | null) =>
      run("update user set age_group = ? where id = ?", group, id),
    show: (id: string, shown: boolean | null) =>
      run("update user set profile = ? where id = ?", JSON.stringify({ shown }), id),
    ban: (
      id: string,
      kind = "account",
      until: number | null = null,
      liftedAt: number | null = null,
    ) =>
      run(
        "insert into ban (id, user_id, username, kind, reason, created_at, until, lifted_at) values (?, ?, ?, ?, 'x', 1, ?, ?)",
        `ban${next++}`,
        id,
        id,
        kind,
        until,
        liftedAt,
      ),
    organization: (id: string, status = "approved", offlineAllowed = true) =>
      run(
        "insert into organization (id, name, slug, status, offline_allowed, created_at) values (?, ?, ?, ?, ?, 1)",
        id,
        id,
        id,
        status,
        Number(offlineAllowed),
      ),
    join: (org: string, id: string, role = "member") =>
      run(
        "insert into member (id, organization_id, user_id, role, created_at) values (?, ?, ?, ?, 1)",
        `${org}:${id}`,
        org,
        id,
        role,
      ),
    /** In the Sprocket Team organization, with a role. */
    staff: (id: string, role = "support") => {
      run(
        "insert or ignore into organization (id, name, slug, status, staff_team, created_at) values ('sprocket-team', 'Sprocket Team', 'sprocket-team', 'approved', 1, 1)",
      );
      run(
        "insert into member (id, organization_id, user_id, role, created_at) values (?, 'sprocket-team', ?, 'instructor', 1)",
        `staff:${id}`,
        id,
      );
      run(
        "insert into staff_member (user_id, member_id, role, created_at) values (?, ?, ?, 1)",
        id,
        `staff:${id}`,
        role,
      );
    },
    follow: (a: string, b: string, at = 1) => run("insert into follow values (?, ?, ?)", a, b, at),
    block: (a: string, b: string) => run("insert into block values (?, ?, 1)", a, b),
    here: (id: string, at = NOW, offline = false) =>
      run("insert or replace into presence values (?, ?, ?)", id, at, Number(offline)),
  };
}

export type World = Awaited<ReturnType<typeof world>>;

/** Each way that someone takes no part, or can't be seen. */
export const OUT: Record<string, (w: World, id: string) => void> = {
  "a child": (w, id) => w.age(id, "child"),
  "an organization's member": (w, id) => {
    w.organization("school");
    w.join("school", id);
  },
  "someone banned": (w, id) => w.ban(id),
};
