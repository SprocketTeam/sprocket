export const MAX_APPS = 20;
export const MAX_APP_NAME = 40;
export const MAX_REDIRECTS = 10;

const PROJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** One address on each line, without the empty ones. */
export const readRedirects = (lines: string[]) => [
  ...new Set(lines.map((line) => line.trim()).filter(Boolean)),
];

export function redirectHost(uri: string): string {
  try {
    return new URL(uri).host;
  } catch {
    return "";
  }
}

function redirectProblem(uri: string): string | undefined {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return `${uri} isn't a web address.`;
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && LOCAL.has(url.hostname)))
    return `${uri} has to start with https://. Only localhost can use http://.`;
  if (uri.includes("#") || url.username || url.password)
    return `${uri} can't have a # or a username.`;
  if (uri.includes("*")) return `${uri} has to be a full address, without *.`;
  if (uri.length > 500) return "That web address is too long.";
  // Browsers send this form, and the server matches it letter for letter.
  if (url.href !== uri) return `Write ${uri} as ${url.href}`;
}

/** What's wrong with an app's details, if anything. `project` is only for a new app. */
export function appProblem(app: {
  name: string;
  redirects: string[];
  project?: string;
}): string | undefined {
  const name = app.name.trim();
  if (!name) return "Enter a name.";
  if (name.length > MAX_APP_NAME) return `Use at most ${MAX_APP_NAME} characters for the name.`;
  // Hidden and right-to-left characters can make the consent page say something else.
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name)) return "The name has characters that don't show.";
  // The consent page is Sprocket's, so an app can't look like it's from Sprocket.
  if (/sprocket/i.test(name.normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "")))
    return "The name can't have “Sprocket” in it.";
  if (app.project !== undefined && !PROJECT_ID.test(app.project))
    return "Copy the project ID from the project's settings in Sprocket Studio.";
  const redirects = readRedirects(app.redirects);
  if (!redirects.length) return "Enter the web address where people open the app.";
  if (redirects.length > MAX_REDIRECTS) return `An app can have ${MAX_REDIRECTS} web addresses.`;
  for (const uri of redirects) {
    const problem = redirectProblem(uri);
    if (problem) return problem;
  }
}
