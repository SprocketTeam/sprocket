import { REPORT_REASONS, type ReportReason } from "@sprocket/course";

import type { Badge } from "@sprocket/ui/lib/badges";

// Comments on shared projects (ADR 0090): what the page and the server agree on.

/**
 * Only `shown` ones reach other people. `waiting` is for the check or staff, `hidden` is by reports,
 * and `refused` has no text anymore. `deleted` had reports that staff haven't looked at.
 */
export type CommentState = "waiting" | "shown" | "hidden" | "refused" | "deleted";

export const COMMENT_LIMITS = {
  letters: 500,
  page: 20,
  /** For one account. The model checks at most 10 of them. */
  perDay: 20,
  /** One account's comments waiting for staff at the same time. */
  waiting: 5,
  reportsPerDay: 20,
};

// A report of a comment has no details, and nobody can judge copied work without them.
export const COMMENT_REASONS = REPORT_REASONS.filter(({ id }) => id !== "copied");

export const isCommentReason = (reason: unknown): reason is ReportReason =>
  COMMENT_REASONS.some(({ id }) => id === reason);

export interface CommentView {
  id: string;
  username: string;
  /** Whether other people can see the writer's profile. */
  profile: boolean;
  badge: Badge | null;
  text: string;
  at: number;
  mine: boolean;
  /** Always `shown` on someone else's. */
  state: CommentState;
  canDelete: boolean;
  /** The person who asks reported it. */
  reported: boolean;
}

/** `none` is for accounts that can't have comments, and `off` never says why. */
export type CommentList =
  | { state: "signedOut" | "none" | "off" }
  | { state: "on"; comments: CommentView[]; next: string | null };
