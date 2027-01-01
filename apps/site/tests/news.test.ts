import type { DatabaseSync } from "node:sqlite";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import type { EditedPost, PostForm } from "../src/lib/news/news.ts";
import { addPerson, database } from "./database.ts";

const at = vi.hoisted(() => ({
  db: undefined as unknown,
  user: null as { id: string; email: string; emailVerified: boolean } | null,
}));

vi.mock("void/env", () => ({ env: { STAFF_EMAILS: "staff@example.com" } }));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  return { ...real, db: new Proxy({}, { get: (_, key) => Reflect.get(at.db as object, key) }) };
});
vi.mock("#lib/server/session.ts", () => ({
  sessionOf: async () => (at.user ? { user: at.user } : null),
}));
vi.mock("#lib/server/page.ts", () => ({
  getRequest: () => new Request("http://site.test/"),
  keepPrivate: () => {},
}));
// The handlers alone, which is what a browser's request reaches.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const fn = { validator: () => fn, handler: (run: unknown) => run };
    return fn;
  },
}));

const manage = await import("../src/lib/news/managePosts.ts");
const { newsItems, postAt, savePost } = await import("../src/lib/server/news.ts");
const { slugOf } = await import("../src/lib/news/news.ts");
const { renderPost } = await import("../src/lib/news/markdown.ts");
const { db } = await import("void/db");

let sqlite: DatabaseSync;
const STAFF = { id: "staff", email: "staff@example.com", emailVerified: true };
const FORM: PostForm = { title: "Big News", slug: "", summary: "It's here.", body: "Hello." };

type Answer = { post?: EditedPost; problem?: string; stale?: boolean };
const call = (fn: unknown, data?: unknown) =>
  (fn as (given: { data: unknown }) => Promise<Answer>)({ data });
const save = (form: Partial<PostForm> = {}, more: object = {}) =>
  call(manage.savePostNow, { form: { ...FORM, ...form }, publish: false, ...more });
async function made(form: Partial<PostForm> = {}, publish = false): Promise<EditedPost> {
  const { post, problem } = await save(form, { publish });
  if (!post) throw new Error(problem);
  return post;
}
const rows = () => sqlite.prepare("select * from post order by slug").all();

beforeEach(async () => {
  const world = await database();
  ({ sqlite } = world);
  at.db = world.db;
  addPerson(sqlite, "staff");
  at.user = STAFF;
});

test("only staff reach any of the editor's functions", async () => {
  const { id, version } = await made();
  const before = rows();
  for (const user of [
    null,
    { id: "ana", email: "ana@example.com", emailVerified: true },
    { ...STAFF, emailVerified: false },
  ]) {
    at.user = user;
    for (const [name, fn] of Object.entries(manage))
      for (const data of [undefined, id, { id, version }, { id, version, form: FORM }])
        await expect(call(fn, data), name).rejects.toMatchObject({ isNotFound: true });
  }
  expect(rows()).toEqual(before);
});

test("a draft is hidden from everyone but staff until it's published", async () => {
  const draft = await made();
  expect(await newsItems(db)).toEqual([]);
  expect(await postAt(db, "big-news", false)).toBeUndefined();
  expect(await postAt(db, "big-news", true)).toMatchObject({ published: false, date: null });

  const { post } = await save({}, { id: draft.id, version: draft.version, publish: true });
  expect(await newsItems(db)).toEqual([
    { slug: "big-news", title: "Big News", summary: "It's here.", date: post?.date },
  ]);
  expect(await postAt(db, "big-news", false)).toMatchObject({ body: "Hello.", id: null });

  await call(manage.unpublishPostNow, { id: draft.id, version: post?.version });
  expect(await newsItems(db)).toEqual([]);
  expect(await postAt(db, "big-news", false)).toBeUndefined();
});

test("a save over a newer version is refused", async () => {
  const { id, version } = await made();
  expect(await save({ body: "First." }, { id, version })).toMatchObject({
    post: { version: version + 1 },
  });
  for (const answer of [
    await save({ body: "Second." }, { id, version }),
    await save({ body: "Second." }, { id, version, publish: true }),
    await call(manage.unpublishPostNow, { id, version }),
    await call(manage.deletePostNow, { id, version }),
  ])
    expect(answer).toMatchObject({ stale: true, problem: expect.stringMatching("Someone else") });
  expect(rows()).toMatchObject([{ body: "First.", published: 0 }]);
});

test("of two saves at once, one is refused", async () => {
  const { id, version } = await made();
  const answers = await Promise.all([
    save({ body: "One." }, { id, version }),
    save({ body: "Two." }, { id, version }),
  ]);
  expect(answers.filter((answer) => answer.post)).toHaveLength(1);
  expect(answers.filter((answer) => answer.stale)).toHaveLength(1);
});

test("two posts can't have the same address", async () => {
  await made();
  expect((await save()).problem).toBe("Another post has that address.");
  const other = await made({ slug: "other" });
  const taken = await save({ slug: "big-news" }, { id: other.id, version: other.version });
  expect(taken).toEqual({ problem: "Another post has that address." });
  expect(rows()).toHaveLength(2);
});

