/*
This oracle owns the promise that a project saved as repo files reads back as the same project,
checked on what `filesToProject(projectToFiles(project, assets))` returns. It owns
`src/project/git/tree.ts#projectToFiles` and `#filesToProject`, and `#fileTarget`, which says what
the diff view opens for each of those files.

```ts
filesToProject(projectToFiles(project, assets)) // → { project, assets }: the same, every number included
filesToProject(projectToFiles({ ...p, settings: { best: Infinity } })).project.settings.best // → Infinity
projectToFiles(filesToProject(files).project, filesToProject(files).assets) // → files, unchanged
filesToProject(filesWithOneBroken) // → throws TreeError: "scenes/Main/Player.node.json isn't valid JSON. …"
filesToProject(filesWithOneMissing) // → a project without it; only a missing sprocket.json throws
```

`best = Infinity` is how a learner starts a lowest-time score, and the number slot keeps it. JSON
has no Infinity, NaN, or -0: `JSON.stringify` writes the first two as `null` and the last as `0`, so
a project that holds one comes back as a different project, and its script prints `null`.

Three parts make the inverse hard. The names: every scene, node, folder, base, script file, style,
and asset is stored at a path named after it, made safe for a file system, so `Level/1` and
`Level:1`, or `Main` and `main`, need different paths. The split: nothing lists the files, so each
one's parent and order key have to bring the lists and the node trees back. The numbers: every
value in every file goes through JSON.

The laws:

- For every project the editor can hold, with any asset bytes, the files read back as the same
  project and the same bytes. ADR 0018 says `filesToProject` "is the exact inverse". Decision by
  GitHub 0xethen, 2026-12-18: Infinity, -Infinity, NaN, and -0 come back as themselves.
- For every such project, writing the read-back project again gives the same files, path for path
  and byte for byte, so a commit right after a checkout changes nothing.
- Neither call throws on such a project.
- When one JSON file that `projectToFiles` wrote isn't JSON, `filesToProject` throws a `TreeError`
  that names the file. When one is missing, the project opens without it, unless it's
  `sprocket.json`, which the error names. ADR 0018: a merge can leave files out, and what's left
  still opens.

How the oracle knows: a history picks a template and adds scenes with no nodes, folders (some
nested), script files whose program holds one number, styles, bases with scripts, settings,
props on a scene's root, and assets, with names drawn from awkward names and arbitrary text, and
numbers from all doubles. A base may have a child node, and half the histories hand the files
back as bytes, as a checkout does. The model is the project itself: the law is an inverse, so the owed
answer is the input. The driver writes the files, reads them back, and writes them again, and
records each result; the check compares the read-back project with the input, and the second
files with the first. For the damage law, the driver deletes one needed file or overwrites it with
`{`, records which, and the model says whether an error is owed, and the path in it. Template ids are random, so each template is built once and its ids renamed
in order, so a history means the same project in every run.

Limits: added scenes have no nodes, and node trees, instances, and modifiers come only from the
templates. A folder loop, which `folderPath` stops at, is not generated: the editor can't make
one. Autosave and Save write JSON with their own calls; this oracle drives only the repo files.
*/
import { b, type Program } from "@sprocket/lang";
import { differs, oracleProperty, pass, type Observation, type Verdict } from "@tanstack/oracles";
import fc from "fast-check";
import {
  fileTarget,
  filesToProject,
  kindOfPath,
  MANIFEST,
  projectToFiles,
  TreeError,
  type TreeFiles,
} from "../src/project/git/tree.ts";
import { migrateProject } from "../src/project/migrate.ts";
import type { Asset, BaseNode, NodeClassName, Project } from "../src/project/model.ts";
import { TEMPLATES } from "../src/project/templates.ts";

const AUTHORITY =
  "ADR 0018: `filesToProject` is the exact inverse of `projectToFiles`. Decision by GitHub 0xethen, 2026-12-18: saves keep Infinity, -Infinity, NaN, and -0.";

