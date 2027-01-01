import { ORIGINS } from "@sprocket/course";
import type { ExportedApp } from "../../player/data.ts";
import { APP_VERSION, type AppDetails } from "../appDetails.ts";
import { markdownText, slug } from "./text.ts";
import { websiteFiles, type ExportedFiles, type ExportInput } from "./website.ts";

/** The same as this repo's catalog; a test keeps them in step. */
export const VOID = {
  void: "1.3.0",
  // Vite+ and the Vite inside it have their own version numbers.
  vitePlus: "1.12.0",
  vite: "npm:@voidzero-dev/vite-plus-core@8.4.5000",
  typescript: "~7.0.2",
};

/** The app's one project, in the address its page asks. It isn't the id in Sprocket Cloud. */
export const VOID_PROJECT = "app";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const VITE_CONFIG = `import { voidPlugin } from "void";
import { defineConfig } from "vite-plus";

export default defineConfig({
  // What Sprocket exported, served as it is.
  publicDir: "website",
  fmt: { ignorePatterns: ["website/**", "db/migrations/**"] },
  lint: { ignorePatterns: ["website/**"], options: { typeAware: true, typeCheck: true } },
  plugins: [voidPlugin()],
});
`;

const TSCONFIG = `{
  "extends": "./.void/tsconfig.json",
  "compilerOptions": {
    "target": "esnext",
    "lib": ["es2023", "dom"],
    "module": "esnext",
    "moduleResolution": "bundler",
    "types": ["void/env"],
    "strict": true,
    "noEmit": true,
    "allowImportingTsExtensions": true,
    "skipLibCheck": true
  },
  "include": ["routes", "src", "db", "*.ts", ".void/*.d.ts"]
}
`;

const SCHEMA = `import { integer, primaryKey, sqliteTable, text } from "void/schema-d1";

// Each person's cloud variables, as JSON.
export const cloudValue = sqliteTable(
  "cloud_value",
  {
    // The person's ID in this app only. Sprocket doesn't say who they are.
    userId: text("user_id").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.key] })],
);
`;

const MIGRATION = `CREATE TABLE \`cloud_value\` (
	\`user_id\` text NOT NULL,
	\`key\` text NOT NULL,
	\`value\` text NOT NULL,
	\`updated_at\` integer NOT NULL,
	PRIMARY KEY(\`user_id\`, \`key\`)
);
`;

// What `void db generate` wrote for the schema, so the next one it writes only has what changed.
const MIGRATION_TAG = "20261222194216_cloud_values";
const column = (name: string, type: string) => ({
  [name]: { name, type, primaryKey: false, notNull: true, autoincrement: false },
});
const SNAPSHOT = {
  version: "6",
  dialect: "sqlite",
  id: "e8e73afc-ee9a-4c4c-9f24-1e860c3c1ae6",
  prevId: "00000000-0000-0000-0000-000000000000",
  tables: {
    cloud_value: {
      name: "cloud_value",
      columns: {
        ...column("user_id", "text"),
        ...column("key", "text"),
        ...column("value", "text"),
        ...column("updated_at", "integer"),
      },
      indexes: {},
      foreignKeys: {},
      compositePrimaryKeys: {
        cloud_value_user_id_key_pk: {
          columns: ["user_id", "key"],
          name: "cloud_value_user_id_key_pk",
        },
      },
      uniqueConstraints: {},
      checkConstraints: {},
    },
  },
  views: {},
  enums: {},
  _meta: { schemas: {}, tables: {}, columns: {} },
  internal: { indexes: {} },
};
const JOURNAL = {
  version: "7",
  dialect: "sqlite",
  entries: [{ idx: 0, version: "6", when: 1797968536622, tag: MIGRATION_TAG, breakpoints: true }],
};

const PERSON = (
  site: string,
) => `// Who is signed in, from the token the page sends. Sprocket answers with an ID that only this app sees.

const SITE = ${JSON.stringify(site)};
const KEEP = 60_000;
const known = new Map<string, { id: string; until: number }>();

/** The person's ID, null when they have to sign in again, or undefined when Sprocket doesn't answer. */
export async function personOf(request: Request): Promise<string | null | undefined> {
  const token = /^bearer (\\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return null;
  const now = Date.now();
  const found = known.get(token);
  if (found && found.until > now) return found.id;
  known.delete(token);
  const response = await fetch(\`\${SITE}/api/auth/apps/me\`, {
    headers: { authorization: \`Bearer \${token}\` },
  }).catch(() => undefined);
  if (response?.status === 401 || response?.status === 403) return null;
  if (!response?.ok) return undefined;
  const { id } = (await response.json()) as { id?: unknown };
  if (typeof id !== "string" || !id) return undefined;
  if (known.size > 1000) known.clear();
  known.set(token, { id, until: now + KEEP });
  return id;
}
`;

