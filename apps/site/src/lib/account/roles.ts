import { createAccessControl } from "better-auth/plugins/access";
import {
  adminAc,
  defaultStatements,
  memberAc,
  ownerAc,
} from "better-auth/plugins/organization/access";

// An organization's roles (ADR 0049). Instructors can see the roster; members can't.
export const ac = createAccessControl({ ...defaultStatements, roster: ["read"] });

export const roles = {
  owner: ac.newRole({ ...ownerAc.statements, roster: ["read"] }),
  admin: ac.newRole({ ...adminAc.statements, roster: ["read"] }),
  instructor: ac.newRole({ ...memberAc.statements, roster: ["read"] }),
  member: ac.newRole({ ...memberAc.statements }),
};
