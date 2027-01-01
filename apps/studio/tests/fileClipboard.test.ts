import { describe, expect, test } from "vite-plus/test";
import { sampleProject } from "../src/project/sample.ts";
import { isAssetUsed } from "../src/project/fileClipboard.ts";
import { assetRef } from "../src/project/assets.ts";
import { store } from "../src/project/store.ts";

let workspaces = 0;

function fresh() {
  store.openWorkspace(`file-clipboard-test-${++workspaces}`, sampleProject);
  const folderA = store.addFolder();
  const folderB = store.addFolder();
  const script = store.addFile(folderA);
  store.addAssets([{ id: `pic-${workspaces}`, name: "hero.png", type: "image/png", size: 1 }]);
  return { folderA, folderB, script, pic: `pic-${workspaces}` };
}

const project = () => store.state.project;

describe("Files clipboard", () => {
  test("copy and paste makes a script copy in the folder with a unique name, one step", () => {
    const { folderA, folderB, script } = fresh();
    const name = project().files!.find((f) => f.id === script)!.name;
    store.copyFiles([script]);
    const steps = store.history.size.undo;
    const [copy] = store.pasteFiles(folderB);
    expect(store.history.size.undo).toBe(steps + 1);
    const made = project().files!.find((f) => f.id === copy)!;
    expect(made.folder).toBe(folderB);
    expect(made.name).not.toBe(name);
    expect(project().files!.find((f) => f.id === script)!.folder).toBe(folderA);
  });

  test("cut and paste moves several items together, one step, and empties the clipboard", () => {
    const { folderA, folderB, script, pic } = fresh();
    store.cutFiles([script, pic]);
    const steps = store.history.size.undo;
    const moved = store.pasteFiles(folderB);
    expect(moved).toEqual([script, pic]);
    expect(store.history.size.undo).toBe(steps + 1);
    expect(project().files!.find((f) => f.id === script)!.folder).toBe(folderB);
    expect(project().assets!.find((a) => a.id === pic)!.folder).toBe(folderB);
    expect(store.canPasteFiles).toBe(false);
    expect(folderA).toBeTruthy();
  });

  test("copying a folder copies what is inside it, and an image gets a new name", () => {
    const { folderA, pic } = fresh();
    store.moveToFolder(pic, { folder: folderA }, "hero.png");
    store.copyFiles([folderA]);
    const [copy] = store.pasteFiles();
    expect(project().folders!.find((f) => f.id === copy)!.name).not.toBe(
      project().folders!.find((f) => f.id === folderA)!.name,
    );
    const inside = project().assets!.filter((a) => a.folder === copy);
    expect(inside).toHaveLength(1);
    expect(inside[0]!.id).not.toBe(pic);
    expect(inside[0]!.name).not.toBe("hero.png");
    expect(project().files!.filter((f) => f.folder === copy)).toHaveLength(1);
  });

  test("copying a folder and an item inside it copies the item once", () => {
    const { folderA, script } = fresh();
    store.copyFiles([folderA, script]);
    const before = project().files!.length;
    store.pasteFiles();
    expect(project().files!.length).toBe(before + 1);
  });

  test("a folder can't be cut into itself", () => {
    const { folderA } = fresh();
    store.cutFiles([folderA]);
    expect(store.pasteFiles(folderA)).toEqual([]);
  });

  test("a scene copy is a new scene with new ids", () => {
    const { folderB } = fresh();
    const scene = project().scenes[0]!;
    store.copyFiles([scene.id]);
    const [copy] = store.pasteFiles(folderB);
    const made = project().scenes.find((s) => s.id === copy)!;
    expect(made.folder).toBe(folderB);
    expect(made.name).not.toBe(scene.name);
    expect(made.root!.id).not.toBe(scene.root!.id);
  });

  test("deleting an asset clears sprites showing it, and knows when it is used", () => {
    const { pic } = fresh();
    expect(isAssetUsed(project(), pic)).toBe(false);
    const root = project().scenes[0]!.root!;
    store.addNode(null, "Sprite", root.id);
    const sprite = project().scenes[0]!.root!.children.at(-1)!;
    store.setProp(sprite.id, "image", assetRef(pic));
    expect(isAssetUsed(project(), pic)).toBe(true);
    store.deleteAsset(pic);
    expect(isAssetUsed(project(), pic)).toBe(false);
  });

  test("styles copy too, and a scene takes a pasted image", () => {
    const { pic } = fresh();
    const style = store.addStyle({ name: "Loud" });
    store.copyFiles([style]);
    const [copy] = store.pasteFiles();
    expect(project().styles!.find((s) => s.id === copy)!.name).toBe("Loud 2");
    const scene = project().scenes[0]!.id;
    store.copyFiles([pic]);
    const [image] = store.pasteFiles(scene);
    expect(project().assets!.find((a) => a.id === image)!.folder).toBe(scene);
  });
});
