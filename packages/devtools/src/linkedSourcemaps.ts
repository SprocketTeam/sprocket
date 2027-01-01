import type { ServerResponse } from "node:http";
import type { Plugin } from "vite-plus";

const INLINE = "\n//# sourceMappingURL=data:application/json;base64,";
const ASKED = "sprocket-map";

/** The script with its inline source map swapped for a link to it, next to the script so its sources resolve. */
export function linkSourcemap(code: string, url: string): string {
  // Not a regex: it runs out of stack on a map of several megabytes.
  const at = code.lastIndexOf(INLINE);
  if (
    at < 0 ||
    code
      .slice(at + INLINE.length)
      .trimEnd()
      .includes("\n")
  )
    return code;
  const [path = "", query] = url.split("?");
  const name = path.slice(path.lastIndexOf("/") + 1);
  return `${code.slice(0, at)}\n//# sourceMappingURL=${name}?${query ? `${query}&` : ""}${ASKED}`;
}

/**
 * Vite puts each module's source map in the module, and the browser keeps every version of a module
 * for as long as the page is open, so hot updates filled memory with maps nobody opened. The
 * browser's devtools fetch a linked one when they're open.
 */
export function linkedSourcemaps(): Plugin {
  return {
    name: "sprocket-linked-sourcemaps",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const { url } = req;
        if (!url || req.method !== "GET") return next();
        if (url.endsWith(ASKED)) {
          const script = url
            .slice(0, -ASKED.length - 1)
            .replace(/([?&])t=\d+(&|$)/, "$1")
            .replace(/[?&]$/, "");
          server.environments.client.transformRequest(script).then((found) => {
            if (!found?.map) {
              res.statusCode = 404;
              return res.end();
            }
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify(found.map));
          }, next);
          return;
        }
        const end = res.end.bind(res) as (...args: unknown[]) => ServerResponse;
        res.end = ((body?: unknown, ...rest: unknown[]) => {
          const text = typeof body === "string" ? body : Buffer.isBuffer(body) ? body : undefined;
          const script = String(res.getHeader("content-type") ?? "").includes("javascript");
          if (text && script && !res.headersSent && res.statusCode === 200) {
            const linked = linkSourcemap(text.toString(), url);
            if (res.hasHeader("content-length"))
              res.setHeader("content-length", Buffer.byteLength(linked));
            body = linked;
          }
          return end(body, ...rest);
        }) as typeof res.end;
        next();
      });
    },
  };
}
