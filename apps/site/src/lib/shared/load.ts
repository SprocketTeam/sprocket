import {
  cloudProjectUrl,
  PUBLIC_NUMBER,
  SHARE_ID,
  shareEmbedUrl,
  sharePreviewUrl,
  studioUrl,
  withLinkValues,
  type License,
  type ShareAccess,
  type ShareAudience,
} from "@sprocket/course";
import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { db } from "void/db";
import { PageError } from "#lib/pageError.ts";
import { isChild } from "#lib/server/childAccounts.ts";
import { likeState } from "#lib/server/likes.ts";
import { keepsViews } from "#lib/server/projectViews.ts";
import { getRequest, goTo, keepPrivate, originOf, signInFirst } from "#lib/server/page.ts";
import { profileNamed } from "#lib/server/profile.ts";
import { sessionOf } from "#lib/server/session.ts";
import { standingOf } from "#lib/server/standing.ts";
import { askStudio } from "#lib/server/studio.ts";
import { cloudUsage } from "#lib/server/usage.ts";
import { editableProject } from "./editable.ts";

interface Shared {
  id: string;
  name: string;
  username: string;
  version: number;
  updatedAt: number;
  access: ShareAccess;
  audience: ShareAudience;
  number?: number;
  tagline: string;
  license: License;
  /** Lets this visitor's player have the file, when only people signed in may. */
  pass?: string;
  /** Says who sends a report. Only for someone signed in. */
  reporter?: string;
  /** Missing from an older studio. */
  views?: number;
  /** Whether this visitor is who shares it. */
  own?: boolean;
}

export type SharedPage = Awaited<ReturnType<typeof loadShared>>;

/**
 * A shared project (ADR 0066), by a public one's number or by any one's id. The studio keeps it, and
 * knows whether this visitor can open it.
 */
export const loadShared = createServerFn()
  .validator(({ at, search }: { at: string; search: string }) => ({
    at: String(at),
    search: String(search),
  }))
  .handler(async ({ data: { at, search } }) => {
    const gone = () => notFound({ data: "This project isn't shared anymore." });
    if (!SHARE_ID.test(at) && !PUBLIC_NUMBER.test(at)) throw gone();
    const request = getRequest();
    const origin = originOf(request);
    const session = await sessionOf(request).catch(() => null);
    const viewer = session?.user.id;
    const response = await askStudio(at, {
      ...(viewer && { headers: { "x-sprocket-user": viewer } }),
      signal: AbortSignal.timeout(6000),
    });
    if (response?.status === 404) throw gone();
    if (response?.status === 401) signInFirst(`/projects/id/${at}${search}`);
    if (!response?.ok)
      throw new PageError(503, "Couldn't load this project. Try again in a while.");
    keepPrivate();
    const { pass, reporter, own, ...shared } = (await response.json()) as Shared;
    // One address for each project.
    if (shared.number && at !== String(shared.number))
      goTo(`/projects/${shared.number}${search}`, 307);
    const owner = await profileNamed(shared.username).catch(() => null);
    const [like, ownerMay, viewerMay, kept, keepsHistory] = await Promise.all([
      likeState(db, standingOf, shared.id, owner?.userId, viewer).catch(() => null),
      owner ? standingOf(owner.userId).catch(() => null) : null,
      viewer ? standingOf(viewer).catch(() => null) : null,
      own ? cloudUsage(request, true).then((usage) => usage?.kept) : null,
      viewer ? keepsViews(db, viewer).catch(() => false) : false,
    ]);
    const project = kept && editableProject(kept, shared.id);
    const embed = new URL(`${shareEmbedUrl(shared.id, origin)}&page`);
    if (isChild(session?.user)) embed.searchParams.set("rooms", "off");
    if (pass) embed.searchParams.set("pass", pass);
    if (own) embed.searchParams.set("own", "");
    return {
      shared,
      like,
      keepsHistory: keepsHistory && !!viewerMay?.meets,
      profile: owner?.visible ? owner.username : null,
      badge: owner?.visible ? owner.badge : null,
      // Known before the page shows, so nothing about comments shows to someone who has none (ADR 0090).
      comments: !!ownerMay?.comments && (!viewer || !!viewerMay?.comments),
      embed: withLinkValues(embed.href, new URLSearchParams(search)),
      /** Opens the project itself in the studio. Only for who can change it. */
      edit: project ? cloudProjectUrl(project.id, origin, project.team) : null,
      preview: shared.access.blocks ? sharePreviewUrl(shared.id, origin) : null,
      report: { url: `${studioUrl(origin)}/api/shared/${shared.id}/report`, as: reporter },
    };
  });
