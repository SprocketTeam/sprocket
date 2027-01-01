import { useRouter } from "@tanstack/react-router";
import type { HomeSettings } from "./home.ts";

/** Saves a change. Gives back what went wrong, if something did. */
export async function sendHome(changes: Partial<HomeSettings>): Promise<string | undefined> {
  const response = await fetch("/api/account/home", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(changes),
    // Leaving the page right after a change still saves it.
    keepalive: true,
  }).catch(() => null);
  if (!response?.ok) return "Couldn't save. Try again.";
}

/** Saves a change and shows it. */
export function useSaveHome() {
  const router = useRouter();
  return async (changes: Partial<HomeSettings>): Promise<string | undefined> => {
    const problem = await sendHome(changes);
    if (problem) return problem;
    await router.invalidate();
  };
}
