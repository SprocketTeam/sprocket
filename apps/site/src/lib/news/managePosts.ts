import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import {
  deletePost,
  editedPost,
  managedPosts,
  savePost,
  unpublishPost,
  type SaveResult,
} from "#lib/server/news.ts";
import { staffOnly } from "#lib/server/staffOnly.ts";
import type { PostForm } from "./news.ts";

const fieldsOf = (data: unknown) =>
  (data && typeof data === "object" ? data : {}) as Record<string, unknown>;

function postIn(data: unknown) {
  const { id, version } = fieldsOf(data);
  if (typeof id !== "string" || typeof version !== "number") throw notFound();
  return { id, version };
}

// The handlers read what they get, because a validator that refuses it would answer before the staff check.

export const loadPosts = createServerFn().handler(async () => {
  await staffOnly("news");
  return managedPosts(db);
});

/** For the page of a new post, which has nothing to load. */
export const checkStaff = createServerFn().handler(async () => {
  await staffOnly("news");
  return true;
});

export const loadPost = createServerFn()
  .validator((id: string): unknown => id)
  .handler(async ({ data }) => {
    await staffOnly("news");
    const found = typeof data === "string" ? await editedPost(db, data) : undefined;
    if (!found) throw notFound();
    return found;
  });

export const savePostNow = createServerFn({ method: "POST" })
  .validator(
    (data: { id?: string; version?: number; form: PostForm; publish: boolean }): unknown => data,
  )
  .handler(async ({ data }): Promise<SaveResult> => {
    const { user } = await staffOnly("news");
    const { id, form, publish } = fieldsOf(data);
    return savePost(db, user.id, {
      ...(id !== undefined && postIn(data)),
      fields: fieldsOf(form),
      publish: publish === true,
    });
  });

export const unpublishPostNow = createServerFn({ method: "POST" })
  .validator((data: { id: string; version: number }): unknown => data)
  .handler(async ({ data }): Promise<SaveResult> => {
    await staffOnly("news");
    const { id, version } = postIn(data);
    return unpublishPost(db, id, version);
  });

export const deletePostNow = createServerFn({ method: "POST" })
  .validator((data: { id: string; version: number }): unknown => data)
  .handler(async ({ data }) => {
    await staffOnly("news");
    const { id, version } = postIn(data);
    return deletePost(db, id, version);
  });
