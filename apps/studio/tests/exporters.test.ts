import { readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import { describe, expect, it, vi } from "vite-plus/test";
import { appDetails } from "../src/project/appDetails.ts";
import { fromFile, toFile } from "../src/project/files.ts";
import { filesToProject, projectToFiles } from "../src/project/git/tree.ts";
import { buildExport, zipOf } from "../src/project/export/build.ts";
import { defaultIcon, icnsOf, icoOf, pngOf } from "../src/project/export/icons.ts";
import { PLATFORM_IDS, readChoices } from "../src/project/export/platforms.ts";
import { exportProblems } from "../src/project/export/problems.ts";
import {
  identifierProblem,
  productName,
  suggestedIdentifier,
  TAURI,
  tauriFiles,
} from "../src/project/export/tauri.ts";
import { markdownText, slug, tomlString } from "../src/project/export/text.ts";
import { VOID, voidFiles } from "../src/project/export/voidApp.ts";
import {
  embedSize,
  itchProblems,
  siteAddress,
  webPage,
  websiteFiles,
  type ExportedFiles,
  type ExportInput,
} from "../src/project/export/website.ts";
import { migrateProject } from "../src/project/migrate.ts";
import type { Project } from "../src/project/model.ts";
import { oneScene } from "./project.ts";

vi.mock("virtual:sprocket-player", () => ({ default: { js: "play()", css: "a{}" } }));

const CLOUD_ID = "cloud-id-of-the-owner";
const NASTY = `</title><script>x()</script> "q" 'a' \`$(id)\` $HOME ; rm -rf / \\ &amp;\n[package]\n# Hi`;

const picture = { id: "p1", type: "image/png", bytes: new Uint8Array([1, 2, 3]) };
const sound = { id: "s1", type: "audio/mpeg", bytes: new Uint8Array([4, 5, 6, 7]) };

function projectWith(settings: Project["settings"] = {}): Project {
  const made = oneScene(null);
  return {
    ...made,
    name: "Frog Hop",
    type: "game",
    id: CLOUD_ID,
    signIn: { app: "app-id", project: CLOUD_ID },
    export: { platform: "website", address: "https://secret-address.example/" },
    assets: [
      { id: "p1", name: "Frog", type: "image/png", size: 3 },
      { id: "s1", name: "Hop", type: "audio/mpeg", size: 4 },
    ],
    settings: { ...made.settings, ...settings },
  };
}

function inputFor(settings: Project["settings"] = {}): ExportInput {
  const project = projectWith(settings);
  return {
    project,
    details: appDetails(project),
    storage: "local",
    player: { js: 'play("</script>")', css: "a{}" },
    assets: [picture, sound],
    icon: defaultIcon(true),
  };
}

const nasty = () => inputFor({ appName: NASTY, description: NASTY, author: NASTY });
const text = (data: Uint8Array | string | undefined) =>
  typeof data === "string" ? data : new TextDecoder().decode(data);
const everything = (files: ExportedFiles) => Object.values(files).map(text).join("\n");
const pngSize = (data: Uint8Array | string | undefined) => {
  const view = new DataView((data as Uint8Array).slice().buffer);
  return [view.getUint32(16), view.getUint32(20)];
};
const dataIn = (html: string) =>
  JSON.parse(html.match(/id="sprocket-data">(.*?)<\/script>/s)![1]!) as {
    project: Project;
    assets: Record<string, string>;
    app?: Record<string, string>;
  };

const APP = { id: "app-id", project: CLOUD_ID, site: "https://site.example", studio: "https://s" };

describe("app details", () => {
  it("fall back to the project's name and leave an old page as it was", async () => {
    const page = await webPage(inputFor());
    expect(page).toContain("<title>Frog Hop</title>");
    expect(page).not.toMatch(/<meta name="(description|author|theme-color)|<link|sprocket-loading/);
  });

  it("reach the page, escaped", async () => {
    const page = await webPage(
      inputFor({
        appName: "A <b>",
        description: `Say "hi" & go`,
        themeColor: "tomato",
        backgroundColor: "#123456",
        loadingScreen: true,
      }),
    );
    expect(page).toContain("<title>A &lt;b&gt;</title>");
    expect(page).toContain('content="Say &quot;hi&quot; &amp; go"');
    expect(page).toContain('<meta name="theme-color" content="#ff6347">');
    expect(page).toContain("html,body{background:#123456}");
    expect(page).toContain("<div>A &lt;b&gt;</div>");
  });

  it("take only what they can use", () => {
    const { background, orientation, fullscreen, name } = appDetails(
      projectWith({
        backgroundColor: "red}</style>",
        orientation: "sideways",
        fullscreen: "yes",
        appName: "One\nline\u0000",
      }),
    );
    expect({ background, orientation, fullscreen, name }).toEqual({
      background: "",
      orientation: "any",
      fullscreen: "off",
      name: "One line",
    });
  });

  it("survive a .sprocket file, a git folder, and an old project", () => {
    const project = projectWith({
      appName: "Hop!",
      icon: "asset:p1",
      identifier: "com.ada.hop",
      loadingScreen: true,
    });
    const files = { p1: picture.bytes, s1: sound.bytes };
    for (const back of [
      fromFile(toFile(project, files), "a.sprocket").project,
      filesToProject(projectToFiles(project, files)).project,
      migrateProject(structuredClone(project)),
    ]) {
      expect(back.settings).toMatchObject(project.settings);
      expect(back.export).toEqual(project.export);
    }
    const old = projectWith();
    expect(migrateProject(structuredClone(old)).settings).toEqual(old.settings);
  });
});

describe("web page", () => {
  it("packs into a file that holds the same page", async () => {
    const page = await webPage(inputFor(), true);
    const packed = page.match(/id="sprocket-packed">(.*?)<\/script>/s)![1]!;
    const stream = new Blob([Uint8Array.from(atob(packed), (c) => c.charCodeAt(0))])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    const { js, data } = JSON.parse(await new Response(stream).text()) as Record<string, string>;
    expect(js).toBe('play("</script>")');
    expect(JSON.parse(data!).project.name).toBe("Frog Hop");
  });
});

describe("website", () => {
  it("has a file for each asset, and only relative paths", async () => {
    const files = await websiteFiles(inputFor(), { manifest: true, offline: true });
    const page = text(files["index.html"]);
    const { assets } = dataIn(page);
    expect(files[assets.p1!]).toEqual(picture.bytes);
    expect(assets.s1).toMatch(/^assets\/[0-9a-f]{16}\.mp3$/);
    const links = [...page.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]!);
    const manifest = JSON.parse(text(files["manifest.webmanifest"])) as {
      start_url: string;
      scope: string;
      icons: { src: string; sizes: string }[];
    };
    expect([manifest.start_url, manifest.scope]).toEqual(["./", "./"]);
    for (const link of [...links, ...manifest.icons.map((i) => i.src)]) {
      expect(link).not.toMatch(/^\/|^\w+:/);
      expect(files).toHaveProperty([link.split("?")[0]!]);
    }
    for (const { src, sizes } of manifest.icons) expect(pngSize(files[src]).join("x")).toBe(sizes);
    expect(pngSize(files["icons/apple-touch-icon.png"])).toEqual([180, 180]);
  });

  it("lists every file it needs offline", async () => {
    const files = await websiteFiles(inputFor(), { manifest: true, offline: true });
    const list = JSON.parse(text(files["sw.js"]).match(/^const FILES = (.*);$/m)![1]!) as string[];
    const kept = list.map((path) => (path === "./" ? "index.html" : path.split("?")[0]!));
    expect(kept.sort()).toEqual(
      Object.keys(files)
        .filter((path) => path !== "sw.js")
        .sort(),
    );
    expect(await websiteFiles(inputFor(), { manifest: true })).not.toHaveProperty(["sw.js"]);
  });

  it("gives the share picture a full address when it knows one", async () => {
    const input = { ...inputFor(), sharePicture: { type: "image/png", bytes: picture.bytes } };
    const page = text(
      (await websiteFiles(input, { address: "https://x.example/hop/index.html?a" }))["index.html"],
    );
    expect(page).toContain('property="og:image" content="https://x.example/hop/share.png"');
    expect(siteAddress("javascript:alert(1)")).toBeUndefined();
    expect(siteAddress("example.com")).toBeUndefined();
  });

  it("keeps names in their place", async () => {
    const files = await websiteFiles(nasty(), { manifest: true, offline: true });
    const page = text(files["index.html"]);
    expect(page).not.toContain("<script>x()");
    expect(page.match(/<\/title>/g)).toHaveLength(1);
    expect(JSON.parse(text(files["manifest.webmanifest"])).name).toBe(NASTY.replaceAll("\n", " "));
  });
});

describe("itch.io", () => {
  it("has the page at the top and no service worker or manifest", async () => {
    const files = await websiteFiles(inputFor());
    expect(files).toHaveProperty(["index.html"]);
    expect(Object.keys(files).filter((path) => /sw\.js|manifest/.test(path))).toEqual([]);
    expect(itchProblems(files)).toEqual([]);
  });

  it("knows itch's limits", () => {
    const many = Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`${i}.png`, ""]));
    expect(itchProblems(many)).toEqual(["itch.io takes up to 1,000 files, and this has 1,001."]);
    expect(itchProblems({ ["a".repeat(241)]: "" })[0]).toContain("240 characters");
    const big = { length: 201 * 1024 * 1024 } as Uint8Array;
    expect(itchProblems({ "big.mp3": big })[0]).toContain("200 MB");
    expect(itchProblems({ a: big, b: big, c: big })[0]).toContain("500 MB");
  });

  it("sizes the embed to the game", () => {
    expect(embedSize(projectWith({ width: 320, height: 200 }))).toEqual({
      width: 320,
      height: 200,
    });
    expect(embedSize({ ...projectWith(), type: "app" })).toEqual({ width: 960, height: 640 });
  });
});

