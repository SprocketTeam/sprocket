import { betterAuth } from "better-auth";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { githubSignIn, githubToken } from "../src/lib/server/githubSignIn.ts";

const KEYS = { clientId: "id", clientSecret: "hush" };
const EXCHANGE = { code: "c0de", redirectURI: "https://x.test/cb", codeVerifier: "v" };
const wait = () => Promise.resolve();
const limited = () =>
  Response.json({ message: "Access to this site has been restricted." }, { status: 429 });
const token = () =>
  Response.json({ access_token: "tok", scope: "read:user,user:email", token_type: "bearer" });
const answers = (...list: (() => Response)[]) => {
  let at = 0;
  return vi.fn<typeof fetch>(async () => list[Math.min(at++, list.length - 1)]!());
};

afterEach(() => vi.restoreAllMocks());

test("tries again when GitHub is busy, and names itself", async () => {
  const send = answers(limited, limited, token);
  const tokens = await githubToken(EXCHANGE, KEYS, { send, wait });
  expect(tokens?.accessToken).toBe("tok");
  expect(send).toHaveBeenCalledTimes(3);
  const [url, init] = send.mock.calls[0]!;
  expect(url).toBe("https://github.com/login/oauth/access_token");
  expect(new Headers(init?.headers).get("user-agent")).toBe("Sprocket");
  expect(Object.fromEntries(new URLSearchParams(init?.body as string))).toEqual({
    grant_type: "authorization_code",
    client_id: "id",
    client_secret: "hush",
    code: "c0de",
    redirect_uri: "https://x.test/cb",
    code_verifier: "v",
  });
});

test("gives up after four tries, and never logs the code or the secret", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const send = answers(limited);
  expect(await githubToken(EXCHANGE, KEYS, { send, wait })).toBeNull();
  expect(send).toHaveBeenCalledTimes(4);
  expect(JSON.stringify(log.mock.calls)).toContain("429");
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/c0de|hush/);
});

test("a refused code isn't tried again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const send = answers(() => Response.json({ error: "bad_verification_code" }));
  expect(await githubToken(EXCHANGE, KEYS, { send, wait })).toBeNull();
  expect(send).toHaveBeenCalledTimes(1);
});

test("Better Auth uses it for GitHub, and keeps its own for the others", async () => {
  const send = answers(token);
  vi.stubGlobal("fetch", send);
  const auth = betterAuth({
    secret: "a-secret-that-is-long-enough-for-tests",
    baseURL: "https://x.test",
    socialProviders: { github: KEYS, google: KEYS },
    plugins: [githubSignIn(() => KEYS)],
  });
  const { socialProviders } = await auth.$context;
  const github = socialProviders.find((p) => p.id === "github")!;
  const tokens = await github.validateAuthorizationCode(EXCHANGE);
  vi.unstubAllGlobals();
  expect(tokens?.accessToken).toBe("tok");
  expect(new Headers(send.mock.calls[0]![1]?.headers).get("user-agent")).toBe("Sprocket");
  expect(socialProviders.map((p) => p.id).sort()).toEqual(["github", "google"]);
  expect(typeof github.createAuthorizationURL).toBe("function");
});
