import type { DatabaseSync } from "node:sqlite";

/** Puts someone in an approved organization, whose members nobody else sees. */
export function addMember(sqlite: DatabaseSync, userId: string) {
  sqlite.exec(`
    insert or ignore into organization (id, name, slug, status, created_at)
      values ('org', 'School', 'school', 'approved', 1);
    insert into member (id, organization_id, user_id, role, created_at)
      values ('member-${userId}', 'org', '${userId}', 'member', 1);
  `);
}
