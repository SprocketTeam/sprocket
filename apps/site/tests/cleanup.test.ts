import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { createDb } from "void/db";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { BATCH, ROUNDS, runSteps, siteCleanup } from "../src/lib/server/cleanup.ts";

const NOW = Date.parse("2027-06-15T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const days = (n: number) => NOW + n * DAY;

let sqlite: DatabaseSync;
let db: ReturnType<typeof createDb>;

/** A D1 with the site's own migrations, in memory. */
function database() {
  sqlite = new DatabaseSync(":memory:");
  const folder = new URL("../db/migrations/", import.meta.url);
  for (const file of readdirSync(folder).sort())
    if (file.endsWith(".sql")) sqlite.exec(readFileSync(new URL(file, folder), "utf8"));
  const prepare = (sql: string, params: SQLInputValue[] = []) => ({
    bind: (...values: SQLInputValue[]) => prepare(sql, values),
    all: async () => ({ results: sqlite.prepare(sql).all(...params) }),
    run: async () => ({ success: true, meta: sqlite.prepare(sql).run(...params) }),
    raw: async () => {
      const statement = sqlite.prepare(sql);
      statement.setReturnArrays(true);
      return statement.all(...params);
    },
  });
  const d1 = { prepare, withSession: () => d1 };
  db = createDb(d1 as never);
}

function insert(table: string, row: Record<string, SQLInputValue>) {
  const names = Object.keys(row);
  sqlite
    .prepare(`insert into ${table} (${names.join()}) values (${names.map(() => "?").join()})`)
    .run(...Object.values(row));
}

const ids = (table: string, column = "id") =>
  sqlite
    .prepare(`select ${column} as id from ${table} order by 1`)
    .all()
    .map((row) => row.id);

const user = (id: string) =>
  insert("user", { id, name: "", email: `${id}@example.com`, created_at: NOW, updated_at: NOW });
const session = (id: string, expires: number) =>
  insert("session", {
    id,
    token: id,
    user_id: "u",
    expires_at: expires,
    created_at: NOW,
    updated_at: NOW,
  });
const verification = (identifier: string, expires: number) =>
  insert("verification", {
    id: identifier,
    identifier,
    value: "v",
    expires_at: expires,
    created_at: NOW,
    updated_at: NOW,
  });
const ban = (id: string, kind: string, until: number | null, lifted: number | null = null) => {
  insert("ban", {
    id,
    user_id: "u",
    username: "sam",
    kind,
    reason: "r",
    created_at: days(-900),
    until,
    lifted_at: lifted,
  });
  insert("banned_identity", { id: `${id}-hash`, ban_id: id, hash: id });
};

const run = () => runSteps(siteCleanup(db, NOW));

beforeEach(() => {
  database();
  user("u");
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("the site's daily job", () => {
  test("team invitations go after 30 days, one by one", async () => {
    user("a");
    user("b");
    insert("team", { id: "t", name: "Team", owner_id: "u", created_at: NOW, updated_at: NOW });
    for (const [person, at] of [
      ["a", days(-31)],
      ["b", days(-29)],
    ] as const)
      insert("team_invite", { team_id: "t", user_id: person, invited_by: "u", created_at: at });
    expect((await run()).teamInvites).toBe(1);
    const left = sqlite.prepare("select user_id from team_invite").all();
    expect(left.map((row) => row.user_id)).toEqual(["b"]);
  });

  test("expired sessions, links, and requests go, and the rest stay", async () => {
    session("old", days(-1));
    session("live", days(1));
    for (const name of ["email-reset:a", "email-verify:a", "email-links:a", "child-links:a"])
      verification(name, days(-1));
    // A parent's no lasts 30 days.
    verification("child-mail:a:refused", days(29));
    for (const [id, expires] of [
      ["old", days(-1)],
      ["waiting", days(1)],
    ] as const)
      insert("child_request", {
        id,
        username: id,
        password: "hash",
        email: "parent@example.com",
        adult_from: "2036-01",
        token_hash: id,
        expires_at: expires,
      });
    const counts = await run();
    expect(counts).toMatchObject({ sessions: 1, verifications: 4, childRequests: 1 });
    expect(ids("session")).toEqual(["live"]);
    expect(ids("verification")).toEqual(["child-mail:a:refused"]);
    expect(ids("child_request")).toEqual(["waiting"]);
    expect(ids("user")).toEqual(["sprocket-team", "u"]);
  });

  test("mail counts last 30 days, and invitations a week past their end", async () => {
    insert("mail_day", { day: "2027-05-15", sent: 3 });
    insert("mail_day", { day: "2027-05-16", sent: 3 });
    const waiting = (id: string, invited: number | null) =>
      insert("waitlist", {
        id,
        email: `${id}@example.com`,
        created_at: days(-90),
        invited_at: invited,
      });
    waiting("never", null);
    waiting("invited", days(-1));
    waiting("just-over", days(-13));
    waiting("long-over", days(-15));
    await run();
    expect(ids("mail_day", "day")).toEqual(["2027-05-16"]);
    expect(ids("waitlist")).toEqual(["invited", "just-over", "never"]);
  });

  test("bans go a year after they end, with their hashes, even without foreign keys", async () => {
    sqlite.exec("pragma foreign_keys = off");
    ban("sharing-old", "sharing", days(-366));
    ban("sharing-lifted-old", "sharing", days(5), days(-366));
    ban("sharing-recent", "sharing", days(-364));
    ban("sharing-running", "sharing", days(5));
    ban("account-lifted-old", "account", null, days(-366));
    ban("account-lifted-recent", "account", null, days(-10));
    ban("account-standing", "account", null);
    ban("account-past-until", "account", days(-800));
    expect((await run()).bans).toBe(3);
    const kept = [
      "account-lifted-recent",
      "account-past-until",
      "account-standing",
      "sharing-recent",
      "sharing-running",
    ];
    expect(ids("ban")).toEqual(kept);
    expect(ids("banned_identity", "ban_id")).toEqual(kept);
  });

  test("expired app tokens go, and a refresh token outlives its access token and session", async () => {
    insert("oauth_client", { id: "c", client_id: "app", redirect_uris: "[]" });
    session("old", days(-1));
    const token = { client_id: "app", user_id: "u", scopes: "[]", created_at: days(-40) };
    insert("oauth_refresh_token", {
      ...token,
      id: "r-live",
      token: "1",
      session_id: "old",
      expires_at: days(20),
    });
    insert("oauth_refresh_token", { ...token, id: "r-old", token: "2", expires_at: days(-1) });
    insert("oauth_access_token", {
      ...token,
      id: "a-old",
      token: "3",
      refresh_id: "r-live",
      expires_at: days(-1),
    });
    insert("oauth_access_token", { ...token, id: "a-live", token: "4", expires_at: days(1) });
    insert("oauth_consent", { ...token, id: "consent", updated_at: days(-40) });
    insert("oauth_client_assertion", { id: "used", expires_at: days(-1) });
    await run();
    expect(ids("oauth_access_token")).toEqual(["a-live"]);
    expect(ids("oauth_refresh_token")).toEqual(["r-live"]);
    expect(ids("oauth_refresh_token", "session_id")).toEqual([null]);
    expect(ids("oauth_consent")).toEqual(["consent"]);
    expect(ids("oauth_client_assertion")).toEqual([]);
  });

  test("a backlog goes in batches, and what's past the day's share waits", async () => {
    sqlite.exec("begin");
    for (let i = 0; i < BATCH * ROUNDS + 7; i++) session(`s${i}`, days(-1));
    sqlite.exec("commit");
    expect((await run()).sessions).toBe(BATCH * ROUNDS);
    expect((await run()).sessions).toBe(7);
    expect(ids("session")).toEqual([]);
  });

  test("a step that fails doesn't stop the others, and nothing personal is logged", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    session("old", days(-1));
    insert("oauth_client_assertion", { id: "used", expires_at: days(-1) });
    sqlite.exec("drop table mail_day");
    await expect(run()).rejects.toThrow("mailDays");
    expect(ids("session")).toEqual([]);
    expect(ids("oauth_client_assertion")).toEqual([]);
    const logged = JSON.stringify([errors.mock.calls, vi.mocked(console.log).mock.calls]);
    expect(logged).not.toContain("example.com");
  });
});
