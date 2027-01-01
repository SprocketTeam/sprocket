import type { World } from "./people.ts";
import { NOW } from "./people.ts";

export const DAY = 24 * 60 * 60 * 1000;

/** An approved organization with a verified domain, and people in it whose accounts it made. */
export function school(w: World, id = "school", domain = `${id}.edu`) {
  w.organization(id);
  w.run(
    "insert into org_domain (organization_id, domain, token, verified_at) values (?, ?, 't', 1)",
    id,
    domain,
  );
  const join = (
    who: string,
    role = "member",
    origin: "organization" | "personal" | null = null,
  ) => {
    w.join(id, who, role);
    const kind = origin ?? (role === "owner" ? null : "organization");
    if (!kind) return;
    w.run(
      "insert into managed_account (user_id, organization_id, organization_name, origin, created_at) values (?, ?, ?, ?, 1)",
      who,
      id,
      id,
      kind,
    );
    if (kind === "organization") {
      w.age(who, null);
      w.run("update user set email = ? where id = ?", `${who}@${domain}`, who);
    }
  };
  const rules = (leaving: string, by = "admins", memberTeams = false) =>
    w.run(
      "update organization set leaving = ?, leaving_by = ?, member_teams = ? where id = ?",
      leaving,
      by,
      Number(memberTeams),
      id,
    );
  return { id, join, rules };
}

/** A way in, like a password or a provider. */
export const signsIn = (w: World, who: string, provider = "credential") =>
  w.run(
    "insert into account (id, account_id, provider_id, user_id, password, created_at, updated_at) values (?, ?, ?, ?, 'old', 1, 1)",
    `${provider}:${who}`,
    who,
    provider,
    who,
  );

export const session = (w: World, who: string) =>
  w.run(
    "insert into session (id, expires_at, token, user_id, created_at, updated_at) values (?, ?, ?, ?, 1, 1)",
    `s:${who}`,
    NOW + DAY,
    `t:${who}`,
    who,
  );

export const singleSignOn = (w: World, org: string, domain = `${org}.edu`, verified = 1) =>
  w.run(
    "insert into sso_provider (id, issuer, provider_id, organization_id, domain, domain_verified) values (?, 'x', ?, ?, ?, ?)",
    `p:${org}`,
    `org-${org}`,
    org,
    domain,
    verified,
  );