const ASSET_TYPES = ["image/png", "image/svg+xml", "image/jpeg", "audio/mpeg"] as const;
const BASE_TYPES = ["Sprite", "Label", "Button", "Node2D"] as const satisfies NodeClassName[];

type Edit =
  | { kind: "scene"; name: string; folder: number | null }
  | { kind: "folder"; name: string; parent: number | null }
  | { kind: "file"; name: string; folder: number | null; value: number }
  | { kind: "style"; name: string; folder: number | null; value: number }
  | {
      kind: "base";
      type: (typeof BASE_TYPES)[number];
      scripts: string[];
      child: boolean;
      value: number;
    }
  | { kind: "setting"; value: number }
  | { kind: "prop"; value: number }
  | { kind: "asset"; name: string; type: (typeof ASSET_TYPES)[number]; bytes: number[] };

interface History {
  template: number;
  edits: Edit[];
  /** A checkout hands the files over as bytes. */
  asBytes: boolean;
}

interface Plan {
  project: Project;
  assets: Record<string, Uint8Array>;
  asBytes: boolean;
}

// Names a person can type, and the ones that collide once made safe for a file system.
const name = fc.oneof(
  fc.constantFrom(
    "Main",
    "main",
    "Level/1",
    "Level:1",
    "a?b",
    "a*b",
    "...",
    "",
    " Spaced ",
    "é",
    "😀",
  ),
  fc.string({ unit: "binary", maxLength: 8 }),
);
const value = fc.double();
const index = fc.option(fc.nat({ max: 7 }), { nil: null });

const edit: fc.Arbitrary<Edit> = fc.oneof(
  fc.record({ kind: fc.constant("scene" as const), name, folder: index }),
  fc.record({ kind: fc.constant("folder" as const), name, parent: index }),
  fc.record({ kind: fc.constant("file" as const), name, folder: index, value }),
  fc.record({ kind: fc.constant("style" as const), name, folder: index, value }),
  fc.record({
    kind: fc.constant("base" as const),
    type: fc.constantFrom(...BASE_TYPES),
    scripts: fc.array(name, { maxLength: 3 }),
    child: fc.boolean(),
    value,
  }),
  fc.record({ kind: fc.constant("setting" as const), value }),
  fc.record({ kind: fc.constant("prop" as const), value }),
  fc.record({
    kind: fc.constant("asset" as const),
    name,
    type: fc.constantFrom(...ASSET_TYPES),
    bytes: fc.array(fc.nat({ max: 255 }), { maxLength: 6 }),
  }),
);

const arbitrary: fc.Arbitrary<History> = fc.record({
  template: fc.nat({ max: TEMPLATES.length - 1 }),
  edits: fc.array(edit, { maxLength: 10 }),
  asBytes: fc.boolean(),
});

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

function renameIds<T>(tree: T, ids: Map<string, string>): T {
  if (typeof tree === "string")
    return tree.replace(UUID, (id) => {
      if (!ids.has(id)) ids.set(id, `id${ids.size + 1}`);
      return ids.get(id)!;
    }) as T;
  if (Array.isArray(tree)) return tree.map((x) => renameIds(x, ids)) as T;
  if (tree && typeof tree === "object")
    return Object.fromEntries(
      Object.entries(tree).map(([k, v]) => [renameIds(k, ids), renameIds(v, ids)]),
    ) as T;
  return tree;
}

// Built once: a template's ids are random, and a history must mean one project.
const templates = TEMPLATES.map((t) => renameIds(migrateProject(t.make()), new Map()));

const program = (id: string, number: number): Program =>
  b.program({
    globals: [
      {
        kind: "let",
        id: `${id}-let`,
        name: "best",
        type: { kind: "number" },
        value: { kind: "number", id: `${id}-value`, value: number },
      },
    ],
  });

