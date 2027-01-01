import { rm } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import { join } from "node:path";
import type { Plugin } from "vite-plus";
import { WIPE_HEADER, WIPE_PATH } from "./wipeLocal.ts";

// The local site only, whatever SITE_URL says.
const SITE = "http://localhost:3000";

const hostname = (address: string) => URL.parse(address)?.hostname ?? "";
const isLocal = (name: string) => ["localhost", "127.0.0.1", "[::1]"].includes(name);

/** Only a page on this computer's own localhost: the dev servers also answer the local network. */
export function mayWipe(req: Pick<IncomingMessage, "method" | "headers" | "socket">): boolean {
  const { host = "", origin = "" } = req.headers;
  return (
    process.env.VOID_REMOTE !== "1" &&
    req.method === "POST" &&
    req.headers[WIPE_HEADER] === "yes" &&
    ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") &&
    isLocal(hostname(`http://${host}`)) &&
    origin === `http://${host}`
  );
}

async function deleteAccount(cookie = ""): Promise<string | undefined> {
  const response = await fetch(`${SITE}/api/auth/delete-user`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: SITE, cookie },
    body: "{}",
  }).catch(() => undefined);
  if (!response) return "The site isn't running on localhost:3000.";
  if (response.ok) return undefined;
  const body = (await response.json().catch(() => null)) as { message?: string } | null;
  return body?.message ?? `The site answered ${response.status}.`;
}

/** Dev only: lets the devtools delete what the local servers keep. */
export function wipe(): Plugin {
  return {
    name: "sprocket-wipe",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const what = req.url?.startsWith(`${WIPE_PATH}/`) && req.url.slice(WIPE_PATH.length + 1);
        if (!what) return next();
        const answer = (status: number, error?: string) => {
          res.statusCode = status;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ error }));
        };
        if (!mayWipe(req)) return answer(403, "This only works on localhost.");
        if (what === "account")
          return void deleteAccount(req.headers.cookie).then((error) =>
            answer(error ? 400 : 200, error),
          );
        if (what !== "database") return answer(404, "Nothing to wipe by that name.");
        // Void makes the database again, with its migrations, when the server starts.
        rm(join(server.config.root, ".void", "v3"), { recursive: true, force: true }).then(
          () => {
            answer(200);
            void server.restart();
          },
          (error: Error) => answer(500, error.message),
        );
      });
    },
  };
}