test("the address and the date stay the same once it's published", async () => {
  const draft = await made();
  const { post } = await save({ slug: "better" }, { id: draft.id, version: draft.version });
  expect(post?.form.slug).toBe("better");
  const first = new Date("2026-01-02T03:04:05Z");
  const later = new Date("2026-05-06T03:04:05Z");
  const fields = { ...FORM, slug: "better" };
  const asked = { id: draft.id, fields, publish: true };
  expect(await savePost(db, "staff", { ...asked, version: 2 }, first)).toMatchObject({
    post: { date: "2026-01-02" },
  });
  await call(manage.unpublishPostNow, { id: draft.id, version: 3 });
  expect((await save({ slug: "third" }, { id: draft.id, version: 4 })).problem).toMatch(
    "address can't change",
  );
  expect(await savePost(db, "staff", { ...asked, version: 4 }, later)).toMatchObject({
    post: { date: "2026-01-02", published: true },
  });
});

test("a deleted post is gone, and saving it says so", async () => {
  const { id, version } = await made();
  expect(await call(manage.deletePostNow, { id, version })).toEqual({});
  expect(await call(manage.deletePostNow, { id, version })).toEqual({});
  expect((await save({}, { id, version })).problem).toMatch("Someone deleted this post");
  await expect(call(manage.loadPost, id)).rejects.toMatchObject({ isNotFound: true });
});

test("a post stays when its author's account is deleted", async () => {
  await made();
  sqlite.exec("pragma foreign_keys = on; delete from user where id = 'staff'");
  expect(await call(manage.loadPosts)).toMatchObject([{ title: "Big News", author: null }]);
});

test("says what's wrong with a post", async () => {
  const problem = async (form: Partial<PostForm>, more?: object) =>
    (await save(form, more)).problem;
  expect(await problem({ title: " " })).toBe("Write a title.");
  expect(await problem({ title: "🎉" })).toMatch("in the address");
  for (const slug of ["Big", "a b", "a--b", "-a", "../a", "a/b"])
    expect(await problem({ slug })).toMatch("in the address");
  expect(await problem({ summary: "Mail sam@example.com" })).toMatch("can't have an email");
  expect(await problem({ body: "x".repeat(50_001) })).toMatch("50,000");
  expect(await problem({ body: "" }, { publish: true })).toMatch("Write the post");
  expect(await problem({ summary: "" }, { publish: true })).toMatch("Write a summary");
  expect((await call(manage.savePostNow, null)).problem).toBe("Write a title.");
  expect(rows()).toEqual([]);
  expect(await problem({ body: "" })).toBeUndefined();
});

test("a published post can't lose its text", async () => {
  const { id, version } = await made({}, true);
  expect((await save({ body: "" }, { id, version })).problem).toMatch("Write the post");
});

test("makes an address from a title", () => {
  expect(slugOf("Don’t Panic: Café & Co.!")).toBe("dont-panic-cafe-co");
  expect(slugOf(`${"a".repeat(79)} b`)).toBe("a".repeat(79));
});

const html = (body: string) => renderToStaticMarkup(renderPost(body));

test("shows Markdown", () => {
  const shown = html(
    "# Top\n\n**Bold** and [docs](https://docs.sprocket.ethen.net)\n\n- one\n\n![Cat](/cat.png)",
  );
  expect(shown).toContain('<a href="https://docs.sprocket.ethen.net">docs</a>');
  expect(shown).toContain("<strong>Bold</strong>");
  expect(shown).toContain("<li>one</li>");
  expect(shown).toMatch(/<h2[^>]*>Top/);
  expect(shown).toContain('src="/cat.png"');
});

test("never lets HTML or a script link through", () => {
  for (const body of [
    "<script>alert(1)</script>",
    'Hi <img src=x onerror="alert(1)">',
    "<iframe src='https://example.com'></iframe>",
    "[a](javascript:alert(1))",
    "[a](JaVaScRiPt:alert(1))",
    "[a](<java\tscript:alert(1)>)",
    "[a](javascript&#58;alert(1))",
    "[a](vbscript:x)",
    "[a](data:text/html,<script>alert(1)</script>)",
    "![a](javascript:alert(1))",
    "![a](data:image/svg+xml,<svg onload=alert(1)>)",
    "[a]\n\n[a]: javascript:alert(1)",
    "<javascript:alert(1)>",
    '[a](https://example.com "x\\" onclick=\\"alert(1)")',
    '```js title="<script>"\n</code><script>alert(1)</script>\n```',
  ]) {
    const shown = html(body);
    expect(shown, body).not.toMatch(/<(script|iframe|svg|object|embed)\b/i);
    expect(shown, body).not.toMatch(/<[^>]*\s(on\w+)=/i);
    for (const [, url = ""] of shown.matchAll(/\s(?:href|src)="([^"]*)"/g))
      // What a browser reads after it takes out tabs and line breaks. Only these can run nothing.
      expect(url.replace(/\s/g, ""), body).toMatch(/^(https?:|mailto:|tel:|\/|#|[^:]*$)/i);
  }
});