function resolve(history: History): Plan {
  const project = structuredClone(templates[history.template]!);
  const assets: Record<string, Uint8Array> = {};
  const folders = (project.folders ??= []);
  const pick = (i: number | null) =>
    i === null || !folders.length ? {} : { folder: folders[i % folders.length]!.id };
  history.edits.forEach((e, i) => {
    const id = `edit${i}`;
    switch (e.kind) {
      case "scene":
        project.scenes.push({ id, name: e.name, root: null, settings: {}, ...pick(e.folder) });
        break;
      case "folder": {
        const parent =
          e.parent === null || !folders.length ? undefined : folders[e.parent % folders.length]!.id;
        folders.push({ id, name: e.name, ...(parent && { parent }) });
        break;
      }
      case "file":
        (project.files ??= []).push({
          id,
          name: e.name,
          program: program(id, e.value),
          ...pick(e.folder),
        });
        break;
      case "style":
        (project.styles ??= []).push({
          id,
          name: e.name,
          props: { opacity: e.value },
          ...pick(e.folder),
        });
        break;
      case "base": {
        const bases = (project.bases ??= []);
        if (bases.some((base) => base.type === e.type)) break;
        const base: BaseNode = {
          id,
          type: e.type,
          name: e.type,
          props: { custom: e.value },
          children: e.child
            ? [
                {
                  id: `${id}c`,
                  type: "Sprite",
                  name: "Child",
                  props: { custom: e.value },
                  children: [],
                },
              ]
            : [],
          scripts: e.scripts.map((n, j) => ({
            id: `${id}s${j}`,
            name: n,
            program: program(`${id}s${j}`, e.value),
          })),
        };
        bases.push(base);
        break;
      }
      case "setting":
        project.settings[`custom${i}`] = e.value;
        break;
      case "prop": {
        const root = project.scenes.find((s) => s.root)?.root;
        if (root) root.props[`custom${i}`] = e.value;
        break;
      }
      case "asset": {
        const asset: Asset = { id, name: e.name, type: e.type, size: e.bytes.length };
        (project.assets ??= []).push(asset);
        assets[id] = Uint8Array.from(e.bytes);
        break;
      }
    }
  });
  if (!folders.length) delete project.folders;
  return { project, assets, asBytes: history.asBytes };
}

const bytes = (assets: Record<string, Uint8Array>) =>
  Object.fromEntries(Object.entries(assets).map(([id, a]) => [id, Array.from(a)]));
const fileData = (files: TreeFiles) =>
  Object.fromEntries(
    Object.entries(files).map(([path, f]) => [path, typeof f === "string" ? f : Array.from(f)]),
  );

// The law is an inverse, so the owed answer is the input itself.
const model = (plan: Plan) => ({ project: plan.project, assets: bytes(plan.assets) });

const asBytes = (files: TreeFiles): TreeFiles =>
  Object.fromEntries(
    Object.entries(files).map(([path, f]) => [
      path,
      typeof f === "string" ? new TextEncoder().encode(f) : f,
    ]),
  );

function driver(plan: Plan, observe: (checkpoint: string, value: unknown) => void) {
  try {
    const files = projectToFiles(plan.project, plan.assets);
    observe("files", fileData(files));
    const back = filesToProject(plan.asBytes ? asBytes(files) : files);
    observe("project", back.project);
    observe("assets", bytes(back.assets));
    observe("files again", fileData(projectToFiles(back.project, back.assets)));
  } catch (error) {
    observe("error", error instanceof Error ? error : new Error(String(error)));
  }
}

const seen = (trace: ReadonlyArray<Observation>, checkpoint: string) =>
  trace.find((o) => o.checkpoint === checkpoint)?.value;

const unsafeNumber = (n: number) => !Number.isFinite(n) || Object.is(n, -0);

