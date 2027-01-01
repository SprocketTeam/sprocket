import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { createDb, type db as realDb } from "void/db";

interface Statement {
  bind: (...values: SQLInputValue[]) => Statement;
  all: () => Promise<{ results: unknown[] }>;
  now: () => { results: unknown[] };
  run: () => Promise<object>;
  raw: () => Promise<unknown>;
}

/** What Void's `db` needs from D1. */
export function d1Of(sqlite: DatabaseSync) {
  const prepare = (sql: string, params: SQLInputValue[] = []): Statement => ({
    bind: (...values) => prepare(sql, values),
    all: async () => ({ results: sqlite.prepare(sql).all(...params) }),
    now: () => ({ results: sqlite.prepare(sql).all(...params) }),
    run: async () => ({ success: true, meta: sqlite.prepare(sql).run(...params) }),
    raw: async () => {
      const statement = sqlite.prepare(sql);
      statement.setReturnArrays(true);
      return statement.all(...params);
    },
  });
  // One transaction, like D1's.
  const batch = async (statements: Statement[]) => {
    sqlite.exec("begin");
    try {
      const results = statements.map((one) => ({ success: true, meta: {}, ...one.now() }));
      sqlite.exec("commit");
      return results;
    } catch (error) {
      sqlite.exec("rollback");
      throw error;
    }
  };
  const d1 = { prepare, batch, withSession: () => d1 };
  return d1;
}

/** A D1 with the site's own migrations, in memory. */
export async function database() {
  const sqlite = new DatabaseSync(":memory:");
  const folder = new URL("../db/migrations/", import.meta.url);
  for (const file of readdirSync(folder).sort())
    if (file.endsWith(".sql")) sqlite.exec(readFileSync(new URL(file, folder), "utf8"));
  // The migrations make Sprocket's own account and organization; tests start with none.
  sqlite.exec("delete from user; delete from organization");
  const d1 = d1Of(sqlite);
  return { sqlite, d1, db: createDb(d1 as never) as unknown as typeof realDb };
}

export function addPerson(sqlite: DatabaseSync, id: string, ageGroup = "adult") {
  sqlite
    .prepare(
      "insert into user (id, name, email, email_verified, handle, age_group, created_at, updated_at) values (?, '', ?, 1, ?, ?, 1, 1)",
    )
    .run(id, `${id}@example.com`, id, ageGroup);
}
