import { db, eq } from "void/db";
import { cloudValue, githubConnection, lessonProgress } from "../../db/schema.ts";
import { CLOUD_OFF, spend } from "../cloud/budget.ts";
import { alsoKept, cloudFile, trashFile } from "../cloud/files.ts";
import { overLimit } from "../cloud/projects.ts";
import { lessonFile, lessonProjects } from "../course/projects.ts";
import { shareFile, sharesOf } from "../cloud/shares.ts";
import { recentCloudProjects } from "./plan.ts";
import { signedInOrBanned, siteOrigin } from "./session.ts";
import { syncedSettings } from "./settingsStore.ts";

// Server only: `/api/account/everything`, for Download Everything on the site's Account page.
// Alone it answers with what the studio keeps. `?project=` (with `&team=`), `?lesson=`, `?trash=`, and `?share=` give one file each, so
// the browser makes the zip and a big account never has to fit in the Worker.

const PER_HOUR = 3000;

export async function serveEverything(request: Request): Promise<Response> {
  const headers: Record<string, string> = { "Cache-Control": "no-store", Vary: "Origin" };
  if (request.headers.get("origin") === siteOrigin()) {
    headers["Access-Control-Allow-Origin"] = siteOrigin();
    headers["Access-Control-Allow-Credentials"] = "true";
  }
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
  const account = await signedInOrBanned(request).catch(() => undefined);
  if (account === undefined) return reply({ error: "Couldn't reach the account server." }, 503);
  if (!account) return reply({ error: "Sign in first." }, 401);
  const { userId, copiesFrom } = account;
  if (await overLimit(`everything:${userId}`, PER_HOUR))
    return reply({ error: "Too many downloads. Try again in a while." }, 429);
  if (!(await spend("read"))) return reply({ error: CLOUD_OFF }, 503);

  const { searchParams } = new URL(request.url);
  const project = searchParams.get("project");
  const share = searchParams.get("share");
  const trash = searchParams.get("trash");
  const lesson = searchParams.get("lesson");
  if (project !== null || share !== null || trash !== null || lesson !== null) {
    const object = await (project !== null
      ? cloudFile(userId, project, searchParams.get("team") ?? undefined, copiesFrom)
      : trash !== null
        ? trashFile(userId, trash)
        : lesson !== null
          ? lessonFile(userId, lesson)
          : shareFile(userId, share!));
    if (!object) return reply({ error: "That project isn't in Sprocket Cloud." }, 404);
    return new Response(object.body, {
      headers: {
        ...headers,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": "attachment",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const [projects, also, shares, values, lessons, inLessons, settings, [github]] =
    await Promise.all([
      recentCloudProjects(userId, 100_000),
      alsoKept(userId, copiesFrom),
      sharesOf(userId),
      db.select().from(cloudValue).where(eq(cloudValue.userId, userId)),
      db.select().from(lessonProgress).where(eq(lessonProgress.userId, userId)),
      lessonProjects(userId),
      syncedSettings(userId),
      // Never the tokens.
      db
        .select({ login: githubConnection.login })
        .from(githubConnection)
        .where(eq(githubConnection.userId, userId)),
    ]);
  const cloudVariables: Record<string, Record<string, unknown>> = {};
  for (const { projectId, key, value } of values)
    (cloudVariables[projectId] ??= {})[key] = JSON.parse(value);
  return reply({
    projects,
    ...also,
    shares,
    cloudVariables,
    lessons: lessons.map(({ lessonId, version, answers, wrong, passed, doneAt, updatedAt }) => ({
      lesson: lessonId,
      version,
      answers: JSON.parse(answers) as unknown,
      wrongAnswers: JSON.parse(wrong) as unknown,
      passed,
      doneAt,
      updatedAt,
    })),
    lessonProjects: inLessons,
    settings,
    github: github?.login ?? null,
  });
}
