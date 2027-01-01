import { defineExtension, type ExtensionApi } from "@sprocket/lang";

// Cloud Blocks (ADR 0043): Cloud variables, saved variables that are also kept with your Sprocket
// account. Like Academy, it only talks to the studio through the extension API.

export const CLOUD_BLOCKS = "sprocket.cloud-blocks";
export const CLOUD_KIND = "cloud";
const KIND = CLOUD_KIND;
const PUSH_DELAY = 800;

const README = `# Cloud Blocks

Adds **Cloud variables**: saved variables that are also kept with your Sprocket account, so your app starts with the same values on every device you sign in on. Pick Cloud variable when you make a variable.

Changes go up shortly after your app makes them, and wait while you're offline. Before your app runs, it brings down what another device saved. Signed out, Cloud variables are saved on this device like any saved variable.

**username** is the username on the player's Sprocket account, to fill in a name box for them. It's empty when they're signed out. An exported page needs an app ID in Project settings to let people sign in.
`;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

// The studio sets this, and so does an exported page people can sign in to (ADR 0065).
// Only the username, never the name: any project someone opens can read it, and send it on.
let username: () => string = () => "";
export function setUsername(read: () => string) {
  username = read;
}

function activate(api: ExtensionApi) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let warned = false;
  const pendingKey = (project: string) => `pending:${project}`;

  async function pending(project: string): Promise<Set<string>> {
    const raw = await api.storage.get(pendingKey(project));
    return new Set(Array.isArray(raw) ? raw.filter((k): k is string => typeof k === "string") : []);
  }
  async function keepPending(project: string, keys: Set<string>) {
    if (keys.size) await api.storage.set(pendingKey(project), [...keys]);
    else await api.storage.remove(pendingKey(project));
  }

  async function signedOut(status: number) {
    if (status !== 401 || warned) return;
    warned = true;
    await api.notify({
      title: "Cloud variables are only on this device",
      detail: "Sign in to keep them with your Sprocket account.",
      kind: "info",
    });
  }

  /** Sends what's waiting; only values unchanged since sending stop waiting. */
  async function push() {
    const { project, values } = await api.variables.read(KIND);
    const keys = await pending(project);
    if (!keys.size) return;
    const sent = Object.fromEntries([...keys].map((k) => [k, values[k] ?? null]));
    const reply = await api.account.fetch(`/${project}`, {
      method: "POST",
      body: { values: sent },
    });
    if (reply.status !== 200) return await signedOut(reply.status);
    const now = (await api.variables.read(KIND)).values;
    const still = await pending(project);
    for (const [key, value] of Object.entries(sent))
      if ((now[key] ?? null) === value) still.delete(key);
    await keepPending(project, still);
  }

  api.variables.onDidChange(KIND, async (keys) => {
    const { project } = await api.variables.read(KIND);
    const waiting = await pending(project);
    for (const key of keys) waiting.add(key);
    await keepPending(project, waiting);
    clearTimeout(timer);
    timer = setTimeout(() => void push(), PUSH_DELAY);
  });

  // Run starts with what another device saved, after sending what's waiting here.
  api.variables.onWillRun(async () => {
    await push();
    const { project, values } = await api.variables.read(KIND);
    const reply = await api.account.fetch(`/${project}`);
    if (reply.status !== 200) return await signedOut(reply.status);
    const theirs = isRecord(reply.body) && isRecord(reply.body.values) ? reply.body.values : null;
    if (!theirs) return;
    const waiting = await pending(project);
    const changes: Record<string, string | null> = {};
    for (const [key, value] of Object.entries(theirs))
      if (typeof value === "string" && !waiting.has(key) && values[key] !== value)
        changes[key] = value;
    // Removed on another device.
    for (const key of Object.keys(values))
      if (!(key in theirs) && !waiting.has(key)) changes[key] = null;
    if (Object.keys(changes).length) await api.variables.write(KIND, changes);
  });
}

export const cloudBlocks = defineExtension({
  id: CLOUD_BLOCKS,
  name: "Cloud Blocks",
  version: "1.0.0",
  publisher: "Sprocket Team",
  description: "Cloud variables kept with your Sprocket account, and the player's username.",
  readme: README,
  module: "@sprocket/cloud",
  permissions: ["blocks", "variables", "account", "storage", "notifications"],
  builtIn: true,
  unlisted: true,
  behaviors: { accountName: { run: () => username() } },
  contributes: {
    blocks: [
      {
        opcode: "accountName",
        kind: "reporter",
        icon: "user",
        text: "username",
        doc: "The username on the player's Sprocket account. Empty when they're signed out.",
        aliases: ["account name", "user", "player", "signed in"],
        returns: { kind: "text" },
        print: { imports: ["accountName"], code: "accountName()" },
      },
    ],
    variables: [
      {
        id: KIND,
        title: "Cloud variable",
        description: "Kept with your Sprocket account, on every device you sign in on.",
      },
    ],
  },
  activate,
});
