import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { check, parseTypeScript, Runtime } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import { isPlanned, stripPlanned } from "../planned.ts";
import { playgroundCode } from "../playgrounds.ts";
import { AREAS, QUESTIONS } from "../src/lib/areas.ts";
import { MOVED, movedTo } from "../src/lib/moved.ts";

const root = join(import.meta.dirname, "../content/docs");
const pages = readdirSync(root, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".mdx"))
  .map((file) => ({ file, text: readFileSync(join(root, file), "utf8") }));

const examples = pages.flatMap(({ file, text }) =>
  playgroundCode(text).map((code, i) => ({ name: `${file} #${i + 1}`, code })),
);

/** A page's address: a folder in parentheses only groups pages. */
const addressOf = (file: string) =>
  "/" + file.replace(/\([^/]+\)\//g, "").replace(/(\/index)?\.mdx$/, "");

const addresses = new Set(["/", ...pages.map(({ file }) => addressOf(file))]);

describe("Playground examples run", () => {
  test("every Playground is found", () => {
    const tags = pages.reduce((n, { text }) => n + (text.match(/<Playground\b/g)?.length ?? 0), 0);
    expect(examples).toHaveLength(tags);
  });

  test.skipIf(!examples.length).each(examples)("$name", ({ code }) => {
    const parsed = parseTypeScript(code);
    expect(parsed.problem?.message).toBeUndefined();
    if (parsed.problem) return;
    expect(check(parsed.program).diagnostics.map((d) => d.message)).toEqual([]);
    const runtime = new Runtime(parsed.program, { print: () => {} });
    runtime.start();
    for (let i = 0; i < 600 && runtime.state !== "finished"; i++) runtime.tick(1 / 60);
    expect(runtime.errors.map((e) => e.message)).toEqual([]);
  });
});

describe("frontmatter", () => {
  test.each(pages)("$file quotes values with a colon", ({ text }) => {
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
    expect(front.split("\n").filter((line) => /^\w+: [^"'].*: /.test(line))).toEqual([]);
  });
});

describe("planned content", () => {
  test("a planned page keeps only its frontmatter in the build", () => {
    const page = "---\ntitle: AI blocks\nstatus: planned\n---\n\nSecret plans.\n";
    expect(isPlanned(page)).toBe(true);
    expect(stripPlanned(page)).not.toContain("Secret");
  });

  test("a <Planned> section leaves a ready page", () => {
    const page = "---\ntitle: Nodes\n---\n\nToday.\n\n<Planned>\nLater.\n</Planned>\n\nMore.\n";
    expect(stripPlanned(page)).toBe("---\ntitle: Nodes\n---\n\nToday.\n\n\n\nMore.\n");
  });

  test.each(pages.filter(({ text }) => !isPlanned(text)))(
    "$file links only to pages the build keeps",
    ({ file, text }) => {
      const planned = new Set(
        pages.filter((page) => isPlanned(page.text)).map((page) => addressOf(page.file)),
      );
      const links = [...stripPlanned(text).matchAll(/\]\((\/[^)#\s]*)/g)].map((m) => m[1]!);
      expect(
        links.filter((link) => planned.has(link)),
        relative(root, join(root, file)),
      ).toEqual([]);
    },
  );
});

describe("addresses", () => {
  test.each(pages)("$file links only to pages that exist", ({ text }) => {
    const links = [...text.matchAll(/(?:\]\(|href=")(\/[^)"#\s]*)/g)].map((m) => m[1]!);
    expect(links.filter((link) => !addresses.has(link) && !/\.\w+$/.test(link))).toEqual([]);
  });

  test("every moved page goes to one that exists, and nothing took its old address", () => {
    expect(Object.values(MOVED).filter((to) => !addresses.has(to))).toEqual([]);
    expect(Object.keys(MOVED).filter((from) => addresses.has(from))).toEqual([]);
    expect(movedTo("/accounts/plans/")).toBe("/support/plans");
    expect(movedTo("/accounts.md")).toBe("/support/sign-in.md");
    expect(movedTo("/index.md")).toBe("/get-started.md");
    expect(movedTo("/language")).toBeUndefined();
  });

  test("the home page links only to pages that exist", () => {
    const links = [...AREAS.flatMap((area) => [area, ...area.links]), ...QUESTIONS];
    expect(links.filter(({ href }) => !addresses.has(href.split("#")[0]!))).toEqual([]);
  });

  test("every page is in exactly one place in the sidebar", () => {
    const listed: string[] = [];
    const walk = (folder: string) => {
      const meta = readFileSync(join(root, folder, "meta.json"), "utf8");
      for (const item of (JSON.parse(meta) as { pages: string[] }).pages) {
        if (item.startsWith("---")) continue;
        const target = join(folder, item);
        if (existsSync(join(root, target, "meta.json"))) walk(target);
        else listed.push(`${target}.mdx`);
      }
    };
    walk("");
    expect(listed.toSorted()).toEqual(pages.map(({ file }) => file).toSorted());
  });
});
