import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, test } from "vite-plus/test";
import {
  assetIdOf,
  assetNameProblem,
  assetRef,
  checkImages,
  clearAssetRefs,
  freeAssetName,
  imageTypeOf,
} from "../src/project/assets.ts";
import { fromFile, toFile, UNPACKED_LIMITS } from "../src/project/files.ts";
import { projectToFiles } from "../src/project/git/tree.ts";
import { lessons, starterOf } from "./lessons.ts";
import { migrateProject } from "../src/project/migrate.ts";
import { createNode, type Asset, type Project } from "../src/project/model.ts";
import { oneScene, rootOf } from "./project.ts";

const MB = 1024 * 1024;
const cat: Asset = { id: "cat1", name: "cat.png", type: "image/png", size: 4 };
const logo: Asset = { id: "logo1", name: "logo.svg", type: "image/svg+xml", size: 5 };
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
const svg = strToU8("<svg/>");

function withImages(): Project {
  const sprite = createNode("Sprite", "Cat");
  sprite.props.image = assetRef(cat.id);
  return {
    ...oneScene({ ...createNode("Group2D", "Main"), children: [sprite] }, "2d"),
    assets: [cat, logo],
  };
}

describe("project files", () => {
  test("a file is a zip of the files Source Control has", () => {
    const project = withImages();
    const assets = { cat1: png, logo1: svg };
    const entries = unzipSync(toFile(project, assets));
    const tree = projectToFiles(project, assets);
    expect(Object.keys(entries).sort()).toEqual(Object.keys(tree).sort());
    expect(Object.keys(entries)).toContain("scenes/Main/Cat.node.json");
    expect(entries["assets/cat.png"]).toEqual(png);
    expect(new TextDecoder().decode(entries["sprocket.json"])).toBe(tree["sprocket.json"]);
  });

  test("a project and its images survive a round trip", () => {
    const project = withImages();
    const read = fromFile(toFile(project, { cat1: png, logo1: svg }), "Cats.sprocket");
    expect(read.project.scenes).toEqual(migrateProject(project).scenes);
    expect(read.project.assets).toEqual([cat, logo]);
    expect(read.files).toEqual({ cat1: png, logo1: svg });
  });

  test("an image whose bytes are missing keeps its entry and leaves its file out", () => {
    const read = fromFile(toFile(withImages(), { cat1: png }), "Cats.sprocket");
    expect(read.project.assets).toHaveLength(2);
    expect(Object.keys(read.files)).toEqual(["cat1"]);
  });

  test("other files are refused with a plain message", () => {
    expect(() => fromFile(strToU8("hello"), "notes.txt")).toThrow(
      "notes.txt isn't a Sprocket project.",
    );
    expect(() => fromFile(zipSync({ "a.txt": strToU8("hi") }), "a.zip")).toThrow(
      "a.zip isn't a Sprocket project.",
    );
    expect(() =>
      fromFile(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]), "broken.sprocket"),
    ).toThrow("broken.sprocket isn't a Sprocket project.");
  });

  const zipOf = (change: (entries: Record<string, Uint8Array>) => void) => {
    const entries = unzipSync(toFile(withImages(), { cat1: png }));
    change(entries);
    return zipSync(entries);
  };

  test("files from a newer Sprocket say so", () => {
    const zip = zipOf((e) => (e["sprocket.json"] = strToU8('{"schema":9}')));
    expect(() => fromFile(zip, "new.sprocket")).toThrow(
      /new.sprocket was made by a newer Sprocket/,
    );
  });

  test("a file that doesn't read is named", () => {
    const zip = zipOf((e) => (e["scenes/Main/Cat.node.json"] = strToU8("{")));
    expect(() => fromFile(zip, "bad.sprocket")).toThrow(
      "bad.sprocket is damaged: scenes/Main/Cat.node.json isn't valid JSON.",
    );
  });

  test("stray files, and paths that leave the project, are dropped", () => {
    const zip = zipOf((e) => {
      const node = strToU8(JSON.stringify({ id: "evil", name: "Evil", type: "Node" }));
      e["assets/other.png"] = png;
      e["README.md"] = node;
      e["scenes/../Evil.node.json"] = node;
      e["/scenes/Main/Evil.node.json"] = node;
      e["scenes/__proto__/Evil.node.json"] = node;
      e["assets/../../evil.png"] = png;
      e["files/..\\..\\evil/folder.json"] = node;
    });
    const read = fromFile(zip, "x.sprocket");
    expect(Object.keys(read.files)).toEqual(["cat1"]);
    expect(JSON.stringify(read.project)).not.toMatch(/evil/i);
  });

  test("a __proto__ in the JSON changes nothing", () => {
    const zip = zipOf((e) => {
      e["sprocket.json"] = strToU8('{"schema":1,"name":"X","__proto__":{"polluted":1}}');
      e["assets/p.png.asset.json"] = strToU8(
        '{"id":"__proto__","name":"p.png","type":"image/png","size":4}',
      );
      e["assets/p.png"] = png;
    });
    const read = fromFile(zip, "x.sprocket");
    expect((read.project as unknown as { polluted?: number }).polluted).toBeUndefined();
    expect(({} as { polluted?: number }).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(read.files)).toBe(Object.prototype);
  });

  test("a small zip that unpacks to too much is refused", () => {
    const zip = zipSync({
      "sprocket.json": strToU8("{}"),
      "files/Big.blocks.json": new Uint8Array(UNPACKED_LIMITS.text + 1),
    });
    expect(zip.length).toBeLessThan(MB);
    expect(() => fromFile(zip, "bomb.sprocket")).toThrow("bomb.sprocket is too big to open.");
  });

  test("the server can leave the images packed", () => {
    const read = fromFile(toFile(withImages(), { cat1: png }), "x.sprocket", { assets: false });
    expect(read.files).toEqual({});
    expect(read.project.assets).toHaveLength(2);
  });
});

