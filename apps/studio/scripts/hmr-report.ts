// Which source edits make the dev server reload the whole page, and why.
// Builds the client module graph with Vite and replays its update propagation for every file in src.
// `vpr studio#hmr-report [--why src/some/file.ts] [--list] [--json out.json]`
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, type EnvironmentModuleNode } from "vite-plus";

const root = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i < 0 ? undefined : (args[i + 1] ?? "");
};
const why = flag("--why");
const jsonOut = flag("--json");
const list = args.includes("--list");

// Desktop mode skips Void's Worker plugin, which needs a Cloudflare runtime.
process.env.SPROCKET_DESKTOP = "1";

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createNetServer();
    server.listen(0, () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });

const server = await createServer({
  root,
  mode: "desktop",
  logLevel: "error",
  server: { middlewareMode: true, ws: { port: await freePort() }, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const env = server.environments.client;

const queue = ["virtual:tanstack-start-client-entry", "/src/router.tsx"];
const seen = new Set<string>();
let failed = 0;
while (queue.length) {
  const url = queue.shift()!;
  if (seen.has(url)) continue;
  seen.add(url);
  try {
    await env.transformRequest(url);
  } catch (error) {
    if (failed++ < 5) console.error("Couldn't transform", url, String(error).slice(0, 200));
    continue;
  }
  const mod = await env.moduleGraph.getModuleByUrl(url);
  for (const dep of mod?.importedModules ?? [])
    if (!dep.file?.includes("/node_modules/")) queue.push(dep.url);
}

const src = join(root, "src") + "/";
const short = (file: string) =>
  file.startsWith(root)
    ? relative(root, file)
    : file.replace(/^.*\/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?/, "~");
const modules = [...env.moduleGraph.idToModuleMap.values()].filter((m) => m.file);
const isSource = (m: EnvironmentModuleNode) =>
  m.file!.startsWith(src) && /\.(tsx?|jsx?)$/.test(m.file!) && !m.file!.endsWith(".d.ts");

const sourceOf = new Map<string, string>();
const read = (file: string) => {
  if (!sourceOf.has(file)) sourceOf.set(file, readFileSync(file, "utf8"));
  return sourceOf.get(file)!;
};

// A module that accepts its own update only to reload the page is no boundary at all.
const reloadsOnAccept = (m: EnvironmentModuleNode) =>
  m.file!.startsWith(src) &&
  /import\.meta\.hot\??\.accept\(\s*\(\)\s*=>\s*(?:window\.)?location\.reload/.test(read(m.file!));

// Deps a module accepts only to reload; Vite has already put their resolved URLs in the code.
const reloadingDeps = (m: EnvironmentModuleNode) => {
  const urls = new Set<string>();
  const code = m.transformResult?.code ?? "";
  const accepts =
    /\.accept\(\s*(\[[^\]]*\]|"[^"]*")\s*,\s*\(\)\s*=>\s*(?:window\.)?location\.reload/g;
  for (const match of code.matchAll(accepts))
    for (const url of match[1]!.matchAll(/"([^"]*)"/g)) urls.add(url[1]!);
  return urls;
};

// React Refresh accepts a .tsx module only while all its exports are components; otherwise it
// invalidates at runtime and the update moves on to the importers.
const nonComponentExports = (file: string) => {
  const code = read(file);
  const names = [
    ...code.matchAll(
      /^export\s+(?:async\s+)?(?:const|let|var|function\*?|class|enum)\s+([\w$]+)/gm,
    ),
  ].map((m) => m[1]!);
  for (const m of code.matchAll(/^export\s*\{([^}]*)\}/gm))
    for (const part of m[1]!.split(",")) {
      const name = part.trim();
      if (name && !name.startsWith("type ")) names.push(name.split(/\s+as\s+/).pop()!);
    }
  if (/^export\s+\*/m.test(code)) names.push("*");
  return names.filter((n) => n === "*" || !/^[A-Z]/.test(n) || /^[A-Z][A-Z0-9_]+$/.test(n));
};
const refreshInvalidates = (m: EnvironmentModuleNode) =>
  m.isSelfAccepting === true &&
  m.file!.endsWith(".tsx") &&
  m.file!.startsWith(src) &&
  nonComponentExports(m.file!).length > 0;

interface Boundary {
  module: EnvironmentModuleNode;
  via: EnvironmentModuleNode;
}

type Outcome =
  | { kind: "hot"; boundaries: Boundary[] }
  | { kind: "reload"; cause: string; chain: EnvironmentModuleNode[] };

// Vite's propagateUpdate, plus the ways a found boundary still ends in a reload.
function propagate(
  node: EnvironmentModuleNode,
  traversed: Set<EnvironmentModuleNode>,
  boundaries: Boundary[],
  chain: EnvironmentModuleNode[],
): EnvironmentModuleNode[] | null {
  if (traversed.has(node)) return null;
  traversed.add(node);
  if (node.isSelfAccepting === undefined) return null;
  if (node.isSelfAccepting && !refreshInvalidates(node)) {
    boundaries.push({ module: node, via: node });
    return null;
  }
  if (!node.importers.size) return chain;
  for (const importer of node.importers) {
    if (importer.acceptedHmrDeps.has(node)) {
      boundaries.push({ module: importer, via: node });
      continue;
    }
    if (!chain.includes(importer)) {
      const dead = propagate(importer, traversed, boundaries, [...chain, importer]);
      if (dead) return dead;
    }
  }
  return null;
}

const endsInReload = ({ module, via }: Boundary) =>
  module === via ? reloadsOnAccept(module) : reloadingDeps(module).has(via.url);

function outcome(m: EnvironmentModuleNode): Outcome {
  const boundaries: Boundary[] = [];
  const dead = propagate(m, new Set(), boundaries, [m]);
  if (dead)
    return { kind: "reload", cause: `no boundary up to ${short(dead.at(-1)!.file!)}`, chain: dead };
  const reloader = boundaries.find(endsInReload);
  if (reloader) {
    const { module, via } = reloader;
    const chain = [...(pathTo(m, via) ?? [m]), ...(module === via ? [] : [module])];
    return { kind: "reload", cause: `reload-accept in ${short(module.file!)}`, chain };
  }
  return { kind: "hot", boundaries };
}

// Shortest importer path from a module up to a boundary, stopping at other boundaries.
function pathTo(from: EnvironmentModuleNode, to: EnvironmentModuleNode) {
  const previous = new Map<EnvironmentModuleNode, EnvironmentModuleNode>();
  const todo = [from];
  const visited = new Set(todo);
  while (todo.length) {
    const node = todo.shift()!;
    if (node === to) {
      const path = [node];
      while (previous.has(path[0]!)) path.unshift(previous.get(path[0]!)!);
      return path;
    }
    if (node !== from && node.isSelfAccepting) continue;
    for (const importer of node.importers)
      if (!visited.has(importer)) {
        visited.add(importer);
        previous.set(importer, node);
        todo.push(importer);
      }
  }
  return null;
}

const sources = modules.filter(isSource);
const results = sources.map((m) => ({ module: m, ...outcome(m) }));
const reloads = results.filter((r) => r.kind === "reload");
const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter(
  (f) => /\.(tsx?|jsx?)$/.test(f) && !f.endsWith(".d.ts"),
);

console.log(
  `Client modules from src: ${sources.length} (of ${files.length} files; the rest are server-only or unused)`,
);
console.log(`Self-accepting: ${sources.filter((m) => m.isSelfAccepting).length}`);
console.log(`Edits that reload the page: ${reloads.length}`);
const byCause = new Map<string, typeof reloads>();
for (const r of reloads)
  if (r.kind === "reload") byCause.set(r.cause, [...(byCause.get(r.cause) ?? []), r]);
for (const [cause, rs] of [...byCause].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`\n${rs.length}  ${cause}`);
  // Which import of the dead end or reloader carries them, to show where a chain could break.
  const via = new Map<string, number>();
  for (const r of rs) {
    if (r.kind !== "reload") continue;
    const hop = r.chain.at(-2);
    const key = hop ? short(hop.file!) : "(the module itself)";
    via.set(key, (via.get(key) ?? 0) + 1);
  }
  for (const [hop, n] of [...via].sort((a, b) => b[1] - a[1])) console.log(`    ${n}  via ${hop}`);
  if (list)
    for (const r of rs)
      if (r.kind === "reload")
        console.log(`      ${r.chain.map((m) => short(m.file!)).join(" <- ")}`);
}

if (why) {
  const m = sources.find((s) => short(s.file!) === why || s.file === why);
  if (!m) console.log(`\n${why} isn't a client module`);
  else {
    const r = outcome(m);
    console.log(`\n${why}:`);
    if (r.kind === "hot")
      console.log(
        `  hot, boundaries: ${r.boundaries.map((b) => short(b.module.file!)).join(", ")}`,
      );
    else console.log(`  reloads (${r.cause}): ${r.chain.map((c) => short(c.file!)).join(" <- ")}`);
  }
}

if (jsonOut !== undefined)
  writeFileSync(
    jsonOut || "hmr-report.json",
    JSON.stringify(
      reloads.map((r) => ({
        file: short(r.module.file!),
        cause: r.kind === "reload" ? r.cause : "",
        chain: r.kind === "reload" ? r.chain.map((m) => short(m.file!)) : [],
      })),
      null,
      1,
    ),
  );

if (failed) console.log(`\n${failed} modules failed to transform; the graph may be missing edges`);
await server.close();
process.exit(0);
