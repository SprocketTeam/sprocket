import type { AccountReply, ExtensionApi } from "@sprocket/lang";
import { CLOUD_BLOCKS, cloudBlocks, CLOUD_KIND as KIND, setUsername } from "../cloud/blocks.ts";
import { readKept, writeKept } from "../editor/projects/storage.ts";
import { connectKept } from "../extensions/variables.ts";
import type { ExportedApp } from "./data.ts";
import { SprocketSignIn } from "./signIn.ts";

// Cloud variables in an exported page (ADR 0065): the same Sprocket Cloud code as the studio,
// signed in to one app instead of the whole account.

const RUN_WAIT = 5000;

/** An exported page without an app ID keeps Cloud variables on the device and asks no server. */
export const keepOnDevice = () =>
  connectKept(
    () => {},
    async () => {},
  );

export class CloudSync {
  readonly signIn: SprocketSignIn;
  private readonly prefix: string;
  private readonly changed = new Set<(keys: string[]) => unknown>();
  private readonly willRun = new Set<() => unknown>();

  constructor(private readonly app: ExportedApp) {
    this.signIn = new SprocketSignIn({ app: app.id, site: app.site, scope: app.scope });
    this.prefix = `sprocket:app:${app.id}:`;
    setUsername(() => this.signIn.user?.username ?? "");
    connectKept(
      (kind, keys) => {
        if (kind === KIND) for (const handler of this.changed) void handler(keys);
      },
      async () => {
        const all = Promise.allSettled([...this.willRun].map(async (handler) => handler()));
        await Promise.race([all, new Promise((done) => setTimeout(done, RUN_WAIT))]);
      },
    );
    cloudBlocks.activate!(this.extensionApi() as ExtensionApi);
  }

  /** Call before the first run. */
  async start() {
    await this.signIn.finish();
    await this.settle();
  }

  /** Sends what's waiting, signs out, and takes the person's values off this device after `stop`. */
  async signOut(stop: () => void) {
    const waiting = this.read<string[]>(this.pendingKey) ?? [];
    if (waiting.length && !(await this.send(waiting))) throw new Error("Couldn't sign out.");
    await this.signIn.signOut();
    // A running app still holds them, and would save them again.
    stop();
    this.clear();
  }

  private get pendingKey() {
    return `pending:${this.app.project}`;
  }

  /** Makes this device's values the signed-in person's. */
  private async settle() {
    const user = this.signIn.user;
    if (!user) return;
    const owner = this.read<string>("owner");
    if (owner === user.id) return;
    // Someone else's, who didn't sign out here.
    if (owner !== null) this.clear();
    else {
      // From before signing in. The account's own values win, and the rest goes up to it.
      const reply = await this.fetch(`/${this.app.project}`);
      const theirs = (reply.body as { values?: Record<string, string> } | undefined)?.values;
      if (reply.status !== 200 || !theirs) return;
      this.write(
        this.pendingKey,
        Object.keys(readKept(KIND)).filter((key) => !(key in theirs)),
      );
    }
    this.write("owner", user.id);
  }

  private clear() {
    writeKept(Object.fromEntries(Object.keys(readKept(KIND)).map((key) => [key, null])));
    this.write(this.pendingKey, null);
    this.write("owner", null);
  }

  private async send(keys: string[]) {
    const values = readKept(KIND);
    const reply = await this.fetch(`/${this.app.project}`, {
      method: "POST",
      body: { values: Object.fromEntries(keys.map((key) => [key, values[key] ?? null])) },
    });
    // Signed out from Account already, so there's nowhere to send it.
    return reply.status === 200 || reply.status === 401;
  }

  private read<T>(key: string): T | null {
    return JSON.parse(localStorage.getItem(this.prefix + key) ?? "null") as T | null;
  }

  private write(key: string, value: unknown) {
    if (value === null) localStorage.removeItem(this.prefix + key);
    else localStorage.setItem(this.prefix + key, JSON.stringify(value));
  }

  private fetch: ExtensionApi["account"]["fetch"] = async (
    path,
    { method = "GET", body } = {},
  ): Promise<AccountReply> => {
    try {
      const response = await this.signIn.fetch(`${this.app.studio}/api/x/${CLOUD_BLOCKS}${path}`, {
        method,
        ...(body !== undefined && {
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      });
      return { status: response.status, body: await response.json().catch(() => undefined) };
    } catch {
      return { status: 0 };
    }
  };

  /** Only what Sprocket Cloud uses. */
  private extensionApi(): Pick<ExtensionApi, "storage" | "variables" | "account" | "notify"> {
    const settled = async (path: string, init?: Parameters<typeof this.fetch>[1]) => {
      await this.settle();
      const user = this.signIn.user;
      // Values from before signing in aren't sorted out yet, so nothing goes up or down.
      if (user && this.read("owner") !== user.id) return { status: 0 };
      return this.fetch(path, init);
    };
    return {
      storage: {
        get: async (key) => this.read(key),
        set: async (key, value) => this.write(key, value),
        remove: async (key) => this.write(key, null),
      },
      notify: async () => {},
      variables: {
        read: async (kind) => ({ project: this.app.project, values: readKept(kind) }),
        write: async (_kind, values) => writeKept(values),
        onDidChange: (_kind, handler) => void this.changed.add(handler),
        onWillRun: (handler) => void this.willRun.add(handler),
      },
      account: { fetch: settled },
    };
  }
}
