import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, openSync, writeSync } from "node:fs";
import { stripVTControlCharacters, styleText } from "node:util";

// Runs the dev servers together. When one fails, the rest stop and its last output is printed
// again at the bottom, so the error isn't buried under the others' logs.
// Everything printed also goes to logs/dev.log, started fresh on each run.

type Color = "magenta" | "green" | "blue" | "cyan" | "yellow" | "red";
const ALL: Record<string, [string, Color]> = {
  lang: ["vpr lang#dev -- --host", "magenta"],
  site: ["vpr site#dev -- --host", "green"],
  studio: ["vpr studio#dev -- --host", "blue"],
  docs: ["vpr docs#dev -- --host", "cyan"],
  rooms: ["vpr rooms#dev -- --host", "red"],
  desktop: ["vpr desktop#dev", "yellow"],
};
const TAIL = 40;

const names = process.argv.slice(2);
const children = new Map<string, ChildProcess>();
const groups: number[] = [];
let stopping = false;

const logs = new URL("../logs/", import.meta.url);
mkdirSync(logs, { recursive: true });
const log = openSync(new URL("dev.log", logs), "w");

function print(text: string) {
  process.stdout.write(text);
  writeSync(log, stripVTControlCharacters(text));
}

// Each server runs a few processes deep, so the whole group is signaled. Signaling only the shell
// leaves the server behind, still holding its port.
function signal(group: number, name: NodeJS.Signals | 0): boolean {
  try {
    process.kill(-group, name);
    return true;
  } catch {
    return false;
  }
}

function stopAll() {
  if (stopping) return;
  stopping = true;
  for (const group of groups) signal(group, "SIGTERM");
  const since = Date.now();
  const wait = setInterval(() => {
    const left = groups.filter((group) => signal(group, 0));
    if (left.length && Date.now() - since < 5000) return;
    clearInterval(wait);
    for (const group of left) signal(group, "SIGKILL");
    process.exit(process.exitCode ?? 0);
  }, 100);
}

for (const name of names) {
  const [command, color] = ALL[name] ?? [];
  if (!command || !color) throw new Error(`No dev server called ${name}.`);
  const tail: string[] = [];
  const prefix = styleText(color, `[${name}]`);
  const child = spawn(command, {
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
    env: { ...process.env, FORCE_COLOR: "1" },
  });
  children.set(name, child);
  if (child.pid) groups.push(child.pid);
  const onData = (chunk: Buffer) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (!line) continue;
      print(`${prefix} ${line}\n`);
      tail.push(line);
      if (tail.length > TAIL) tail.shift();
    }
  };
  child.stdout?.on("data", onData);
  child.stderr?.on("data", onData);
  child.on("exit", (code, killedBy) => {
    children.delete(name);
    if (stopping) return;
    if (killedBy || code === 0) {
      if (!children.size) stopAll();
      return;
    }
    process.exitCode = code ?? 1;
    const bar = styleText(["red", "bold"], "─".repeat(60));
    print(
      `\n${bar}\n${styleText(["red", "bold"], `${name} stopped (exit code ${code}). Its last output:`)}\n\n${tail.join("\n")}\n${bar}\n\n`,
    );
    stopAll();
  });
}

process.on("SIGINT", stopAll);
process.on("SIGTERM", stopAll);
process.on("SIGHUP", stopAll);
