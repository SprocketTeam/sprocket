import { DOMAIN } from "@sprocket/course";
import { cleanLine, hasRudeWord, publicTextProblem } from "@sprocket/safety/text";
import { and, desc, eq, sql } from "void/db";
import { post, user } from "../../../db/schema.ts";
import {
  POST_LIMITS,
  slugOf,
  type EditedPost,
  type ManagedPost,
  type NewsItem,
  type PostForm,
} from "../news/news.ts";
import type { Database } from "./notify.ts";

// News (ADR 0104). Only `news/managePosts.ts` calls what shows or changes drafts, after it checks for staff.

export type SaveResult =
  | { post: EditedPost; problem?: undefined }
  | { problem: string; stale?: boolean };

const day = (date: Date) => date.toISOString().slice(0, 10);
const newestFirst = [desc(post.publishedAt), desc(post.slug)];

/** Published posts without their text. */
export async function newsItems(db: Database, limit = -1): Promise<NewsItem[]> {
  const rows = await db
    .select({
      slug: post.slug,
      title: post.title,
      summary: post.summary,
      publishedAt: post.publishedAt,
      createdAt: post.createdAt,
    })
    .from(post)
    .where(eq(post.published, true))
    .orderBy(...newestFirst)
    .limit(limit);
  return rows.map(({ publishedAt, createdAt, ...item }) => ({
    ...item,
    date: day(publishedAt ?? createdAt),
  }));
}

/** A post's page. A draft is there only for staff. */
export async function postAt(db: Database, slug: string, staff: boolean) {
  const [row] = await db.select().from(post).where(eq(post.slug, slug)).limit(1);
  if (!row || (!row.published && !staff)) return;
  const { id, title, summary, body, published, publishedAt } = row;
  return {
    title,
    summary,
    body,
    published,
    date: publishedAt && day(publishedAt),
    /** For the link to the editor. */
    id: staff ? id : null,
  };
}

export async function managedPosts(db: Database): Promise<ManagedPost[]> {
  const rows = await db
    .select({
      id: post.id,
      title: post.title,
      slug: post.slug,
      author: user.username,
      published: post.published,
      publishedAt: post.publishedAt,
      updatedAt: post.updatedAt,
    })
    .from(post)
    .leftJoin(user, eq(user.id, post.authorId))
    .orderBy(desc(post.updatedAt));
  return rows.map(({ publishedAt, updatedAt, ...row }) => ({
    ...row,
    date: publishedAt && day(publishedAt),
    updated: day(updatedAt),
  }));
}

const edited = (row: typeof post.$inferSelect): EditedPost => ({
  id: row.id,
  form: { title: row.title, slug: row.slug, summary: row.summary, body: row.body },
  published: row.published,
  date: row.publishedAt && day(row.publishedAt),
  version: row.version,
});

export async function editedPost(db: Database, id: string): Promise<EditedPost | undefined> {
  const [row] = await db.select().from(post).where(eq(post.id, id)).limit(1);
  return row && edited(row);
}

function read(fields: Partial<Record<keyof PostForm, unknown>>): PostForm | string {
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const title = cleanLine(text(fields.title));
  const summary = cleanLine(text(fields.summary));
  const slug = text(fields.slug).trim() || slugOf(title);
  const body = text(fields.body).trim();
  if (!title) return "Write a title.";
  if (title.length > POST_LIMITS.title) return `Keep the title to ${POST_LIMITS.title} characters.`;
  if (slug.length > POST_LIMITS.slug || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))
    return `Use lowercase letters, numbers, and single hyphens in the address, up to ${POST_LIMITS.slug} characters.`;
  if (summary.length > POST_LIMITS.summary)
    return `Keep the summary to ${POST_LIMITS.summary} characters.`;
  if (body.length > POST_LIMITS.body)
    return `Keep the post to ${POST_LIMITS.body.toLocaleString("en-US")} characters.`;
  const problem =
    publicTextProblem(title, "The title", DOMAIN) ??
    publicTextProblem(summary, "The summary", DOMAIN) ??
    // Staff may link to other sites and give an address to write to.
    (hasRudeWord(body) ? "The post has a word that isn't allowed." : undefined);
  return problem ?? { title, slug, summary, body };
}

const STALE = {
  problem: "Someone else changed this post after you opened it, so your changes aren't saved.",
  stale: true,
};
const DELETED = { problem: "Someone deleted this post, so your changes aren't saved." };
const TAKEN = { problem: "Another post has that address." };

export interface SaveRequest {
  /** Without one, it's a new post. */
  id?: string;
  /** The version the changes were made to. */
  version?: number;
  fields: Partial<Record<keyof PostForm, unknown>>;
  /** Publishes it too. Otherwise it stays as it is. */
  publish: boolean;
}

export async function savePost(
  db: Database,
  authorId: string,
  { id, version, fields, publish }: SaveRequest,
  now = new Date(),
): Promise<SaveResult> {
  const form = read(fields);
  if (typeof form === "string") return { problem: form };

  if (id === undefined) {
    const problem = publish ? missing(form) : undefined;
    if (problem) return { problem };
    const [made] = await db
      .insert(post)
      .values({
        id: crypto.randomUUID(),
        ...form,
        authorId,
        published: publish,
        publishedAt: publish ? now : null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: post.slug })
      .returning();
    return made ? { post: edited(made) } : TAKEN;
  }

  const [before] = await db.select().from(post).where(eq(post.id, id)).limit(1);
  if (!before) return DELETED;
  if (before.version !== version) return STALE;
  if (before.publishedAt && form.slug !== before.slug)
    return { problem: "The address can't change after a post is published." };
  const published = before.published || publish;
  const problem = published ? missing(form) : undefined;
  if (problem) return { problem };
  // The conditions are in the update, so two saves at once can't both pass.
  const [after] = await db
    .update(post)
    .set({
      ...form,
      published,
      publishedAt: before.publishedAt ?? (publish ? now : null),
      version: version + 1,
      updatedAt: now,
    })
    .where(
      and(
        eq(post.id, id),
        eq(post.version, version),
        sql`not exists (select 1 from ${post} as other where other.slug = ${form.slug} and other.id <> ${id})`,
      ),
    )
    .returning();
  if (after) return { post: edited(after) };
  const current = await editedPost(db, id);
  if (!current) return DELETED;
  return current.version === version ? TAKEN : STALE;
}

function missing({ summary, body }: PostForm): string | undefined {
  if (!summary) return "Write a summary before you publish.";
  if (!body) return "Write the post before you publish.";
}

export async function unpublishPost(
  db: Database,
  id: string,
  version: number,
  now = new Date(),
): Promise<SaveResult> {
  const [after] = await db
    .update(post)
    .set({ published: false, version: version + 1, updatedAt: now })
    .where(and(eq(post.id, id), eq(post.version, version)))
    .returning();
  if (after) return { post: edited(after) };
  return (await editedPost(db, id)) ? STALE : DELETED;
}

/** Returns the problem, if there is one. One that's already gone is fine. */
export async function deletePost(
  db: Database,
  id: string,
  version: number,
): Promise<{ problem?: string; stale?: boolean }> {
  const gone = await db
    .delete(post)
    .where(and(eq(post.id, id), eq(post.version, version)))
    .returning({ id: post.id });
  if (gone.length || !(await editedPost(db, id))) return {};
  return { problem: "Someone else changed this post after you opened it.", stale: true };
}
