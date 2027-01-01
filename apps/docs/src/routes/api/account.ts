import { planOf, siteUrl, studioUrl } from "@sprocket/course";
import { createFileRoute } from "@tanstack/react-router";
import type { DocsAccount } from "../../lib/account.tsx";

interface SiteAccount {
  user: { name: string; username?: string | null; email: string; image: string | null } | null;
  plan: string | null;
  organizations: boolean;
}

// The session cookie is set on the bare domain, so it reaches the docs too; the site and the
// studio answer who it belongs to (ADR 0034).
async function ask<T>(url: string, cookie: string): Promise<T | null> {
  const response = await fetch(url, {
    headers: { accept: "application/json", cookie },
    signal: AbortSignal.timeout(4000),
  }).catch(() => null);
  return response?.ok ? ((await response.json().catch(() => null)) as T | null) : null;
}

export const Route = createFileRoute("/api/account")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const headers = { "Cache-Control": "private, no-store" };
        const cookie = request.headers.get("cookie");
        if (!cookie) return Response.json({ user: null } satisfies DocsAccount, { headers });
        const origin = new URL(request.url).origin;
        const site = siteUrl(origin);
        const account = await ask<SiteAccount>(`${site}/api/account`, cookie);
        if (!account) return Response.json({ error: "unavailable" }, { status: 503, headers });
        if (!account.user) return Response.json({ user: null } satisfies DocsAccount, { headers });

        const [usage, organizations] = await Promise.all([
          ask<{ projects: number; bytes: number }>(
            `${studioUrl(origin)}/api/account/usage`,
            cookie,
          ),
          account.organizations
            ? ask<{ name: string; slug: string }[]>(`${site}/api/auth/organization/list`, cookie)
            : null,
        ]);
        const plan = planOf(account.plan);
        return Response.json(
          {
            user: account.user,
            plan: { id: plan.id, name: plan.name, storageMb: plan.limits.storageMb },
            usage: usage && { projects: usage.projects, bytes: usage.bytes },
            organizations: organizations?.map(({ name, slug }) => ({ name, slug })) ?? [],
          } satisfies DocsAccount,
          { headers },
        );
      },
    },
  },
});
