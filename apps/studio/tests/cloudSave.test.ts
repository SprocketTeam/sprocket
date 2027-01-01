import { describe, expect, test } from "vite-plus/test";
import {
  cloudErrorText,
  cloudNeed,
  cloudSave,
  cloudSaveFor,
  localSaveOf,
  OFFLINE,
} from "../src/cloud/saveState.ts";

import { cloudNeedOf, markUploaded } from "../src/cloud/publish.ts";
import { emptyProject } from "../src/project/emptyProject.ts";
import { store } from "../src/project/store.ts";
import { TEMPLATES } from "../src/project/templates.ts";

describe("cloud save state", () => {
  test("only shows for the project it was for", () => {
    const failed = { status: "failed", workspace: "a", error: "Nope.", at: 1 } as const;
    expect(cloudSaveFor(failed, "a")).toBe(failed);
    expect(cloudSaveFor(failed, "b")).toEqual({ status: "idle" });
    expect(cloudSaveFor({ status: "idle" }, "a")).toEqual({ status: "idle" });
  });

  test("tells its listeners", () => {
    const seen: string[] = [];
    const stop = cloudSave.subscribe(() => seen.push(cloudSave.get().status));
    cloudSave.set({ status: "saving", workspace: "a" });
    cloudSave.set({ status: "saved", workspace: "a", at: 1 });
    stop();
    cloudSave.set({ status: "idle" });
    expect(seen).toEqual(["saving", "saved"]);
  });
});

describe("cloud error text", () => {
  test("offline wins", () => {
    expect(cloudErrorText(new Error("Too many uploads."), false)).toBe(OFFLINE);
  });

  test("network errors say the server couldn't be reached", () => {
    expect(cloudErrorText(new TypeError("Failed to fetch"), true)).toBe(
      "Couldn't reach Sprocket Cloud.",
    );
    expect(cloudErrorText(new Error("Load failed"), true)).toBe("Couldn't reach Sprocket Cloud.");
  });

  test("keeps the server's message", () => {
    const full = "Sprocket Cloud is full right now. Try again later.";
    expect(cloudErrorText(new Error(full), true)).toBe(full);
    expect(cloudErrorText("  ", true)).toBe("Cloud didn't take the project.");
  });
});

describe("local save", () => {
  const web = { desktop: false, picker: true };
  const app = { desktop: true, picker: false };

  test("the desktop app names the file's path", () => {
    expect(localSaveOf({ path: "/Users/a/Game.sprocket", file: "Game.sprocket" }, app)).toEqual({
      kind: "path",
      path: "/Users/a/Game.sprocket",
    });
    expect(localSaveOf(undefined, app)).toEqual({ kind: "browser", desktop: true });
  });

  test("a browser with the file picker names the file", () => {
    expect(localSaveOf({ file: "Game.sprocket" }, web)).toEqual({
      kind: "file",
      name: "Game.sprocket",
    });
    expect(localSaveOf({}, web)).toEqual({ kind: "browser", desktop: false });
  });

  test("a browser without it keeps edits in its storage", () => {
    expect(localSaveOf({ file: "Game.sprocket" }, { desktop: false, picker: false })).toEqual({
      kind: "browser",
      desktop: false,
    });
  });
});

describe("what the status bar offers to save to the cloud", () => {
  test("a project the cloud doesn't have, and one that changed since", () => {
    expect(cloudNeed({ uploadedAt: undefined, modified: 5 })).toBe("new");
    expect(cloudNeed({ uploadedAt: 5, modified: 9 })).toBe("changed");
    expect(cloudNeed({ uploadedAt: 9, modified: 9 })).toBeNull();
    // Undone back to what was uploaded, though it was edited later.
    expect(cloudNeed({ uploadedAt: 5, modified: 9, same: true })).toBeNull();
  });

  test("goes once it's uploaded, comes back on an edit, and goes again on undo", () => {
    const template = TEMPLATES.find((t) => t.id === "brick-breaker")!;
    store.openWorkspace("cloud-need", template.make);
    expect(cloudNeedOf(store.state)).toBe("new");
    const { project } = store.state;
    markUploaded("cloud-need", project);
    expect(cloudNeedOf(store.state)).toBeNull();
    store.renameProject("Renamed");
    expect(cloudNeedOf(store.state)).toBe("changed");
    store.restoreProject(project, "Undo");
    expect(cloudNeedOf(store.state)).toBeNull();
  });

  test("an empty project has nothing to save", () => {
    store.openWorkspace("cloud-need-empty", emptyProject);
    expect(cloudNeedOf(store.state)).toBeNull();
  });
});
