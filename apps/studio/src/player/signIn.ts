// Sign in with Sprocket (ADR 0065) for a page anywhere on the web. It uses nothing else in
// Sprocket, so an app that isn't an exported page can copy this file.

export interface SprocketUser {
  /** The person's id in this app only. */
  id: string;
  username: string;
}

export interface SignInOptions {
  /** The app ID from Account. */
  app: string;
  /** Sprocket's site, like `https://sprocket.ethen.net`. */
  site: string;
  /** `profile` is the username, `cloud` the person's cloud variables in this app. */
  scope?: string;
}

interface Session {
  access: string;
  refresh?: string;
  /** When `access` stops working, in milliseconds. */
  expires: number;
  user: SprocketUser;
}

interface TokenReply {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}

interface Attempt {
  state: string;
  verifier: string;
  redirect: string;
  /** The page's whole address, to put back after. */
  page: string;
}

/** Couldn't reach Sprocket, so nobody knows yet whether they're still signed in. */
export class SprocketOffline extends Error {}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

const read = <T>(storage: Storage, key: string): T | null => {
  try {
    return JSON.parse(storage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
};

/** A file on disk, a frame, and a page without https can't sign in. */
export const canSignIn = () =>
  /^https?:$/.test(location.protocol) && window.top === window && !!globalThis.crypto?.subtle;

export class SprocketSignIn {
  private readonly key: string;
  private readonly api: string;
  private readonly scope: string;
  private readonly listeners = new Set<() => void>();
  private refreshing: Promise<Session | null> | undefined;

  constructor(private readonly options: SignInOptions) {
    this.key = `sprocket:app:${options.app}`;
    this.api = `${options.site.replace(/\/$/, "")}/api/auth`;
    this.scope = options.scope ?? "profile cloud";
  }

  private get session() {
    return read<Session>(localStorage, this.key);
  }

  private save(session: Session | null) {
    if (session) localStorage.setItem(this.key, JSON.stringify(session));
    else localStorage.removeItem(this.key);
    for (const listener of this.listeners) listener();
  }

  get user(): SprocketUser | null {
    return this.session?.user ?? null;
  }

  onChange = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** Goes to Sprocket, which comes back to this page. Its address has to be one the app lists. */
  async signIn() {
    const verifier = random();
    const attempt: Attempt = {
      state: random(),
      verifier,
      redirect: location.origin + location.pathname,
      page: location.href,
    };
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    sessionStorage.setItem(this.key, JSON.stringify(attempt));
    const query = new URLSearchParams({
      client_id: this.options.app,
      response_type: "code",
      redirect_uri: attempt.redirect,
      scope: `${this.scope} offline_access`,
      state: attempt.state,
      code_challenge: base64url(new Uint8Array(digest)),
      code_challenge_method: "S256",
    });
    location.assign(`${this.api}/oauth2/authorize?${query}`);
  }

  /** Call when the page opens: finishes a sign-in that just came back from Sprocket. */
  async finish(): Promise<void> {
    const attempt = read<Attempt>(sessionStorage, this.key);
    const params = new URLSearchParams(location.search);
    // Not this app's `code`, or a sign-in this page didn't start.
    if (!attempt || params.get("state") !== attempt.state) return;
    sessionStorage.removeItem(this.key);
    history.replaceState(history.state, "", attempt.page);
    const code = params.get("code");
    // They pressed Cancel.
    if (!code) return;
    const reply = await this.token({
      grant_type: "authorization_code",
      code,
      redirect_uri: attempt.redirect,
      code_verifier: attempt.verifier,
    });
    if (!reply) throw new Error("Couldn't sign in. Try again.");
    const response = await send(`${this.api}/apps/me`, {
      headers: { authorization: `Bearer ${reply.access_token}` },
    });
    if (!response.ok) throw new Error("Couldn't sign in. Try again.");
    this.save({ ...tokens(reply), user: (await response.json()) as SprocketUser });
  }

  /** `fetch` as the signed-in person. Answers 401 when nobody is, or they disconnected the app. */
  async fetch(url: string, init: RequestInit = {}): Promise<Response> {
    let session = this.session;
    if (session && session.expires < Date.now() + 60_000) session = await this.refresh(session);
    let response = await this.sendAs(session, url, init);
    if (response.status === 401 && session) {
      session = await this.refresh(session);
      response = await this.sendAs(session, url, init);
    }
    return response;
  }

  /** Gives the tokens back, so they stop working everywhere at once. */
  async signOut() {
    const session = this.session;
    const token = session?.refresh ?? session?.access;
    if (token) {
      const response = await this.post("/oauth2/revoke", { token });
      if (response.status >= 500) throw new SprocketOffline("Couldn't sign out. Try again.");
    }
    this.save(null);
  }

  private async sendAs(session: Session | null, url: string, init: RequestInit) {
    if (!session) return new Response(null, { status: 401 });
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${session.access}`);
    return send(url, { ...init, headers });
  }

  // One at a time: a refresh token works once.
  private refresh(old: Session) {
    this.refreshing ??= this.renew(old).finally(() => (this.refreshing = undefined));
    return this.refreshing;
  }

  private async renew(old: Session): Promise<Session | null> {
    const latest = this.session;
    // Another tab did it, or signed out.
    if (latest?.access !== old.access) return latest;
    const reply =
      old.refresh &&
      (await this.token({ grant_type: "refresh_token", refresh_token: old.refresh }));
    const next = reply ? { ...tokens(reply, old.refresh), user: old.user } : null;
    this.save(next);
    return next;
  }

  /** Null when Sprocket says no, which means signing in again. */
  private async token(fields: Record<string, string>): Promise<TokenReply | null> {
    const response = await this.post("/oauth2/token", fields);
    if (response.ok) return (await response.json()) as TokenReply;
    if (response.status >= 500 || response.status === 429)
      throw new SprocketOffline("Couldn't reach Sprocket. Try again.");
    return null;
  }

  private post(path: string, fields: Record<string, string>) {
    return send(this.api + path, {
      method: "POST",
      body: new URLSearchParams({ client_id: this.options.app, ...fields }),
    });
  }
}

const tokens = (reply: TokenReply, refresh?: string) => ({
  access: reply.access_token,
  refresh: reply.refresh_token ?? refresh,
  expires: Date.now() + (reply.expires_in ?? 3600) * 1000,
});

async function send(url: string, init: RequestInit) {
  try {
    return await fetch(url, { ...init, credentials: "omit" });
  } catch {
    throw new SprocketOffline("Couldn't reach Sprocket. Check your connection.");
  }
}
