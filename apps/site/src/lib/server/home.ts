import { redirect } from "@tanstack/react-router";
import { studioUrl } from "@sprocket/course";
import { db, eq } from "void/db";
import * as schema from "../../../db/schema.ts";
import { readHome, type HomeSettings, type Start } from "../dashboard/home.ts";

function parsed(json: string | null | undefined): unknown {
  try {
    return json ? JSON.parse(json) : null;
  } catch {
    return null;
  }
}

export async function homeOf(userId: string): Promise<HomeSettings> {
  const [row] = await db
    .select({ home: schema.user.home })
    .from(schema.user)
    .where(eq(schema.user.id, userId));
  return readHome(parsed(row?.home));
}

export async function saveHome(userId: string, home: HomeSettings) {
  await db
    .update(schema.user)
    .set({ home: JSON.stringify(home) })
    .where(eq(schema.user.id, userId));
}

const START_PAGES: Record<Exclude<Start, "studio">, string> = {
  home: "/dashboard",
  explore: "/explore",
  academy: "/dashboard/academy",
  cloud: "/dashboard/cloud",
};

/** Goes to the page they chose to open first. */
export async function toStartPage(userId: string, origin: string): Promise<never> {
  const { start } = await homeOf(userId).catch(() => readHome(null));
  throw redirect({
    href: start === "studio" ? studioUrl(origin) : START_PAGES[start],
    statusCode: 303,
  });
}
