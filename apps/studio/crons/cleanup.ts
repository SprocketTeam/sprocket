import { defineScheduled } from "void";
import { db } from "void/db";
import { storage } from "void/storage";
import { runSteps, studioCleanup } from "../src/cleanup.ts";

// One time a day for everything: Cloudflare's free plan has few cron triggers (ADR 0084).
export const cron = "17 9 * * *";

export default defineScheduled(async () => {
  await runSteps(studioCleanup(db, Date.now(), storage));
});
