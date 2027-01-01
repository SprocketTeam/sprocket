import { useRouter, Link } from "@tanstack/react-router";
import { ErrorNotice } from "#lib/ErrorNotice.tsx";
import { Section } from "../Section.tsx";

export function OrganizationsSection({
  organizations,
  failed,
}: {
  organizations: { id: string; name: string; slug: string }[];
  /** The error's id, when they didn't load. */
  failed?: string;
}) {
  const router = useRouter();
  return (
    <Section title="Organizations">
      {failed ? (
        <ErrorNotice
          title="Couldn't load your organizations"
          id={failed}
          onRetry={() => void router.invalidate()}
        />
      ) : (
        <div className="overflow-hidden rounded-xl bg-card">
          {organizations.length === 0 ? (
            <p className="p-4 text-sm text-muted-fg">You're not in an organization.</p>
          ) : (
            <ul className="divide-y divide-border">
              {organizations.map((org) => (
                <li key={org.id}>
                  <Link
                    to="/dashboard/organizations/$slug"
                    params={{ slug: org.slug }}
                    className="flex px-4 py-3 text-sm hover:bg-accent"
                  >
                    {org.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Section>
  );
}
