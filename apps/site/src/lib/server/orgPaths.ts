/**
 * Better Auth's endpoints for things that need more than it knows (ADR 0109): joining asks for an
 * agreement, leaving starts a grace period, its lists show members' emails to every member, and
 * canceling answers with the email of someone invited by username.
 */
export const ORG_PATHS_OFF = [
  "/organization/accept-invitation",
  "/organization/remove-member",
  "/organization/leave",
  "/organization/delete",
  "/organization/get-full-organization",
  "/organization/list-members",
  "/organization/list-invitations",
  "/organization/cancel-invitation",
];