function reached(plan: Plan): string[] {
  const states: string[] = [];
  const numbers = [
    ...Object.values(plan.project.settings),
    ...(plan.project.styles ?? []).map((s) => s.props.opacity),
    ...(plan.project.bases ?? []).map((base) => base.props.custom),
  ];
  if (numbers.some((n) => typeof n === "number" && unsafeNumber(n)))
    states.push("a number JSON can't hold");
  const names = plan.project.scenes.map((s) => s.name);
  if (
    names.some((n, i) =>
      names.some((m, j) => i !== j && n !== m && n.toLowerCase() === m.toLowerCase()),
    )
  )
    states.push("scenes whose names differ only in case");
  if (plan.project.folders?.some((f) => f.parent)) states.push("a folder in a folder");
  if (plan.project.bases?.some((base) => (base.scripts?.length ?? 0) > 1))
    states.push("a base with two scripts");
  if (Object.values(plan.assets).some((a) => a.length)) states.push("asset bytes");
  if (plan.asBytes) states.push("files read as bytes");
  if (plan.project.bases?.some((base) => base.children.length)) states.push("a base with a child");
  return states;
}

const STATES = [
  "a number JSON can't hold",
  "scenes whose names differ only in case",
  "a folder in a folder",
  "a base with two scripts",
  "asset bytes",
  "files read as bytes",
  "a base with a child",
];

const constructed = [
  {
    name: "Infinity, -Infinity, NaN, and -0 in settings",
    enters: ["a number JSON can't hold"],
    build: (h: History): History => ({
      ...h,
      edits: [
        ...h.edits.slice(0, 6),
        ...[Infinity, -Infinity, NaN, -0].map((v): Edit => ({ kind: "setting", value: v })),
      ],
    }),
  },
  {
    name: "scenes Main and main",
    enters: ["scenes whose names differ only in case"],
    build: (h: History): History => ({
      ...h,
      edits: [
        ...h.edits.slice(0, 8),
        { kind: "scene", name: "Main", folder: null },
        { kind: "scene", name: "main", folder: null },
      ],
    }),
  },
  {
    name: "a folder in a folder, holding a file",
    enters: ["a folder in a folder"],
    build: (h: History): History => ({
      ...h,
      edits: [
        ...h.edits.slice(0, 7),
        { kind: "folder", name: "Level:1", parent: null },
        { kind: "folder", name: "Level/1", parent: 0 },
        { kind: "file", name: "main", folder: 1, value: 1 },
      ],
    }),
  },
  {
    name: "a base with scripts named alike",
    enters: ["a base with two scripts", "a base with a child"],
    build: (h: History): History => ({
      ...h,
      template: 0,
      edits: [
        ...h.edits.filter((e) => e.kind !== "base").slice(0, 9),
        { kind: "base", type: "Sprite", scripts: ["Move", "move", "a?b"], child: true, value: 2 },
      ],
    }),
  },
  {
    name: "files read as bytes",
    enters: ["files read as bytes"],
    build: (h: History): History => ({ ...h, asBytes: true }),
  },
  {
    name: "an image's bytes",
    enters: ["asset bytes"],
    build: (h: History): History => ({
      ...h,
      edits: [
        ...h.edits.slice(0, 9),
        { kind: "asset", name: "cat.png", type: "image/png", bytes: [137, 80, 78, 71] },
      ],
    }),
  },
];

const histories = {
  arbitrary,
  states: STATES,
  runs: 50,
  fixedSeeds: [20261218],
  constructed,
};

const errorCheck = (trace: ReadonlyArray<Observation>, law: string): Verdict | undefined => {
  const error = seen(trace, "error");
  return error === undefined ? undefined : differs("error", law, error, undefined, "a call threw");
};