const ROUTE = `import { cloudValue } from "@schema";
import { defineHandler } from "void";
import { and, db, eq, inArray } from "void/db";
import { personOf } from "../../../../src/person.ts";

// The page's cloud variables. It reads them before the app runs and sends what changed.

const KEY = /^\\$cloud:[\\w.$]{1,200}$/;
const MAX_VALUE = 200_000;
const MAX_BODY = 1_000_000;
const MAX_KEYS = 100;

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status: number) => reply({ error }, status);

function readChanges(text: string): Map<string, string | null> | null {
  try {
    const { values } = JSON.parse(text) as { values: Record<string, unknown> };
    const changes = new Map<string, string | null>();
    for (const [key, value] of Object.entries(values)) {
      if (!KEY.test(key)) return null;
      if (value !== null) {
        if (typeof value !== "string" || value.length > MAX_VALUE) return null;
        JSON.parse(value);
      }
      changes.set(key, value);
    }
    return changes;
  } catch {
    return null;
  }
}

export const GET = defineHandler(async (c) => {
  const userId = await personOf(c.req.raw);
  if (userId === undefined) return fail("Couldn't reach Sprocket.", 503);
  if (userId === null) return fail("Sign in again.", 401);
  const rows = await db.select().from(cloudValue).where(eq(cloudValue.userId, userId));
  return reply({ values: Object.fromEntries(rows.map((row) => [row.key, row.value])) });
});

export const POST = defineHandler(async (c) => {
  const userId = await personOf(c.req.raw);
  if (userId === undefined) return fail("Couldn't reach Sprocket.", 503);
  if (userId === null) return fail("Sign in again.", 401);
  const text = await c.req.text();
  if (text.length > MAX_BODY) return fail("That's too much to save at once.", 413);
  const changes = readChanges(text);
  if (!changes) return fail("Those aren't cloud variables.", 400);

  const removed = [...changes].filter(([, value]) => value === null).map(([key]) => key);
  if (removed.length)
    await db
      .delete(cloudValue)
      .where(and(eq(cloudValue.userId, userId), inArray(cloudValue.key, removed)));

  const kept = [...changes].filter((entry): entry is [string, string] => entry[1] !== null);
  if (kept.length) {
    const rows = await db
      .select({ key: cloudValue.key })
      .from(cloudValue)
      .where(eq(cloudValue.userId, userId));
    if (new Set([...rows.map((row) => row.key), ...kept.map(([key]) => key)]).size > MAX_KEYS)
      return fail("That's too many cloud variables.", 413);
    const updatedAt = new Date();
    for (const [key, value] of kept)
      await db
        .insert(cloudValue)
        .values({ userId, key, value, updatedAt })
        .onConflictDoUpdate({
          target: [cloudValue.userId, cloudValue.key],
          set: { value, updatedAt },
        });
  }
  return reply({ ok: true });
});
`;

function readme(details: AppDetails, app: ExportedApp | undefined) {
  return `# ${markdownText(details.name)}

A [Void](https://void.cloud) app on [Vite+](https://viteplus.dev), exported from Sprocket.

## Run it

Install [Vite+](https://viteplus.dev/guide/), and then run this in this folder:

\`\`\`sh
vp install
vpx void db migrate
vp dev
\`\`\`

## Put it online

\`\`\`sh
vpx void deploy --platform cloudflare
\`\`\`

The first time, it opens Cloudflare for you to sign in, and it makes the database.

## What's here

- \`website\`: the app from Sprocket. To update it, export again and replace this folder.
- \`routes\`: the server. \`routes/api/x/sprocket.cloud-blocks/[project].ts\` keeps the app's cloud variables.
- \`src/person.ts\`: finds out who is signed in.
- \`db\`: the database. After you change \`db/schema.ts\`, run \`vpx void db generate\`.

## Signing in

${
  app
    ? `People sign in with their Sprocket account, and their cloud variables are kept in this app's own database. Add each address people open the app at, ending in \`/\`, to the app in your Sprocket account, or signing in fails. For \`vp dev\` that's \`http://localhost:5173/\`.`
    : `This app was exported without an app ID, so nobody can sign in, and cloud variables stay on each person's device. Set the app ID under **Sign in with Sprocket** in Project Settings and export again.`
}
`;
}

/** A Void app that serves the website and keeps its cloud variables in a database of its own. */
export async function voidFiles(input: ExportInput, app?: ExportedApp): Promise<ExportedFiles> {
  const { details } = input;
  const own: ExportedApp | undefined = app && {
    ...app,
    project: VOID_PROJECT,
    studio: "",
    scope: "profile",
  };
  const site = await websiteFiles(input, { manifest: true, ...(own && { app: own }) });
  const files: ExportedFiles = {};
  for (const [path, data] of Object.entries(site)) files[`website/${path}`] = data;
  files["package.json"] = json({
    name: `${slug(details.name, "my")}-app`,
    version: APP_VERSION.test(details.version) ? details.version : "1.0.0",
    private: true,
    type: "module",
    scripts: { dev: "vp dev", build: "vp build", check: "vp check", deploy: "void deploy" },
    devDependencies: {
      typescript: VOID.typescript,
      vite: VOID.vite,
      "vite-plus": VOID.vitePlus,
      void: VOID.void,
    },
  });
  files["pnpm-workspace.yaml"] = `# Void's local database and server need these.
allowBuilds:
  better-sqlite3: false
  esbuild: true
  sharp: true
  workerd: true

overrides:
  vite: ${VOID.vite}
`;
  files["vite.config.ts"] = VITE_CONFIG;
  files["tsconfig.json"] = TSCONFIG;
  files["db/schema.ts"] = SCHEMA;
  files[`db/migrations/${MIGRATION_TAG}.sql`] = MIGRATION;
  files[`db/migrations/meta/${MIGRATION_TAG.slice(0, 14)}_snapshot.json`] = json(SNAPSHOT);
  files["db/migrations/meta/_journal.json"] = json(JOURNAL);
  files["src/person.ts"] = PERSON(app?.site ?? ORIGINS.site);
  files["routes/api/x/sprocket.cloud-blocks/[project].ts"] = ROUTE;
  files[".gitignore"] = "node_modules/\ndist/\n.void/\n.wrangler/\n.env\n";
  files["README.md"] = readme(details, app);
  return files;
}
