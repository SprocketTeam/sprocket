import { beforeEach, expect, test } from "vite-plus/test";
import {
  foldersIn,
  getBackpack,
  moveInBackpack,
  newFolderName,
  renameBackpackFolder,
  resetBackpackCache,
} from "../src/project/backpackStore.ts";

const saved = [
  { id: "a", name: "One", kind: "stack", count: 1, savedAt: 1, blocks: [] },
  { id: "b", name: "Two", kind: "value", count: 1, savedAt: 2, blocks: [] },
];
const folderOf = (id: string) => getBackpack().find((i) => i.id === id)?.folder;

beforeEach(() => {
  localStorage.setItem("sprocket:backpack", JSON.stringify(saved));
  resetBackpackCache();
});

test("a Backpack from before folders opens unchanged", () => {
  expect(getBackpack()).toEqual(saved);
  expect(foldersIn(getBackpack())).toEqual([]);
});

test("items move between folders, and stay after a reload", () => {
  moveInBackpack("a", "Movement");
  moveInBackpack("b", "Menus");
  resetBackpackCache();
  expect(foldersIn(getBackpack())).toEqual(["Menus", "Movement"]);
  moveInBackpack("b");
  expect(getBackpack().find((i) => i.id === "b")).toEqual(saved[1]);
});

test("removing a folder keeps its items", () => {
  moveInBackpack("a", "Movement");
  renameBackpackFolder("Movement", "Walking");
  expect(folderOf("a")).toBe("Walking");
  renameBackpackFolder("Walking");
  expect(getBackpack()).toEqual(saved);
});

test("a new folder's name is free", () => {
  expect(newFolderName([])).toBe("New Folder");
  expect(newFolderName(["New Folder", "New Folder 2"])).toBe("New Folder 3");
});
