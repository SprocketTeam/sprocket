import { describe, expect, test } from "vite-plus/test";
import {
  CORE_EXTENSIONS,
  checkValue,
  defineExtension,
  hostAllowed,
  scopedNetworkInfo,
  describeTestStep,
  itemsForPoint,
  manifestFingerprint,
  parseTests,
  schemaProblem,
  type Schema,
  missingRuntimePermissions,
  parsePanelView,
  parseWorkspaceOptions,
  parseSandboxMessage,
  resolveKeybinding,
  trustOf,
  validateManifest,
  withGrants,
} from "../src/index.ts";

const base = {
  id: "test.tools",
  name: "Tools",
  version: "1.0.0",
  publisher: "Test",
  description: "",
  module: "./tools",
  permissions: ["blocks", "commands"],
  contributes: {
    blocks: [
      {
        opcode: "hello",
        kind: "statement",
        text: "hello",
        icon: "bolt",
        doc: "",
        print: { code: "hello();" },
      },
    ],
    commands: [{ id: "greet", title: "Greet" }],
  },
};

const error = (input: unknown, options?: Parameters<typeof validateManifest>[1]) => {
  const result = validateManifest(input, options);
  return result.ok ? undefined : result.error;
};

describe("manifests", () => {
  test("a valid manifest keeps only what Sprocket knows", () => {
    const result = validateManifest({ ...base, builtIn: true, trusted: true, extra: 1 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).not.toHaveProperty("builtIn");
    expect(result.value).not.toHaveProperty("trusted");
    expect(result.value).not.toHaveProperty("extra");
  });

  test("every contribution needs its permission", () => {
    expect(error({ ...base, permissions: ["blocks"] })).toContain("`commands` permission");
    expect(error({ ...base, permissions: ["commands"] })).toContain("`blocks` permission");
  });

  test("permissions and contributions are the studio's own, or look like a point's name", () => {
    expect(error({ ...base, permissions: [...base.permissions, "use camera"] })).toContain(
      "use camera",
    );
    expect(error({ ...base, contributes: { ...base.contributes, "my-scripts": [] } })).toContain(
      "my-scripts",
    );
    expect(
      error({ ...base, contributes: { ...base.contributes, scripts: [{ id: "a" }] } }),
    ).toContain("`scripts` permission");
  });

  test("a command can say why it's disabled", () => {
    const command = { id: "greet", title: "Greet", when: "ready", disabledWhy: "Not ready." };
    const result = validateManifest({
      ...base,
      contributes: { ...base.contributes, commands: [command] },
    });
    expect(result.ok && result.value.contributes.commands?.[0]).toEqual(command);
    const long = { ...command, disabledWhy: "x".repeat(121) };
    expect(error({ ...base, contributes: { ...base.contributes, commands: [long] } })).toContain(
      "disabledWhy",
    );
  });

  test("a keybinding is a shortcut or one per platform", () => {
    const withKey = (keybinding: unknown) => ({
      ...base,
      contributes: { ...base.contributes, commands: [{ id: "greet", title: "Greet", keybinding }] },
    });
    const perPlatform = { default: "Ctrl+Alt+K", mac: "Mod+Alt+K", linux: "Ctrl+Shift+K" };
    const result = validateManifest(withKey(perPlatform));
    expect(result.ok && result.value.contributes.commands?.[0]?.keybinding).toEqual(perPlatform);
    expect(validateManifest(withKey("Mod+Shift+K")).ok).toBe(true);
    for (const bad of [
      "Mod+Shift+",
      { mac: "Mod+K" },
      { default: "Mod+K", ios: "Mod+K" },
      ["Mod+K"],
    ])
      expect(error(withKey(bad))).toContain("keybinding");
  });

  test("a keybinding resolves for each platform", () => {
    const binding = { default: "Ctrl+Alt+K", mac: "Mod+Alt+K" };
    expect(resolveKeybinding(binding, "mac")).toBe("Mod+Alt+K");
    expect(resolveKeybinding(binding, "win")).toBe("Ctrl+Alt+K");
    expect(resolveKeybinding(binding, "linux")).toBe("Ctrl+Alt+K");
    expect(resolveKeybinding("Mod+K", "win")).toBe("Mod+K");
  });

  test("c-blocks are for built-in extensions only", () => {
    const cBlock = { ...base.contributes.blocks[0], kind: "c-block" };
    const manifest = { ...base, contributes: { blocks: [cBlock] }, permissions: ["blocks"] };
    expect(error(manifest)).toContain("C-blocks");
    expect(validateManifest(manifest, { cBlocks: true }).ok).toBe(true);
  });

  test("every block needs an icon from the list", () => {
    const { icon: _, ...bare } = base.contributes.blocks[0]!;
    const withIcon = (block: object) => ({
      ...base,
      contributes: { blocks: [block] },
      permissions: ["blocks"],
    });
    expect(error(withIcon(bare))).toBe('`hello` needs an icon, like "bolt" or "timer".');
    expect(error(withIcon({ ...bare, icon: "rocket" }))).toContain("isn't in the list");
    expect(() =>
      defineExtension({ ...withIcon(bare), behaviors: {} } as unknown as Parameters<
        typeof defineExtension
      >[0]),
    ).toThrow("needs an icon");
  });

  test("status bar items only run their own commands or a few studio ones", () => {
    const item = (command: string) => ({
      ...base,
      permissions: [...base.permissions, "statusBar"],
      contributes: { ...base.contributes, statusBar: [{ id: "s", text: "s", command }] },
    });
    expect(validateManifest(item("greet")).ok).toBe(true);
    expect(validateManifest(item("run")).ok).toBe(true);
    expect(error(item("dev.freshStart"))).toContain("isn't one of its own");
  });

  test("themes only set listed tokens, to hex colors", () => {
    const theme = (extra: object) => ({
      ...base,
      permissions: ["themes"],
      contributes: { themes: [{ id: "t", label: "T", base: "dark", ...extra }] },
    });
    expect(validateManifest(theme({ ui: { primary: "#ff0000" } })).ok).toBe(true);
    expect(error(theme({ ui: { foreground: "#fff" } }))).toContain("isn't a theme color");
    expect(error(theme({ ui: { "font-family": "#fff" } }))).toContain("isn't a theme color");
    expect(error(theme({ ui: { primary: "red; background: url(x)" } }))).toContain("hex color");
    expect(error(theme({ blocks: { looks: "#fff" } }))).toContain("hex color");
  });

  test("keeps a changelog of Markdown text", () => {
    const kept = validateManifest({ ...base, changelog: "## 1.0.0\n\n- First release" });
    expect(kept.ok && kept.value.changelog).toBe("## 1.0.0\n\n- First release");
    expect(error({ ...base, changelog: 1 })).toContain("changelog");
    expect(error({ ...base, changelog: "x".repeat(50_001) })).toContain("changelog");
  });
});

describe("dependencies", () => {
  const withDependencies = (dependencies: unknown) =>
    validateManifest({
      id: base.id,
      name: "A",
      version: "1.0.0",
      publisher: "T",
      description: "",
      dependencies,
    });
  const problem = (dependencies: unknown) => {
    const result = withDependencies(dependencies);
    return result.ok ? undefined : result.error;
  };

  test("a manifest without them stays as it was, and so does its fingerprint", () => {
    const old = withDependencies(undefined);
    expect(old.ok && "dependencies" in old.value).toBe(false);
    expect(old.ok && manifestFingerprint(old.value)).not.toContain("dependencies");
  });

  test("keeps an id, a version, a source, and whether it's optional", () => {
    const list = [
      { id: "test.one", version: "^1.2.0", source: "https://x.test/one.js", extra: 1 },
      { id: "test.two", version: ">=1.0.0", source: "./two.js", optional: true },
      { id: "sprocket.networking", version: "1.0.0", optional: false },
    ];
    const result = withDependencies(list);
    expect(result.ok && result.value.dependencies).toEqual([
      { id: "test.one", version: "^1.2.0", source: "https://x.test/one.js" },
      { id: "test.two", version: ">=1.0.0", source: "./two.js", optional: true },
      { id: "sprocket.networking", version: "1.0.0" },
    ]);
  });

  test("a change to them needs a new review", () => {
    const one = withDependencies([{ id: "test.one", version: "1.0.0" }]);
    const two = withDependencies([{ id: "test.one", version: "^1.0.0" }]);
    expect(
      one.ok && two.ok && manifestFingerprint(one.value) === manifestFingerprint(two.value),
    ).toBe(false);
  });

  test("refuses what it can't install", () => {
    const one = { id: "test.one", version: "1.0.0" };
    expect(problem({})).toMatch(/a list/);
    expect(problem([{ version: "1.0.0" }])).toMatch(/needs an id/);
    expect(problem([{ ...one, id: base.id }])).toMatch(/itself/);
    expect(problem([one, one])).toMatch(/twice/);
    for (const version of ["1", "*", "1.x", "<2.0.0", "^1.0.0 || ^2.0.0", 1])
      expect(problem([{ ...one, version }]), String(version)).toMatch(/version/);
    for (const source of [
      "http://x.test/a.js",
      "javascript:alert(1)",
      "data:text/javascript,1",
      "//x.test/a.js",
      "\\\\x.test",
      5,
    ])
      expect(problem([{ ...one, source }]), String(source)).toMatch(/source/);
    expect(problem([{ ...one, optional: "yes" }])).toMatch(/optional/);
    expect(problem(Array.from({ length: 21 }, (_, i) => ({ ...one, id: `test.n${i}` })))).toMatch(
      /more than/,
    );
  });
});

describe("variable kinds", () => {
  const kinds = (variables: unknown, permissions = ["variables"]) => ({
    ...base,
    permissions,
    contributes: { variables },
  });
  const cloud = { id: "cloud", title: "Cloud variable", description: "Kept with your account." };

  test("an extension adds kinds of variable, behind the variables permission", () => {
    const result = validateManifest(kinds([cloud]));
    expect(result.ok && result.value.contributes.variables).toEqual([cloud]);
    expect(error(kinds([cloud], []))).toContain("`variables` permission");
    expect(error(kinds([{ ...cloud, id: "saved" }]))).toContain("lowercase letters and digits");
    expect(error(kinds([{ ...cloud, id: "Cloud" }]))).toContain("lowercase letters and digits");
    expect(error(kinds([{ ...cloud, title: "" }]))).toContain("needs a title");
  });

  test("its messages only reach its own kind's keys and its own part of the server", () => {
    expect(
      parseSandboxMessage({
        type: "variables-write",
        call: 1,
        kind: "cloud",
        values: { "$cloud:A.x": "1", "$cloud:A.y": null },
      }),
    ).toEqual({
      type: "variables-write",
      call: 1,
      kind: "cloud",
      values: { "$cloud:A.x": "1", "$cloud:A.y": null },
    });
    expect(
      parseSandboxMessage({
        type: "variables-write",
        call: 1,
        kind: "cloud",
        values: { "$saved:A.x": "1" },
      }),
    ).toBeUndefined();
    expect(parseSandboxMessage({ type: "variables-read", call: 1, kind: "Cloud" })).toBeUndefined();
    expect(
      parseSandboxMessage({ type: "account-fetch", call: 1, path: "/abc", method: "GET" }),
    ).toEqual({
      type: "account-fetch",
      call: 1,
      path: "/abc",
      method: "GET",
    });
    for (const path of ["/../academy", "/a?x=1", "//evil.com", "abc"])
      expect(
        parseSandboxMessage({ type: "account-fetch", call: 1, path, method: "GET" }),
      ).toBeUndefined();
    expect(
      parseSandboxMessage({ type: "account-fetch", call: 1, path: "/a", method: "DELETE" }),
    ).toBeUndefined();
  });
});

describe("grants", () => {
  const [pacer] = CORE_EXTENSIONS;

  test("contributions without a granted permission are left out", () => {
    expect(withGrants(pacer!, ["timers"]).blocks).toEqual([]);
    expect(withGrants(pacer!, ["blocks", "timers"]).blocks).toHaveLength(7);
  });

  test("runtime permissions that are missing", () => {
    expect(missingRuntimePermissions(pacer!, ["blocks"])).toEqual(["timers"]);
    expect(missingRuntimePermissions(pacer!, ["timers"])).toEqual([]);
  });

  test("built-ins say so", () => {
    expect(trustOf(pacer!)).toBe("built-in");
  });

  test("fingerprints ignore order", () => {
    const a = { permissions: ["blocks", "commands"] as const, contributes: { commands: [] } };
    const b = { permissions: ["commands", "blocks"] as const, contributes: { commands: [] } };
    expect(manifestFingerprint({ ...a, permissions: [...a.permissions] })).toBe(
      manifestFingerprint({ ...b, permissions: [...b.permissions] }),
    );
  });
});

describe("sandbox messages", () => {
  test("malformed messages are dropped", () => {
    expect(parseSandboxMessage(null)).toBeUndefined();
    expect(parseSandboxMessage({ type: "eval", code: "1" })).toBeUndefined();
    const tests = [{ name: "t", steps: [{ do: "expectOutput", toInclude: "hi" }] }];
    expect(parseSandboxMessage({ type: "app-test-files", call: 1, tests })).toEqual({
      type: "app-test-files",
      call: 1,
      tests,
    });
    expect(parseSandboxMessage({ type: "storage-get", call: "x", key: "k" })).toBeUndefined();
    expect(
      parseSandboxMessage({ type: "fetch", call: 1, url: "file:///etc/passwd" }),
    ).toBeUndefined();
    expect(
      parseSandboxMessage({ type: "fetch", call: 1, url: "javascript:alert(1)" }),
    ).toBeUndefined();
  });

  test("long text is cut short", () => {
    const message = parseSandboxMessage({
      type: "status-update",
      id: "s",
      update: { text: "x".repeat(500), color: "red" },
    });
    expect(message).toEqual({ type: "status-update", id: "s", update: { text: "x".repeat(80) } });
  });

  test("panels only take known parts", () => {
    expect(parsePanelView([{ type: "heading", text: "Hi" }, { type: "separator" }])).toHaveLength(
      2,
    );
    expect(parsePanelView([{ type: "html", html: "<script>" }])).toBeUndefined();
    expect(parsePanelView([{ type: "progress", value: 7 }])).toEqual([
      { type: "progress", value: 1 },
    ]);
  });

  test("steps hold their own parts, but not more steps", () => {
    const view = [
      {
        type: "steps",
        items: [
          {
            title: "Watch",
            done: true,
            parts: [
              { type: "video", url: "https://youtu.be/abc", title: "Watch" },
              { type: "choice", prompt: "Which?", choices: ["A", "B"], action: "answer:0" },
            ],
          },
        ],
      },
    ];
    expect(parsePanelView(view)).toEqual(view);
    const nested = [{ type: "steps", items: [{ title: "A", parts: view }] }];
    expect(parsePanelView(nested)).toBeUndefined();
    expect(parsePanelView([{ type: "video", url: "javascript:alert(1)" }])).toBeUndefined();
  });

  test("a choice only says it's right or wrong once one is picked", () => {
    const choice = { type: "choice", prompt: "?", choices: ["A", "B"], action: "a" };
    expect(parsePanelView([{ ...choice, correct: true }])).toEqual([choice]);
    expect(parsePanelView([{ ...choice, picked: 1, correct: false }])).toEqual([
      { ...choice, picked: 1, correct: false },
    ]);
    expect(parsePanelView([{ ...choice, once: true }])).toEqual([{ ...choice, once: true }]);
    expect(parsePanelView([{ ...choice, once: "yes" }])).toEqual([choice]);
    expect(parsePanelView([{ ...choice, choices: ["A"] }])).toBeUndefined();
  });

  test("grids take a header and rows of text or pass/fail marks, no wider than the header", () => {
    const grid = {
      type: "grid",
      columns: ["File", "Check", "Passed"],
      rows: [
        ["ada", { status: "passed", label: "Check: passed" }, "1/1"],
        ["bob", "isn't a Sprocket project."],
      ],
    };
    expect(parsePanelView([grid])).toEqual([grid]);
    expect(parsePanelView([{ ...grid, rows: [["a", "b", "c", "d"]] }])).toBeUndefined();
    expect(parsePanelView([{ ...grid, rows: [[{ status: "ok", label: "?" }]] }])).toBeUndefined();
    expect(parsePanelView([{ ...grid, csv: " Grades " }])).toEqual([{ ...grid, csv: "Grades" }]);
    expect(parsePanelView([{ ...grid, csv: 5 }])).toEqual([grid]);
  });

  test("path parts keep groups, statuses and actions", () => {
    const view = [
      {
        type: "path",
        groups: [
          {
            title: "Basics",
            items: [
              { label: "Hello", detail: "5 min", status: "done", action: "open:hello" },
              { label: "Soon", status: "soon" },
            ],
          },
        ],
      },
    ];
    expect(parsePanelView(view)).toEqual(view);
    const bad = [{ type: "path", groups: [{ title: "A", items: [{ label: "x", status: "?" }] }] }];
    expect(parsePanelView(bad)).toBeUndefined();
  });
});

describe("contribution points", () => {
  const point = {
    id: "recipes",
    title: "Recipes",
    action: "Add recipes",
    detail: "Its recipes show in the cookbook.",
    schema: {
      type: "object",
      required: ["id", "title", "steps"],
      additionalProperties: false,
      properties: {
        id: { type: "string" },
        title: { type: "string", minLength: 1, maxLength: 40 },
        steps: { type: "array", minItems: 1, items: { type: "string", maxLength: 200 } },
      },
    } satisfies Schema,
  };
  const definer = {
    id: "test.cookbook",
    name: "Cookbook",
    version: "1.0.0",
    publisher: "Test",
    description: "",
    permissions: [],
    contributionPoints: [point],
    contributes: {},
  };
  const recipe = { id: "toast", title: "Toast", steps: ["Toast the bread."] };
  const cook = (items: unknown[], permissions = ["recipes"]) => ({
    ...definer,
    id: "test.cook",
    contributionPoints: undefined,
    permissions,
    contributes: { recipes: items },
  });

  test("an extension defines a point with a schema", () => {
    const result = validateManifest(definer);
    expect(result.ok && result.value.contributionPoints).toEqual([point]);
  });

  test("a point can't take a studio name or use what the schema checker doesn't support", () => {
    expect(error({ ...definer, contributionPoints: [{ ...point, id: "blocks" }] })).toContain(
      "studio's own",
    );
    expect(
      error({ ...definer, contributionPoints: [{ ...point, schema: { pattern: "(a+)+$" } }] }),
    ).toContain("`pattern`");
  });

  test("adding to a point needs its permission, and an id per item", () => {
    expect(error(cook([recipe], []))).toContain("`recipes` permission");
    expect(error(cook([{ title: "No id" }]))).toContain("need an id");
    expect(error(cook([recipe, recipe]))).toContain("twice");
  });

  test("items are checked against the point's schema when it's known", () => {
    const points = [point];
    expect(error(cook([{ ...recipe, steps: [] }]), { points })).toBe(
      "Recipes: `toast`: steps can't be empty.",
    );
    const result = validateManifest(cook([{ ...recipe, extra: 1 }]), { points });
    expect(result.ok && result.value.contributes.recipes).toEqual([recipe]);
  });

  test("without the point, items are kept as they are and checked when it's read", () => {
    const result = validateManifest(cook([recipe, { id: "bad", title: "" }]));
    expect(result.ok && result.value.contributes.recipes?.length).toBe(2);
    const { items, problems } = itemsForPoint(point, [recipe, { id: "bad", title: "" }]);
    expect(items).toEqual([recipe]);
    expect(problems).toEqual(["`bad` needs `steps`."]);
  });

  test("withGrants drops a point's items without its permission", () => {
    const extension = { ...cook([recipe]), module: "", blocks: [], behaviors: {} };
    expect(withGrants(extension, []).contributes.recipes).toBeUndefined();
    expect(withGrants(extension, ["recipes"]).contributes.recipes).toEqual([recipe]);
  });
});

describe("schemas", () => {
  test("oneOf picks exactly one, and strips what that one doesn't know", () => {
    const schema: Schema = {
      oneOf: [
        { type: "object", required: ["a"], additionalProperties: false, properties: { a: {} } },
        { type: "object", required: ["b"], additionalProperties: false, properties: { b: {} } },
      ],
    };
    expect(checkValue({ a: 1, x: 2 }, schema)).toEqual({ ok: true, value: { a: 1 } });
    expect(checkValue({ a: 1, b: 2 }, schema).ok).toBe(false);
  });

  test("contains, maxSize and errorMessage", () => {
    const schema: Schema = {
      type: "array",
      contains: { const: "yes" },
      maxSize: 20,
      errorMessage: "needs a yes",
    };
    expect(checkValue(["no", "yes"], schema).ok).toBe(true);
    expect(checkValue(["no"], schema)).toMatchObject({ ok: false, message: "needs a yes" });
    expect(checkValue(["yes", "a long string here"], schema).ok).toBe(false);
  });

  test("schemas only use supported keywords", () => {
    expect(schemaProblem({ type: "object", properties: { a: { $ref: "#" } } })).toContain("$ref");
    expect(schemaProblem({ type: "date" })).toContain("type");
    expect(schemaProblem({ type: "string", maxLength: 5 })).toBeUndefined();
  });
});

describe("app tests", () => {
  test("a test is steps the studio knows, and steps read in plain words", () => {
    const tests = parseTests([
      {
        name: "Greets",
        steps: [
          { do: "press", node: "Hello" },
          { do: "expect", node: "Greeting", prop: "text", toBe: "Hi" },
        ],
      },
    ]);
    expect(tests?.[0]!.steps.map(describeTestStep)).toEqual([
      "Presses Hello",
      "Expects Greeting's text to be “Hi”",
    ]);
    expect(parseTests([{ name: "x", steps: [{ do: "eval", code: "alert(1)" }] }])).toBeUndefined();
    expect(
      parseTests([
        { name: "x", steps: [{ do: "expect", node: "A", prop: "text", toBe: "a", notToBe: "b" }] },
      ]),
    ).toBeUndefined();
  });

  test("game checks: the scene showing, and a count of clones or a range", () => {
    const steps = [
      { do: "expectScene", name: "Level 2" },
      { do: "expectClones", node: "Enemy", toBe: 1 },
      { do: "expectClones", node: "Enemy", atMost: 4 },
    ];
    expect(parseTests([{ name: "Game", steps }])?.[0]!.steps.map(describeTestStep)).toEqual([
      "Expects Level 2 to be showing",
      "Expects 1 clone of Enemy",
      "Expects at most 4 clones of Enemy",
    ]);
    const both = { do: "expectClones", node: "Enemy", toBe: 1, atLeast: 1 };
    expect(parseTests([{ name: "x", steps: [both] }])).toBeUndefined();
    const half = { do: "expectClones", node: "Enemy", toBe: 1.5 };
    expect(parseTests([{ name: "x", steps: [half] }])).toBeUndefined();
  });
});

describe("network hosts", () => {
  const net = { ...base, permissions: ["network"], contributes: {} };

  test("a manifest can limit network to some sites, and changing them needs a new review", () => {
    const checked = validateManifest({ ...net, hosts: ["Example.com", "localhost:*"] });
    expect(checked.ok && checked.value.hosts).toEqual(["example.com", "localhost:*"]);
    expect(validateManifest({ ...base, hosts: ["example.com"] })).toMatchObject({ ok: false });
    expect(validateManifest({ ...net, hosts: ["https://example.com"] })).toMatchObject({
      ok: false,
    });
    expect(validateManifest({ ...net, hosts: [] })).toMatchObject({ ok: false });
    const one = manifestFingerprint({
      permissions: ["network"],
      contributes: {},
      hosts: ["a.com"],
    });
    const two = manifestFingerprint({
      permissions: ["network"],
      contributes: {},
      hosts: ["b.com"],
    });
    expect(one).not.toBe(two);
  });

  test("hosts match a name, its subdomains with *., and a port or any port", () => {
    const hosts = ["sprocket.ethen.net", "*.sprocket.ethen.net", "localhost:*"];
    const ok = (url: string) => hostAllowed(new URL(url), hosts);
    expect(ok("https://sprocket.ethen.net/api/academy")).toBe(true);
    expect(ok("https://www.sprocket.ethen.net/")).toBe(true);
    expect(ok("http://localhost:3000/api")).toBe(true);
    expect(ok("http://localhost/")).toBe(true);
    expect(ok("https://evilsprocket.ethen.net/")).toBe(false);
    expect(ok("https://sprocket.ethen.net:8443/")).toBe(false);
    expect(ok("https://example.com/")).toBe(false);
    expect(hostAllowed(new URL("https://example.com"), undefined)).toBe(true);
    expect(scopedNetworkInfo(["localhost:*"])).toMatchObject({
      action: "Access localhost (any port)",
      risk: "medium",
    });
  });
});

describe("platforms", () => {
  test("keeps web, desktop or both, and leaves it out by default", () => {
    const plain = validateManifest(base);
    expect(plain.ok && "platforms" in plain.value).toBe(false);
    const both = validateManifest({ ...base, platforms: ["desktop", "web", "web"] });
    expect(both.ok && both.value.platforms).toEqual(["web", "desktop"]);
    const web = validateManifest({ ...base, platforms: ["web"] });
    expect(web.ok && web.value.platforms).toEqual(["web"]);
  });

  test("refuses anything else", () => {
    for (const platforms of [[], ["phone"], "web", [1]])
      expect(validateManifest({ ...base, platforms })).toMatchObject({ ok: false });
  });
});

describe("parseWorkspaceOptions", () => {
  const base = { id: "lesson", title: "Lesson", project: {} };

  test("keeps known side views once, in the order given", () => {
    const options = parseWorkspaceOptions({
      ...base,
      views: { sideViews: ["search", "nope", "explorer", "search"], menubar: false },
    });
    expect(options?.views).toEqual({ menubar: false, sideViews: ["search", "explorer"] });
  });

  test("keeps only extension ids", () => {
    const options = parseWorkspaceOptions({ ...base, extensions: ["acme.tools", "bad id", 3] });
    expect(options?.extensions).toEqual(["acme.tools"]);
  });

  test("leaves extensions out when not given", () => {
    expect(parseWorkspaceOptions(base)?.extensions).toBeUndefined();
  });
});