oracleProperty({
  id: "files read back as the same project",
  owns: ["src/project/git/tree.ts#projectToFiles", "src/project/git/tree.ts#filesToProject"],
  law: {
    statement:
      "For every project the editor can hold, with any asset bytes, filesToProject(projectToFiles(project, assets)) gives back the same project, every number included (Infinity, -Infinity, NaN, and -0), and the same bytes.",
    authority: AUTHORITY,
    limits:
      "Added scenes have no nodes; node trees, instances, and modifiers come only from the templates. Folder loops aren't generated. Autosave and Save aren't driven.",
  },
  histories,
  resolve,
  reached,
  model,
  driver,
  check: (_plan, trace, expected) =>
    errorCheck(trace, "files read back as the same project") ??
    differs(
      "project",
      "files read back as the same project",
      seen(trace, "project"),
      expected.project,
    ) ??
    differs(
      "assets",
      "files read back as the same project",
      seen(trace, "assets"),
      expected.assets,
    ) ??
    pass,
  calibrations: [
    {
      name: "Infinity read back as null",
      law: "files read back as the same project",
      history: { constructed: "Infinity, -Infinity, NaN, and -0 in settings" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "project"
            ? { ...o, value: JSON.parse(JSON.stringify(o.value)) as unknown }
            : o,
        ),
    },
    {
      name: "an image's bytes lost",
      law: "files read back as the same project",
      history: { constructed: "an image's bytes" },
      corrupt: (trace) => trace.map((o) => (o.checkpoint === "assets" ? { ...o, value: {} } : o)),
    },
  ],
});

oracleProperty({
  id: "files written again are the same files",
  owns: ["src/project/git/tree.ts#projectToFiles", "src/project/git/tree.ts#filesToProject"],
  law: {
    statement:
      "For every project the editor can hold, projectToFiles of the project that filesToProject reads back gives the same paths with the same contents, so a commit right after a checkout changes nothing.",
    authority: `${AUTHORITY} The round trip both ways is also stated by apps/studio/tests/gitTree.test.ts ("round-trips").`,
    limits: "As for the first law.",
  },
  histories,
  resolve,
  reached,
  model,
  driver,
  check: (_plan, trace) =>
    errorCheck(trace, "files written again are the same files") ??
    differs(
      "files again",
      "files written again are the same files",
      seen(trace, "files again"),
      seen(trace, "files"),
    ) ??
    pass,
  calibrations: [
    {
      name: "a file lost on the second write",
      law: "files written again are the same files",
      history: { constructed: "scenes Main and main" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "files again"
            ? {
                ...o,
                value: Object.fromEntries(
                  Object.entries(o.value as Record<string, unknown>).slice(1),
                ),
              }
            : o,
        ),
    },
  ],
});

oracleProperty({
  id: "saving and reading don't throw",
  owns: ["src/project/git/tree.ts#projectToFiles", "src/project/git/tree.ts#filesToProject"],
  law: {
    statement:
      "For every project the editor can hold, projectToFiles and filesToProject return without throwing.",
    authority: `${AUTHORITY} Both return a value for a valid project, so they don't throw on one.`,
    limits:
      "As for the first law. Files that a person edited by hand, which can fail with a TreeError, aren't generated.",
  },
  histories,
  resolve,
  reached,
  model,
  driver,
  check: (_plan, trace) =>
    errorCheck(trace, "saving and reading don't throw") ??
    (seen(trace, "files again") === undefined
      ? differs(
          "files again",
          "saving and reading don't throw",
          undefined,
          "the files written again",
          "the driver didn't finish",
        )
      : undefined) ??
    pass,
  calibrations: [
    {
      name: "reading throws",
      law: "saving and reading don't throw",
      history: { constructed: "a folder in a folder, holding a file" },
      driver: (_plan, observe) => observe("error", new Error("filesToProject threw")),
    },
  ],
});

type Target = { kind: string; id: string };

// What a person can open as code or as a style: each script, style, scene, and node, once.
function targetsOf(project: Project): string[] {
  const targets: Target[] = [];
  const add = (kind: string, id: string) => targets.push({ kind, id });
  const walk = (node: { id: string; children?: { id: string }[] }) => {
    add("node", node.id);
    node.children?.forEach(walk);
  };
  for (const scene of project.scenes) {
    add("scene", scene.id);
    if (scene.root) walk(scene.root);
  }
  for (const base of project.bases ?? []) base.scripts?.forEach((s) => add("script", s.id));
  project.files?.forEach((f) => add("script", f.id));
  project.styles?.forEach((s) => add("style", s.id));
  return targets.map((t) => `${t.kind} ${t.id}`).sort();
}

