import { refreshAccount } from "./client.ts";

// Under the 5 minutes that count as online (ADR 0088).
const INTERVAL_MS = 4 * 60 * 1000;
const MIN_GAP_MS = 10 * 1000;

const OWN_PATHS = ["/api/account", "/api/auth/"];

function isServerUrl(input: RequestInfo | URL): boolean {
  try {
    const raw = input instanceof Request ? input.url : String(input);
    const url = new URL(raw, location.href);
    return !OWN_PATHS.some((path) => url.pathname.startsWith(path));
  } catch {
    return false;
  }
}

/** Keeps who is signed in up to date, for a session that ended somewhere else. Returns a stop function. */
export function watchSession(): () => void {
  let checking = false;
  let last = 0;

  const check = async () => {
    if (checking || Date.now() - last < MIN_GAP_MS) return;
    checking = true;
    last = Date.now();
    try {
      await refreshAccount();
    } finally {
      checking = false;
    }
  };

  const onVisible = () => {
    if (document.visibilityState === "visible") void check();
  };
  const onFocus = () => void check();

  const originalFetch = window.fetch;
  window.fetch = async (...args) => {
    const response = await originalFetch(...args);
    if ((response.status === 401 || response.status === 403) && isServerUrl(args[0])) void check();
    return response;
  };

  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onFocus);
  window.addEventListener("online", onFocus);
  const timer = setInterval(() => void check(), INTERVAL_MS);

  return () => {
    window.fetch = originalFetch;
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", onFocus);
    window.removeEventListener("online", onFocus);
    clearInterval(timer);
  };
}
