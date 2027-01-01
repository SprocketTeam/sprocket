import { createFileRoute, redirect } from "@tanstack/react-router";
import { accountSite } from "../account/client.ts";
import { isDesktop } from "../desktop/platform.ts";

// Signing in happens on the site (ADR 0034). The desktop app signs in from its account menu.
export const Route = createFileRoute("/signin")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({
    next: typeof search.next === "string" ? search.next : undefined,
  }),
  beforeLoad: ({ search }) => {
    if (isDesktop()) throw redirect({ to: "/" });
    const next = new URL(safeNext(search.next), location.origin).href;
    location.replace(`${accountSite()}/signin?next=${encodeURIComponent(next)}`);
  },
  head: () => ({ meta: [{ title: "Sign In - Sprocket" }] }),
});

// Only a path in the studio, so the sign-in can't send anyone elsewhere.
const safeNext = (next: string | undefined) =>
  next?.startsWith("/") && !next.startsWith("//") ? next : "/";