const TARGET_LAW = "a changed file opens what it holds";

oracleProperty({
  id: TARGET_LAW,
  owns: ["src/project/git/tree.ts#fileTarget"],
  law: {
    statement:
      "For every project the editor can hold, fileTarget over the files that projectToFiles writes names each scene, node, script, and style exactly once, by its id, as text or as bytes. It names nothing for any other file, for a file with no content, or for one that isn't JSON.",
    authority:
      "fileTarget's comment in src/project/git/tree.ts: what a changed file is in the project, for showing its diff in words or as code. ADR 0018: each of these has one file.",
    limits: "As for the first law.",
  },
  histories,
  resolve,
  reached,
  model: (plan) => ({ targets: targetsOf(plan.project) }),
  driver: (plan, observe) => {
    try {
      const written = projectToFiles(plan.project, plan.assets);
      const files = plan.asBytes ? asBytes(written) : written;
      const named: string[] = [];
      const wrong: string[] = [];
      for (const [path, content] of Object.entries(files)) {
        const target = fileTarget(path, content);
        if (target) named.push(`${target.kind} ${target.id}`);
        if (fileTarget(path, undefined) || fileTarget(path, "{")) wrong.push(path);
      }
      observe("targets", named.sort());
      observe("targets without content", wrong);
      observe(
        "unknown kinds",
        Object.keys(files).filter((path) => !kindOfPath(path)),
      );
    } catch (error) {
      observe("error", error instanceof Error ? error : new Error(String(error)));
    }
  },
  check: (_plan, trace, expected) =>
    errorCheck(trace, TARGET_LAW) ??
    differs("targets", TARGET_LAW, seen(trace, "targets"), expected.targets) ??
    differs("targets without content", TARGET_LAW, seen(trace, "targets without content"), []) ??
    differs("unknown kinds", TARGET_LAW, seen(trace, "unknown kinds"), []) ??
    pass,
  calibrations: [
    {
      name: "a base's script isn't named",
      law: TARGET_LAW,
      history: { constructed: "a base with scripts named alike" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "targets"
            ? { ...o, value: (o.value as string[]).filter((t) => t !== "script edit9s0") }
            : o,
        ),
    },
    {
      name: "a broken file names something",
      law: TARGET_LAW,
      history: { constructed: "scenes Main and main" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "targets without content" ? { ...o, value: ["sprocket.json"] } : o,
        ),
    },
  ],
});

// A damaged checkout: one file the project needs is gone, or isn't JSON.
interface Damage {
  history: History;
  kind: "missing" | "not JSON";
  target: "any" | "scene" | "base script";
  pick: number;
}

const damageArbitrary: fc.Arbitrary<Damage> = fc.record({
  history: arbitrary,
  kind: fc.constantFrom("missing" as const, "not JSON" as const),
  target: fc.constantFrom("any" as const, "scene" as const, "base script" as const),
  pick: fc.nat({ max: 50 }),
});

const baseScript = (path: string) => path.startsWith("bases/") && path.endsWith(".blocks.json");

// Asset bytes are optional, so only the JSON files count as needed.
function damagedDriver(
  plan: Plan & Omit<Damage, "history">,
  observe: (checkpoint: string, value: unknown) => void,
) {
  const files = projectToFiles(plan.project, plan.assets);
  const needed = Object.keys(files)
    .filter((path) => !path.startsWith("assets/"))
    .filter(
      (path) =>
        plan.target === "any" ||
        (plan.target === "scene" ? path.startsWith("scenes/") : baseScript(path)),
    )
    .sort();
  const path = needed.length ? needed[plan.pick % needed.length]! : null;
  observe("damaged", path);
  if (path === null) return;
  if (plan.kind === "missing") delete files[path];
  else files[path] = "{";
  try {
    filesToProject(files);
    observe("thrown", null);
  } catch (error) {
    observe("thrown", {
      treeError: error instanceof TreeError,
      message: String((error as Error).message),
    });
  }
}