describe("image assets", () => {
  const file = (name: string, type: string, size = 10) => ({ name, type, size });

  test("only PNG, JPEG, GIF, WebP and SVG are images", () => {
    expect(imageTypeOf(file("a.png", "image/png"))).toBe("image/png");
    expect(imageTypeOf(file("a.svg", ""))).toBe("image/svg+xml");
    expect(imageTypeOf(file("a.WEBP", ""))).toBe("image/webp");
    expect(imageTypeOf(file("a.bmp", "image/bmp"))).toBeUndefined();
    expect(imageTypeOf(file("a.txt", "text/plain"))).toBeUndefined();
  });

  test("sizes are limited per image and per project", () => {
    const project: Project = { ...oneScene(null), assets: [{ ...cat, size: 46 * MB }] };
    const { ok, problems } = checkImages(
      [
        file("big.png", "image/png", 6 * MB),
        file("a.png", "image/png", 3 * MB),
        file("b.png", "image/png", 3 * MB),
        file("notes.txt", "text/plain"),
      ],
      project,
    );
    expect(ok.map((c) => c.file.name)).toEqual(["a.png"]);
    expect(problems).toEqual([
      "big.png is 6.0 MB. Images can be up to 5 MB.",
      "b.png doesn't fit: a project's files can add up to 50 MB.",
      "notes.txt isn't a PNG, JPEG, GIF, WebP or SVG image, an MP3, OGG, WAV or M4A sound, or a WOFF2, WOFF, TTF or OTF font.",
    ]);
  });

  test("names stay unique", () => {
    expect(freeAssetName(["cat.png"], "dog.png")).toBe("dog.png");
    expect(freeAssetName(["cat.png", "cat 2.png"], "cat.png")).toBe("cat 3.png");
    const project = withImages();
    expect(assetNameProblem(project, "logo1", "cat.png")).toMatch(/already/);
    expect(assetNameProblem(project, "cat1", "cat.png")).toBeUndefined();
    expect(assetNameProblem(project, "cat1", " ")).toBe("Enter a name.");
  });

  test("deleting an image clears the props that showed it", () => {
    const root = clearAssetRefs(rootOf(withImages()), cat.id);
    expect(root.children[0]!.props.image).toBe("");
    const untouched = rootOf(withImages());
    expect(clearAssetRefs(untouched, "nothing")).toBe(untouched);
  });

  test("asset refs are told apart from web addresses and emoji", () => {
    expect(assetIdOf(assetRef("x"))).toBe("x");
    expect(assetIdOf("https://example.com/a.png")).toBeUndefined();
    expect(assetIdOf("🙂")).toBeUndefined();
  });

  test("lesson starters open with no assets", () => {
    for (const entry of lessons()) {
      const starter = starterOf(entry);
      expect(starter.assets ?? []).toEqual([]);
      const read = fromFile(toFile(starter), "lesson.sprocket");
      expect(read.files).toEqual({});
    }
  });
});

describe("handed-in files", () => {
  const project = { ...oneScene(null), name: "Crew" };
  const history = [
    { time: 1, label: "Added a button", project: { ...project, name: "Crew v1" } },
    { time: 2, label: "Edited App.ts", project },
  ];

  test("carry the Timeline, and open with it", () => {
    const opened = fromFile(toFile(project, {}, history), "crew.sprocket");
    expect(opened.history?.map((v) => [v.time, v.label, v.project.name])).toEqual([
      [1, "Added a button", "Crew v1"],
      [2, "Edited App.ts", "Crew"],
    ]);
  });

  test("a plain save has no Timeline", () => {
    expect(Object.keys(unzipSync(toFile(project)))).not.toContain("timeline.json");
    expect(fromFile(toFile(project), "crew.sprocket").history).toBeUndefined();
  });

  test("a Timeline that doesn't read still opens the project", () => {
    const entries = unzipSync(toFile(project, {}, history));
    entries["timeline.json"] = strToU8("not json");
    const opened = fromFile(zipSync(entries), "crew.sprocket");
    expect(opened.project.name).toBe("Crew");
    expect(opened.history).toBeUndefined();
  });
});
