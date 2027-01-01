import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

interface Statement {
  bind: (...values: never[]) => Statement;
  all: () => Promise<{ results: unknown[] }>;
  now: () => { results: unknown[] };
  run: () => Promise<object>;
  raw: () => Promise<unknown>;
}

/** An empty D1 with the studio's own migrations, in memory. */
export function memoryD1() {
  const sqlite = new DatabaseSync(":memory:");
  const folder = new URL("../db/migrations/", import.meta.url);
  const migrations = readdirSync(folder).filter((name) => name.endsWith(".sql"));
  for (const file of migrations.toSorted())
    sqlite.exec(readFileSync(new URL(file, folder), "utf8"));
  const prepare = (sql: string, params: never[] = []): Statement => ({
    bind: (...values: never[]) => prepare(sql, values),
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
  const batch = async (statements: ReturnType<typeof prepare>[]) => {
    sqlite.exec("begin");
    try {
      const results = [];
      for (const statement of statements)
        results.push({ success: true, meta: {}, ...statement.now() });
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