// Only sprocket.json has to be there; whatever is there has to be JSON.
function damagedModel(
  plan: Pick<Damage, "kind">,
  trace: ReadonlyArray<Observation>,
): { names: string | null } | null {
  const path = seen(trace, "damaged") as string | null;
  if (path === null) return null;
  return { names: plan.kind === "not JSON" || path === MANIFEST ? path : null };
}

oracleProperty({
  id: "a damaged checkout names the file or opens without it",
  owns: ["src/project/git/tree.ts#projectToFiles", "src/project/git/tree.ts#filesToProject"],
  law: {
    statement:
      "For every project the editor can hold, if one JSON file that projectToFiles wrote isn't JSON, or is a missing sprocket.json, filesToProject throws a TreeError whose message names that file's path. If any other one is missing, it doesn't throw.",
    authority:
      "ADR 0018: what a merge leaves out still opens. The TreeError messages in src/project/git/tree.ts (`${path} is missing.`, `${path} isn't valid JSON. Fix it or discard the change.`), which the Source Control panel shows.",
    limits:
      "One file is damaged at a time. Asset bytes are optional, so a missing asset file isn't damage.",
  },
  histories: {
    arbitrary: damageArbitrary,
    states: ["a base's script file damaged", "a scene file damaged"],
    runs: 50,
    fixedSeeds: [20261218],
    constructed: [
      {
        name: "a base's script file missing",
        enters: ["a base's script file damaged"],
        build: (d: Damage): Damage => ({
          ...d,
          kind: "missing",
          target: "base script",
          history: {
            ...d.history,
            edits: [
              ...d.history.edits.filter((e) => e.kind !== "base").slice(0, 9),
              { kind: "base", type: "Sprite", scripts: ["Move"], child: false, value: 1 },
            ],
          },
        }),
      },
      {
        name: "a scene file that isn't JSON",
        enters: ["a scene file damaged"],
        build: (d: Damage): Damage => ({
          ...d,
          kind: "not JSON",
          target: "scene",
          pick: 0,
          history: {
            ...d.history,
            template: 0,
            edits: [{ kind: "scene", name: "A", folder: null }],
          },
        }),
      },
    ],
  },
  resolve: (d) => ({ ...resolve(d.history), kind: d.kind, target: d.target, pick: d.pick }),
  reached: (_plan, trace) => {
    const path = seen(trace, "damaged") as string | null;
    if (path === null) return [];
    if (baseScript(path)) return ["a base's script file damaged"];
    return path.startsWith("scenes/") ? ["a scene file damaged"] : [];
  },
  model: damagedModel,
  driver: damagedDriver,
  check: (_plan, trace, expected) => {
    const law = "a damaged checkout names the file or opens without it";
    if (expected === null) return pass;
    const thrown = seen(trace, "thrown") as { treeError: boolean; message: string } | null;
    return (
      differs(
        "thrown",
        law,
        thrown === null ? "no error" : thrown.treeError ? "a TreeError" : "another error",
        expected.names === null ? "no error" : "a TreeError",
      ) ??
      (expected.names === null ? pass : undefined) ??
      differs(
        "thrown",
        law,
        thrown!.message.includes(expected.names!),
        true,
        `the message doesn't name ${expected.names}`,
      ) ??
      pass
    );
  },
  calibrations: [
    {
      name: "the message names no file",
      law: "a damaged checkout names the file or opens without it",
      history: { constructed: "a scene file that isn't JSON" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "thrown"
            ? { ...o, value: { treeError: true, message: "Something went wrong." } }
            : o,
        ),
    },
  ],
});
