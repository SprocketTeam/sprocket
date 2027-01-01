import { createTreeCollection, toggleTreeChecked, treeCheckedStates } from "@ui-sdk/core";
import { ALL_PERMISSIONS } from "@sprocket/lang";
import { expect, test } from "vite-plus/test";
import { ALL, groupPermissions, permissionNodes } from "../src/extensions/permissionGroups.ts";

test("puts every permission in one group, and a point's own with the editor", () => {
  const asked = [...ALL_PERMISSIONS, "lessons"];
  const groups = groupPermissions(asked);
  expect(groups.flatMap((g) => g.permissions).toSorted()).toEqual(asked.toSorted());
  expect(groups.at(-1)!.permissions).toContain("lessons");
});

test("a group is mixed until all of it is allowed, and its box allows the rest", () => {
  const tree = createTreeCollection(permissionNodes(["network", "storage", "blocks"]));
  const state = treeCheckedStates(tree, ["network"]);
  expect([state(":data"), state(":editor"), state(ALL)]).toEqual([
    "indeterminate",
    false,
    "indeterminate",
  ]);
  expect(toggleTreeChecked(tree, ["network"], ":data").toSorted()).toEqual(["network", "storage"]);
  expect(toggleTreeChecked(tree, ["network", "storage", "blocks"], ALL)).toEqual([]);
});