describe("app project", () => {
  it("is a Tauri project around the website", async () => {
    const files = await tauriFiles(inputFor({ author: "Ada", version: "1.2.3" }));
    const config = JSON.parse(text(files["src-tauri/tauri.conf.json"])) as Record<string, any>;
    expect(config).toMatchObject({
      productName: "Frog Hop",
      version: "1.2.3",
      identifier: "com.ada.froghop",
      build: { frontendDist: "../website" },
    });
    for (const icon of config.bundle.icon as string[])
      expect(files).toHaveProperty([`src-tauri/${icon}`]);
    expect(files).toHaveProperty(["website/index.html"]);
    expect(pngSize(files["src-tauri/icons/icon.png"])).toEqual([1024, 1024]);
    expect(pngSize(files["src-tauri/icons/128x128@2x.png"])).toEqual([256, 256]);
  });

  it("keeps typed text out of commands, YAML, and other keys", async () => {
    const plain = await tauriFiles(inputFor());
    const files = await tauriFiles(nasty());
    expect(files[".github/workflows/build.yml"]).toBe(plain[".github/workflows/build.yml"]);
    const cargo = text(files["src-tauri/Cargo.toml"]);
    expect(cargo.split("\n")).toHaveLength(text(plain["src-tauri/Cargo.toml"]).split("\n").length);
    expect(cargo.match(/^\[package\]$/gm)).toHaveLength(1);
    expect(JSON.parse(cargo.match(/^description = (.*)$/m)![1]!)).toBe(NASTY.replaceAll("\n", " "));
    const { name } = JSON.parse(text(files["package.json"])) as { name: string };
    expect(name).toMatch(/^[a-z][a-z0-9-]*$/);
    expect(cargo).toContain(`name = "${name}"`);
    const config = JSON.parse(text(files["src-tauri/tauri.conf.json"])) as Record<string, string>;
    expect(config.productName).not.toMatch(/[<>:"/\\|?*$`;&'\n]/);
    expect(identifierProblem(config.identifier!)).toBeUndefined();
    const lines = text(files["README.md"]).split("\n");
    expect(lines[0]).not.toMatch(/(?<!\\)[<`]/);
    expect(lines.slice(1)).toEqual(text(plain["README.md"]).split("\n").slice(1));
  });

  it("takes only identifiers every system takes", () => {
    for (const good of ["com.ada.frog", "io.github.ada1.hop"])
      expect(identifierProblem(good)).toBeUndefined();
    for (const bad of [
      "frog",
      "com..frog",
      "com.1ada.frog",
      "com.ada.new",
      "com.ada.app",
      'com."a',
      "com.a-b",
      "com.a_b",
    ])
      expect(identifierProblem(bad), bad).toBeDefined();
    for (const [name, author] of [
      ["", ""],
      ["日本", "日本"],
      ["New", "App"],
      ["App", "1 2 3"],
    ])
      expect(
        identifierProblem(suggestedIdentifier({ name: name!, author: author! })),
      ).toBeUndefined();
    expect([productName("CON"), productName("..."), productName("Tim's: Game?")]).toEqual([
      "My App",
      "My App",
      "Tims Game",
    ]);
  });

  it("uses the versions the desktop app does", () => {
    const cargo = readFileSync("../desktop/src-tauri/Cargo.toml", "utf8");
    expect(cargo).toContain(`tauri = { version = "${TAURI.tauri}"`);
    expect(cargo).toContain(`tauri-build = { version = "${TAURI.build}"`);
    expect(cargo).toContain(`tauri-plugin-opener = "${TAURI.opener}"`);
    expect(readFileSync("../../pnpm-workspace.yaml", "utf8")).toMatch(
      new RegExp(`"@tauri-apps/cli": ["^~]*${TAURI.cli.replaceAll(".", "\\.")}`),
    );
  });
});

describe("Void app", () => {
  it("asks its own server, under a name that isn't the cloud id", async () => {
    const files = await voidFiles(inputFor(), APP);
    expect(dataIn(text(files["website/index.html"])).app).toEqual({
      id: "app-id",
      project: "app",
      site: "https://site.example",
      studio: "",
      scope: "profile",
    });
    expect(files).toHaveProperty(["routes/api/x/sprocket.cloud-blocks/[project].ts"]);
    expect(text(files["src/person.ts"])).toContain('const SITE = "https://site.example";');
    expect(everything(files)).not.toContain(CLOUD_ID);
    const journal = JSON.parse(text(files["db/migrations/meta/_journal.json"])) as {
      entries: { tag: string }[];
    };
    for (const { tag } of journal.entries)
      expect(files).toHaveProperty([`db/migrations/${tag}.sql`]);
  });

  it("says when nobody can sign in", async () => {
    const files = await voidFiles(inputFor());
    expect(dataIn(text(files["website/index.html"])).app).toBeUndefined();
    expect(text(files["README.md"])).toContain("without an app ID");
  });

  it("uses this repo's versions", () => {
    const catalog = readFileSync("../../pnpm-workspace.yaml", "utf8");
    expect(catalog).toContain(`\n  void: ${VOID.void}\n`);
    expect(catalog).toContain(`\n  vite-plus: ${VOID.vitePlus}\n`);
    expect(catalog).toContain(`\n  vite: ${VOID.vite}\n`);
    expect(catalog).toContain(`\n  typescript: ${VOID.typescript}\n`);
  });
});

describe("every export", () => {
  it("leaves out the cloud id, the sign-in, and how it was exported", async () => {
    for (const platform of PLATFORM_IDS) {
      const { name, contents } = await buildExport(
        "local",
        { ...projectWith(), assets: [] },
        { ...readChoices(undefined), platform },
      );
      const files = typeof contents === "string" ? { page: contents } : unzipSync(contents);
      const all = everything(files);
      expect(all, platform).not.toContain(CLOUD_ID);
      expect(all, platform).not.toContain("secret-address");
      expect(name).toBe(platform === "html" ? "Frog Hop.html" : `Frog Hop-${platform}.zip`);
      if (platform === "website" || platform === "itch")
        expect(files).toHaveProperty(["index.html"]);
    }
  });

  it("zips text and bytes", () => {
    const back = unzipSync(zipOf({ "a.txt": "héllo", "b/c.png": picture.bytes }));
    expect(text(back["a.txt"])).toBe("héllo");
    expect(back["b/c.png"]).toEqual(picture.bytes);
  });
});

describe("icons", () => {
  it("come in the sizes each system needs", async () => {
    const icon = defaultIcon(false, "#336699");
    expect(pngSize(await pngOf(icon, 180))).toEqual([180, 180]);
    const ico = await icoOf(icon);
    const count = new DataView(ico.slice().buffer).getUint16(4, true);
    const widths = Array.from({ length: count }, (_, i) => ico[6 + i * 16] || 256);
    expect(widths).toEqual([32, 16, 24, 48, 64, 256]);
    const icns = await icnsOf(icon);
    expect(text(icns.slice(0, 4))).toBe("icns");
    expect(new DataView(icns.slice().buffer).getUint32(4)).toBe(icns.length);
  });
});

describe("text", () => {
  it("is escaped for each format", () => {
    expect(JSON.parse(tomlString('a"b\\\n\x7f'))).toBe('a"b\\\n\x7f');
    expect(tomlString("a\nb\x7f")).toBe('"a\\nb\\u007f"');
    expect(markdownText("# `rm` <b>\n[x](y)")).toBe("\\# \\`rm\\` \\<b\\> \\[x\\]\\(y\\)");
    expect([slug("Frog's Hop!"), slug("99"), slug("Été")]).toEqual(["frog-s-hop", "app", "ete"]);
  });
});

describe("problems", () => {
  const problemsFor = (project: Project, choices: object = {}, cloud = false, signIn = false) =>
    exportProblems({
      project,
      details: appDetails(project),
      choices: { ...readChoices(undefined), ...choices },
      scripts: 0,
      extensions: [],
      cloud,
      signIn,
    });

  it("stop an export that can't work", () => {
    const errors = (project: Project, choices: object) =>
      problemsFor(project, choices).filter((p) => p.level === "error").length;
    expect(errors(projectWith(), {})).toBe(1);
    const base = errors(projectWith(), { platform: "app" });
    expect(errors(projectWith({ version: "1" }), { platform: "app" })).toBe(base + 1);
    expect(errors(projectWith({ identifier: "x y" }), { platform: "app" })).toBe(base + 1);
    expect(errors(projectWith(), { platform: "website", address: "nope" })).toBe(base + 1);
  });

  it("say when the icon is gone, and when cloud variables stay on the device", () => {
    const texts = (...args: Parameters<typeof problemsFor>) =>
      problemsFor(...args)
        .map((p) => p.text)
        .join("\n");
    expect(texts(projectWith({ icon: "asset:gone" }))).toContain("The icon isn't in Assets");
    expect(texts(projectWith(), { platform: "itch" }, true, true)).toContain("Cloud variables");
    expect(texts(projectWith(), { platform: "void" }, true, true)).not.toContain("Cloud variables");
  });
});
