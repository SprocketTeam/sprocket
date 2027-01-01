import { expect, test } from "vite-plus/test";
import { closeError, failures, showError } from "../src/editor/shell/notifications.ts";
import { quickPicks, showQuickPick, updateQuickPick } from "../src/editor/shell/quickPick.ts";
import { reposByOwner } from "../src/editor/sidebar/sourceControl/githubActions.ts";

test("your own repos come first, then each organization's together", () => {
  const repos = ["zed/a", "Me/b", "acme/c", "zed/d", "me/e"].map((fullName) => ({ fullName }));
  expect(reposByOwner(repos, "me").map((r) => r.fullName)).toEqual([
    "Me/b",
    "me/e",
    "acme/c",
    "zed/a",
    "zed/d",
  ]);
});

test("a pick fills in while it's open, and stays closed once it was closed", () => {
  const loading = { title: "Repos", items: [], loading: true };
  const ready = { title: "Repos", items: [{ id: "a", label: "a", run() {} }] };
  showQuickPick(loading);
  expect(updateQuickPick(loading, ready)).toBe(true);
  quickPicks.clear();
  expect(updateQuickPick(ready, loading)).toBe(false);
});

test("errors wait their turn, and the same one shows once", () => {
  showError({ title: "Couldn't push" });
  showError({ title: "Couldn't push" });
  showError({ title: "Couldn't pull" });
  expect(failures.get().map((f) => f.title)).toEqual(["Couldn't push", "Couldn't pull"]);
  closeError();
  closeError();
  expect(failures.get()).toEqual([]);
});
