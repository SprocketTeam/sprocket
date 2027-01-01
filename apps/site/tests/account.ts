import { readdirSync, readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { sso } from "@better-auth/sso";
import { bearer } from "better-auth/plugins";
import * as schema from "../db/schema.ts";
import { createDb, type db as realDb } from "void/db";
import {
  childLeaving,
  emailManagedBy,
  leavingByEmail,
  makeChilds,
  parentProblem,
} from "../src/lib/server/managed.ts";
import { d1Of } from "./database.ts";
import { emailBanned } from "../src/lib/server/bans.ts";
import { accountPlugins, pathsOff } from "../src/lib/server/accountPlugins.ts";
import type { Mail } from "../src/lib/server/email.ts";
import { CHILD_ANSWER } from "../src/lib/server/childAccounts.ts";
import { endLinksOf } from "../src/lib/server/parentLinks.ts";
import type { AgeAnswer } from "../src/lib/server/age.ts";
import { maySwitch } from "../src/lib/server/switchers.ts";
import { withAgeGroup } from "../src/lib/server/teenAccounts.ts";
import {
  afterRename,
  checkUsernameBody,
  limitRenames,
  usernames,
  usernameSignInOnly,
  withUsername,
} from "../src/lib/server/usernames.ts";
import { usernameSignInOffBy } from "../src/lib/server/usernamePolicy.ts";
import { createAuthMiddleware } from "better-auth/api";

// An account server like the site's, on a database made by its real migrations.

export const ORIGIN = "http://localhost:3000";
export const APPS_SECRET = "apps-secret-only-for-tests";
export const PASSWORD = "for-this-test-only";
const BANS_SECRET = "a-secret-only-for-tests";

type Rows = { rows: unknown[] };
// Void brings drizzle-orm; the site doesn't depend on it.
const { drizzle } = createRequire(createRequire(import.meta.url).resolve("void/config"))(
  "drizzle-orm/sqlite-proxy",
) as {
  drizzle: (
    run: (sql: string, params: SQLInputValue[], method: string) => Promise<Rows>,
    config: { schema: typeof schema },
  ) => Parameters<typeof drizzleAdapter>[0];
};

function database() {
  const sqlite = new DatabaseSync(":memory:");
  const folder = new URL("../db/migrations/", import.meta.url);
  for (const file of readdirSync(folder).sort())
    if (file.endsWith(".sql")) sqlite.exec(readFileSync(new URL(file, folder), "utf8"));
  // The migrations make Sprocket's own account; tests start with none.
  sqlite.exec("delete from user");
  const db = drizzle(
    async (sql, params, method) => {
      const statement = sqlite.prepare(sql);
      if (method === "run") {
        statement.run(...params);
        return { rows: [] };
      }
      statement.setReturnArrays(true);
      const rows = statement.all(...params) as unknown[];
      return { rows: method === "get" ? (rows[0] as unknown[]) : rows };
    },
    { schema },
  );
  return { sqlite, db };
}

export interface Reply {
  status: number;
  // oxlint-disable-next-line typescript/no-explicit-any
  json: any;
  headers: Headers;
}

export class Site {
  readonly sqlite: DatabaseSync;
  /** Void's `db`, on the same database. */
  readonly db;
  readonly auth;
  /** Emails that `refusal` turns away. */
  readonly refused = new Set<string>();
  providers = ["github"];
  /** What the age screen said for the next account. */
  age: AgeAnswer = { verdict: "adult" };

  mayStaff = ({ email }: { email: string }, _what: "ban" | "review") => email.startsWith("staff");
  accountLimit = 1000;
  signUpsClosed = false;
  childrenOpen = true;
  readonly mail: Mail[] = [];
  mailFails = false;
  /** Session tokens the studio was asked to forget. */
  readonly forgotten: string[] = [];

  constructor(appsOpen = true) {
    const { sqlite, db } = database();
    this.sqlite = sqlite;
    this.db = createDb(d1Of(sqlite) as never) as unknown as typeof realDb;
    this.auth = betterAuth({
      secret: "a-secret-only-for-tests-0123456789",
      baseURL: ORIGIN,
      database: drizzleAdapter(db, { provider: "sqlite", schema }),
      emailAndPassword: { enabled: true, minPasswordLength: 8 },
      account: { accountLinking: { allowUnlinkingAll: true, allowDifferentEmails: true } },
      disabledPaths: pathsOff(appsOpen),
      user: {
        additionalFields: {
          usernameSignIn: { type: "boolean", required: false, defaultValue: false, input: false },
        },
      },
      onAPIError: { errorURL: "/signin" },
      databaseHooks: {
        user: {
          create: {
            before: async (user, ctx) =>
              ctx?.path === CHILD_ANSWER
                ? { data: user }
                : { data: withAgeGroup(withUsername(user), this.age) },
          },
        },
      },
      hooks: {
        before: createAuthMiddleware(async (ctx) => {
          checkUsernameBody(ctx.path, ctx.body);
          await limitRenames(ctx);
          await usernameSignInOnly((userId) => usernameSignInOffBy(this.db, userId))(ctx);
        }),
        after: afterRename(async () => {}),
      },
      plugins: [
        usernames(),
        bearer(),
        ...accountPlugins({
          site: ORIGIN,
          cookieDomain: undefined,
          origins: [ORIGIN, "http://localhost:3001"],
          providers: () => this.providers,
          apps: {
            secret: APPS_SECRET,
            refusal: async ({ email }) => (this.refused.has(email) ? "Not you." : null),
          },
          children: {
            open: () => this.childrenOpen,
            age: async () => this.age,
            send: async (mail) => {
              if (this.mailFails) throw new Error("No mail today.");
              this.mail.push(mail);
            },
            forget: async (token) => void this.forgotten.push(token),
            leaving: {
              find: (userId) => childLeaving(this.db, userId),
              problem: (userId, email) => parentProblem(this.db, userId, email),
              keep: (userId, consent) => makeChilds(this.db, userId, consent),
            },
          },
          leaving: (email) => leavingByEmail(this.db, email),
          changing: {
            refused: async (email): Promise<boolean> =>
              email.startsWith("staff") ||
              (await emailBanned((await this.auth.$context).adapter as never, BANS_SECRET, email)),
            managedBy: (userId) => emailManagedBy(this.db, userId),
          },
          switching: { may: (person) => maySwitch(this.db, person, []) },
          room: {
            limit: () => this.accountLimit,
            closed: async () => this.signUpsClosed,
            skips: (email) => email.startsWith("staff"),
            age: async () => this.age,
          },
          bans: {
            secret: BANS_SECRET,
            isStaff: ({ email }) => email.startsWith("staff"),
            mayStaff: (person, what) => this.mayStaff(person, what),
            send: async (mail) => {
              if (this.mailFails) throw new Error("No mail today.");
              this.mail.push(mail);
            },
            endLinks: (userId) => endLinksOf(this.db, userId),
            // `bans.test.ts` adds a studio.
            tellStudio: async (...told) =>
              (this as { studio?: (...told: unknown[]) => Promise<boolean> }).studio?.(...told) ??
              true,
          },
        }),
        sso(),
      ],
    });
  }

  get(table: string, where = "1") {
    return this.sqlite.prepare(`select * from ${table} where ${where}`).all();
  }
}

/** A browser with its own cookies. */
export class Browser {
  readonly cookies = new Map<string, string>();

  constructor(readonly site: Site) {}

  async fetch(path: string, init: RequestInit = {}): Promise<Reply> {
    const headers = new Headers(init.headers);
    headers.set("origin", ORIGIN);
    if (this.cookies.size)
      headers.set("cookie", [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "));
    const response = await this.site.auth.handler(
      new Request(path.startsWith("http") ? path : `${ORIGIN}/api/auth${path}`, {
        ...init,
        headers,
      }),
    );
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
      if (!value || /max-age=0/i.test(cookie)) this.cookies.delete(name!);
      else this.cookies.set(name!, value);
    }
    const json: unknown = await response.json().catch(() => null);
    return { status: response.status, json, headers: response.headers };
  }

  post(path: string, body: object = {}) {
    return this.fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async signUp(who: string) {
    const reply = await this.post("/sign-up/email", {
      name: `${who} realname`,
      username: who,
      email: `${who}@example.com`,
      password: PASSWORD,
    });
    if (reply.status !== 200) throw new Error(JSON.stringify(reply.json));
    return reply.json.user as { id: string };
  }

  signIn(who: string, password = PASSWORD) {
    return this.post("/sign-in/email", { email: `${who}@example.com`, password });
  }

  async session() {
    return (await this.fetch("/get-session")).json as { user: { id: string } } | null;
  }
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** The code an authenticator app shows for this `otpauth://` address now. */
export function codeFor(totpURI: string): string {
  const secret = new URL(totpURI).searchParams.get("secret")!;
  const bits = Array.from(secret, (c) => BASE32.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  const at = hash.at(-1)! & 15;
  return String((hash.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
