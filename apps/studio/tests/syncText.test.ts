import { describe, expect, test } from "vite-plus/test";
import { describeSyncAgo, syncedAgo } from "../src/account/settingsSync.ts";

const now = Date.UTC(2026, 0, 10, 12);
const MINUTE = 60_000;

describe("syncedAgo", () => {
  test("under a minute is just now", () => {
    expect(syncedAgo(now - 20_000, now)).toBe("just now");
    expect(syncedAgo(now + 5_000, now)).toBe("just now");
  });
  test("counts whole minutes, hours, and days", () => {
    expect(syncedAgo(now - 2 * MINUTE - 10_000, now)).toMatch(/2 minutes ago/);
    expect(syncedAgo(now - 3 * 60 * MINUTE, now)).toMatch(/3 hours ago/);
    expect(syncedAgo(now - 3 * 24 * 60 * MINUTE, now)).toMatch(/3 days ago/);
  });
});

describe("describeSyncAgo", () => {
  test("asks to sign in when signed out", () => {
    expect(describeSyncAgo({ status: "synced", at: now }, false, now)).toBe(
      "Sign in to sync settings",
    );
  });
  test("says when it last synced", () => {
    expect(describeSyncAgo({ status: "synced", at: now - 2 * MINUTE }, true, now)).toMatch(
      /^Last synced 2 minutes ago$/,
    );
    expect(describeSyncAgo({ status: "syncing", at: now }, true, now)).toBe("Syncing…");
    expect(describeSyncAgo({ status: "off" }, true, now)).toBe("Not synced yet");
  });
  test("keeps the last time when offline or failing", () => {
    expect(describeSyncAgo({ status: "offline" }, true, now)).toBe("Offline");
    expect(describeSyncAgo({ status: "error", at: now - 5 * MINUTE }, true, now)).toMatch(
      /^Couldn't sync\. Last synced 5 minutes ago$/,
    );
  });
});
