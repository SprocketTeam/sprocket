import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "void/schema-d1";

// Better Auth's tables: the site is the account server (ADR 0034, 0050).
const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
};

export const user = sqliteTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
    image: text("image"),
    /**
     * As they typed it, and shown to others in games. Every account has one (`withUsername`). The
     * migration made the column NOCASE, so every comparison and the index ignore case (ADR 0096).
     */
    username: text("handle"),
    /** The lowercase username from before `handle`. Nothing reads it. */
    usernameBefore: text("username").unique(),
    /** Whether a full or teen account can sign in with its username and password (ADR 0096). */
    usernameSignIn: integer("username_sign_in", { mode: "boolean" }).notNull().default(false),
    /** `PlanId` in @sprocket/course; an organization's plan is on the organization (ADR 0049). */
    plan: text("plan").notNull().default("free"),
    /** Signing in with the password asks for a code too (ADR 0034). */
    twoFactorEnabled: integer("two_factor_enabled", { mode: "boolean" }).notNull().default(false),
    /** `AgeGroup`: a child's or a teen's account has a username and an empty name (ADRs 0074 and 0079). Null when an organization vouched, or from before this. */
    ageGroup: text("age_group"),
    /** The first month a child or a teen counts as 18, like "2031-05". Deleted when they switch to a full account. */
    adultFrom: text("adult_from"),
    /** `HomeSettings` as JSON; null until they change it (ADR 0076). */
    home: text("home"),
    /** `Profile` as JSON; null until they change it (ADR 0077). */
    profile: text("profile"),
    /** Set by elevated staff, and shown beside the username. */
    badge: text("badge"),
    /** May keep more than one account signed in, and switch between them */
    switching: integer("switching", { mode: "boolean" }).notNull().default(false),
    /** Whether the projects they open are kept for them (`project_view`). */
    keepsViews: integer("keeps_views", { mode: "boolean" }).notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("user_handle_idx").on(t.username)],
);

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  activeOrganizationId: text("active_organization_id"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  ...timestamps,
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
  scope: text("scope"),
  password: text("password"),
  ...timestamps,
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  ...timestamps,
});

// Accounts under 13 (ADR 0079).

/** Waits for a parent's answer, then it's deleted; `expiresAt` deletes it without one. */
export const childRequest = sqliteTable("child_request", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  /** The parent's. */
  email: text("email").notNull(),
  adultFrom: text("adult_from").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  /** The account that an organization managed and that becomes the child's (ADR 0109). Null for a new one. */
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
});

/** The parent who allowed a child's account. */
export const guardian = sqliteTable(
  "guardian",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    /** What they agreed to, and when. */
    noticeVersion: text("notice_version").notNull(),
    agreedAt: integer("agreed_at", { mode: "timestamp_ms" }).notNull(),
    wrongPasswords: integer("wrong_passwords").notNull().default(0),
    lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
  },
  (t) => [index("guardian_email_idx").on(t.email)],
);

/**
 * An adult who sees the lesson progress of someone from 13 to 17, and nothing else. A request until
 * `parentId` is set. It counts only while `isLive` (`server/parentLinkState.ts`) says so.
 */
export const parentLink = sqliteTable(
  "parent_link",
  {
    id: text("id").primaryKey(),
    /** The teen, who asked. */
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The address that the teen gave. */
    email: text("email").notNull(),
    /** Null once it's accepted. */
    tokenHash: text("token_hash").unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** Null once it's accepted. */
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    parentId: text("parent_id").references(() => user.id, { onDelete: "cascade" }),
    agreedAt: integer("agreed_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("parent_link_email_idx").on(t.email),
    index("parent_link_parent_id_idx").on(t.parentId),
  ],
);

/** Emails sent each UTC day, because the email service has a daily limit. */
export const mailDay = sqliteTable("mail_day", {
  day: text("day").primaryKey(),
  sent: integer("sent").notNull(),
});

/** Who wants an account while there's no room for more. The row goes when they sign up. */
export const waitlist = sqliteTable("waitlist", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  /** Holds a place for them for a week. */
  invitedAt: integer("invited_at", { mode: "timestamp_ms" }),
});

/** Who wants an email when the courses open. */
export const courseNotice = sqliteTable("course_notice", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  sentAt: integer("sent_at", { mode: "timestamp_ms" }),
});

/** What staff turned on for the whole site, one row each. */
export const siteSwitch = sqliteTable("site_switch", {
  name: text("name").primaryKey(),
  since: integer("since", { mode: "timestamp_ms" }).notNull(),
});

/**
 * The roles (`lib/staff/permissions.ts`) of the people in the Sprocket Team organization. A row
 * counts only with its membership there, and goes with it. While nobody here is elevated, the
 * emails in `STAFF_EMAILS` are.
 */
export const staffMember = sqliteTable("staff_member", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** Null counts for nothing. */
  memberId: text("member_id").references(() => member.id, { onDelete: "cascade" }),
  /** `StaffRole`. */
  role: text("role").notNull().default("support"),
  /** `role` replaced these two. Nothing reads them. */
  elevated: integer("elevated", { mode: "boolean" }).notNull().default(false),
  permissions: text("permissions").notNull().default("[]"),
  addedBy: text("added_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

/** Someone who broke the rules (ADR 0081). It stays after its account is deleted, so signing up again doesn't end it. */
export const ban = sqliteTable(
  "ban",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    username: text("username").notNull(),
    /** `sharing` is a week without sharing, and `account` is a ban. */
    kind: text("kind").notNull(),
    /** Shown to the person. */
    reason: text("reason").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** Null when it doesn't end by itself. */
    until: integer("until", { mode: "timestamp_ms" }),
    /** Staff took it back, after an appeal. */
    liftedAt: integer("lifted_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("ban_user_idx").on(t.userId)],
);

/** Hashes of the emails and provider accounts of someone who was banned, never the addresses themselves. */
export const bannedIdentity = sqliteTable(
  "banned_identity",
  {
    id: text("id").primaryKey(),
    banId: text("ban_id")
      .notNull()
      .references(() => ban.id, { onDelete: "cascade" }),
    hash: text("hash").notNull(),
  },
  (t) => [index("banned_identity_hash_idx").on(t.hash)],
);

const person = (name: string) =>
  text(name)
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });
const at = (name: string) => integer(name, { mode: "timestamp_ms" });

// People (ADR 0088). Two people who follow each other are friends.

export const follow = sqliteTable(
  "follow",
  {
    followerId: person("follower_id"),
    followedId: person("followed_id"),
    /** For ordering and for staff. No page shows it. */
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.followerId, t.followedId] }),
    index("follow_followed_idx").on(t.followedId, t.createdAt),
  ],
);

/** Neither one can follow the other, and what the blocked one does sends no notification. */
export const block = sqliteTable(
  "block",
  {
    userId: person("user_id"),
    blockedId: person("blocked_id"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.blockedId] }),
    index("block_blocked_idx").on(t.blockedId),
  ],
);

/** When someone was last here, to the nearest few minutes. */
export const presence = sqliteTable("presence", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** Null after they choose to appear offline. */
  seenAt: at("seen_at"),
  offline: integer("offline", { mode: "boolean" }).notNull().default(false),
});

/** In-app only (ADR 0088). One for each person, thing, and kind, so doing it again sends no second one. */
export const notification = sqliteTable(
  "notification",
  {
    id: text("id").primaryKey(),
    userId: person("user_id"),
    /** `NotificationKind` in `lib/people/notifications.ts`. */
    kind: text("kind").notNull(),
    /** Who did it. */
    actorId: person("actor_id"),
    /** The shared project, the team, or empty for a follow. */
    shareId: text("share_id").notNull().default(""),
    commentId: text("comment_id").notNull().default(""),
    createdAt: at("created_at").notNull(),
    readAt: at("read_at"),
  },
  (t) => [
    uniqueIndex("notification_once").on(t.userId, t.kind, t.actorId, t.shareId, t.commentId),
    index("notification_user_idx").on(t.userId, t.createdAt),
  ],
);

// Teams (ADR 0106). The studio keeps their projects.

export const team = sqliteTable(
  "team",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** In the team without a row in `team_member`. Its projects use their storage. */
    ownerId: person("owner_id"),
    /** Who the owner asked to take the team over, until they answer. */
    handTo: text("hand_to").references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("team_owner_idx").on(t.ownerId), index("team_hand_to_idx").on(t.handTo)],
);

const teamOf = () =>
  text("team_id")
    .notNull()
    .references(() => team.id, { onDelete: "cascade" });

/** The owner's row, if there is one, means nothing. */
export const teamMember = sqliteTable(
  "team_member",
  {
    teamId: teamOf(),
    userId: person("user_id"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.teamId, t.userId] }),
    index("team_member_user_idx").on(t.userId),
  ],
);

/** Waits for the person's answer, then it's deleted. The daily job deletes it without one. */
export const teamInvite = sqliteTable(
  "team_invite",
  {
    teamId: teamOf(),
    userId: person("user_id"),
    invitedBy: person("invited_by"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.teamId, t.userId] }),
    index("team_invite_user_idx").on(t.userId),
    index("team_invite_created_idx").on(t.createdAt),
  ],
);

// Shared projects, by the id in their link. The studio keeps the projects (ADR 0066).

export const projectLike = sqliteTable(
  "project_like",
  {
    shareId: text("share_id").notNull(),
    userId: person("user_id"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.shareId, t.userId] }),
    index("project_like_user_idx").on(t.userId, t.createdAt),
  ],
);

/** The projects someone opened, which only they can see. A child has none. */
export const projectView = sqliteTable(
  "project_view",
  {
    userId: person("user_id"),
    shareId: text("share_id").notNull(),
    /** The last time. */
    viewedAt: at("viewed_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.shareId] }),
    index("project_view_user_idx").on(t.userId, t.viewedAt),
    index("project_view_share_idx").on(t.shareId),
    index("project_view_viewed_idx").on(t.viewedAt),
  ],
);

/** The projects at the top of someone's profile. One shows only while the profile lists the project. */
export const profilePin = sqliteTable(
  "profile_pin",
  {
    userId: person("user_id"),
    shareId: text("share_id").notNull(),
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.shareId] }),
    index("profile_pin_share_idx").on(t.shareId),
  ],
);

/** A project on Explore (ADR 0089). */
export const pick = sqliteTable("pick", {
  shareId: text("share_id").primaryKey(),
  /** `game` or `app`. */
  shelf: text("shelf").notNull(),
  /** Written by staff. */
  summary: text("summary").notNull().default(""),
  /** The big one at the top. */
  featured: integer("featured", { mode: "boolean" }).notNull().default(false),
  createdAt: at("created_at").notNull(),
});

export const comment = sqliteTable(
  "comment",
  {
    id: text("id").primaryKey(),
    shareId: text("share_id").notNull(),
    userId: person("user_id"),
    text: text("text").notNull(),
    /** `CommentState` in `lib/comments/comments.ts`: only `shown` ones reach other people (ADR 0090). */
    state: text("state").notNull(),
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    index("comment_share_idx").on(t.shareId, t.createdAt),
    index("comment_user_idx").on(t.userId, t.createdAt),
  ],
);

export const commentReport = sqliteTable(
  "comment_report",
  {
    commentId: text("comment_id")
      .notNull()
      .references(() => comment.id, { onDelete: "cascade" }),
    userId: person("user_id"),
    /** `ReportReason` in @sprocket/course. */
    reason: text("reason").notNull(),
    createdAt: at("created_at").notNull(),
    resolvedAt: at("resolved_at"),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.userId] })],
);

/** One open report from each person. It's deleted when staff dismiss it, and it never hides the profile. */
export const profileReport = sqliteTable(
  "profile_report",
  {
    /** Whose profile it is. */
    userId: person("user_id"),
    reporterId: person("reporter_id"),
    /** `ReportReason` in @sprocket/course. */
    reason: text("reason").notNull(),
    /** What the profile said then, because its owner can change it. */
    username: text("username").notNull(),
    name: text("name").notNull().default(""),
    bio: text("bio").notNull().default(""),
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.reporterId] }),
    index("profile_report_reporter_idx").on(t.reporterId),
  ],
);

/** News, written by staff on the site (ADR 0104). */
export const post = sqliteTable(
  "post",
  {
    id: text("id").primaryKey(),
    /** The address. It never changes after the post is first published. */
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    /** Markdown. */
    body: text("body").notNull(),
    /** Who created it. Only staff see it. */
    authorId: text("author_id").references(() => user.id, { onDelete: "set null" }),
    /** Only published posts reach anyone but staff. */
    published: integer("published", { mode: "boolean" }).notNull().default(false),
    /** The first time it was published, which stays when it's unpublished. */
    publishedAt: at("published_at"),
    /** Goes up with every change, so a save from an older copy is refused. */
    version: integer("version").notNull().default(1),
    ...timestamps,
  },
  (t) => [index("post_published_idx").on(t.published, t.publishedAt)],
);

// Organizations (ADR 0049): Better Auth's organization and SSO plugins.
export const organization = sqliteTable("organization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  metadata: text("metadata"),
  plan: text("plan").notNull().default("organization"),
  /** `OrgStatus`: members get its plan and sign in with it only once it's approved. */
  status: text("status").notNull().default("pending"),
  /** The organization's email domain, for single sign-on. */
  domain: text("domain"),
  seats: integer("seats").notNull().default(0),
  /** Members may appear offline to its admins (ADR 0088). */
  offlineAllowed: integer("offline_allowed", { mode: "boolean" }).notNull().default(true),
  /** `Leaving`: whether an account it made can become a personal one (ADR 0109). */
  leaving: text("leaving").notNull().default("allowed"),
  /** `Approvers`: who sees and answers requests for that. */
  leavingBy: text("leaving_by").notNull().default("admins"),
  /** Members may make teams of their own, with people of the organization. */
  memberTeams: integer("member_teams", { mode: "boolean" }).notNull().default(false),
  /** Everyone in it may turn on signing in with a username. */
  usernameSignIn: integer("username_sign_in", { mode: "boolean" }).notNull().default(true),
  /** Its people may switch between accounts. Only elevated staff change it. */
  switching: integer("switching", { mode: "boolean" }).notNull().default(false),
  /** Sprocket Team, which staff are in. Only `staffAccess.ts` sets it, because anyone can ask for its name. */
  staffTeam: integer("staff_team", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

/**
 * An account that an organization manages, or did until lately (ADR 0109). One without a row is
 * personal. `lib/organizations/managed.ts` says which state a row is in.
 */
export const managedAccount = sqliteTable(
  "managed_account",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Null after the organization is deleted. */
    organizationId: text("organization_id").references(() => organization.id, {
      onDelete: "set null",
    }),
    organizationName: text("organization_name").notNull(),
    /** `organization` when it made the account, and `personal` when the account was someone's own before. */
    origin: text("origin").notNull(),
    /** What someone with an account of their own agreed to, and when. */
    noticeVersion: text("notice_version"),
    agreedAt: at("agreed_at"),
    createdAt: at("created_at").notNull(),
    /** The day their time ends, if an admin set one. */
    endsAt: at("ends_at"),
    endMailedAt: at("end_mailed_at"),
    /** When their time ended. They aren't a member after this. */
    leftAt: at("left_at"),
    /** The end of the grace period. The account is deleted then, unless it's personal. */
    deleteAt: at("delete_at"),
    /** The organization's `leaving` when they left. */
    policy: text("policy"),
    /** They keep its courses until `deleteAt`. */
    courses: integer("courses", { mode: "boolean" }).notNull().default(false),
    /** When it became personal. */
    personalAt: at("personal_at"),
    /** How many of the emails about leaving were sent, and when the last one was. */
    mailed: integer("mailed").notNull().default(0),
    mailedAt: at("mailed_at"),
    /** `asked`, `approved`, or `refused`. */
    request: text("request"),
    requestedAt: at("requested_at"),
    answeredBy: text("answered_by").references(() => user.id, { onDelete: "set null" }),
    /** Verified. For after they leave, and the organization never sees it. */
    personalEmail: text("personal_email"),
    /** `adult`, or `under18` with the month they turn 18. The first answer stays. */
    ageAnswer: text("age_answer"),
    adultFrom: text("adult_from"),
    /** The studio hides what they shared. */
    sharesPaused: integer("shares_paused", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    index("managed_account_organization_idx").on(t.organizationId),
    index("managed_account_ends_idx").on(t.endsAt),
    index("managed_account_delete_idx").on(t.deleteAt),
    index("managed_account_personal_email_idx").on(t.personalEmail),
  ],
);

/** A domain that an organization shows is its own, with a DNS record. One with single sign-on is in `sso_provider`. */
export const orgDomain = sqliteTable(
  "org_domain",
  {
    organizationId: text("organization_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    domain: text("domain").notNull(),
    token: text("token").notNull(),
    verifiedAt: at("verified_at"),
  },
  (t) => [index("org_domain_domain_idx").on(t.domain)],
);

/** A team that belongs to an organization, not to a person (ADR 0109). Its ID is never one in `team`. */
export const orgTeam = sqliteTable(
  "org_team",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Who made it. A member who did can change it while they're in it. */
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    /** Made by a member, so its people come by invitation and can leave. */
    byMember: integer("by_member", { mode: "boolean" }).notNull().default(false),
    ...timestamps,
  },
  (t) => [index("org_team_organization_idx").on(t.organizationId)],
);

export const orgTeamMember = sqliteTable(
  "org_team_member",
  {
    teamId: text("team_id")
      .notNull()
      .references(() => orgTeam.id, { onDelete: "cascade" }),
    userId: person("user_id"),
    /** Null for an invitation without an answer. */
    joinedAt: at("joined_at"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.teamId, t.userId] }),
    index("org_team_member_user_idx").on(t.userId),
  ],
);

export const member = sqliteTable("member", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("member"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const invitation = sqliteTable("invitation", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role"),
  status: text("status").notNull().default("pending"),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  inviterId: text("inviter_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const ssoProvider = sqliteTable("sso_provider", {
  id: text("id").primaryKey(),
  issuer: text("issuer").notNull(),
  oidcConfig: text("oidc_config"),
  samlConfig: text("saml_config"),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  providerId: text("provider_id").notNull().unique(),
  organizationId: text("organization_id").references(() => organization.id, {
    onDelete: "cascade",
  }),
  domain: text("domain").notNull(),
  domainVerified: integer("domain_verified", { mode: "boolean" }),
});

// Two-factor authentication and passkeys (ADR 0034): Better Auth's two-factor and passkey plugins.
export const twoFactor = sqliteTable(
  "two_factor",
  {
    id: text("id").primaryKey(),
    /** Encrypted, like the backup codes. */
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** False until the first code from the authenticator app. */
    verified: integer("verified", { mode: "boolean" }).default(true),
    failedVerificationCount: integer("failed_verification_count").default(0),
    lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
  },
  (t) => [index("two_factor_user_id_idx").on(t.userId)],
);

export const passkey = sqliteTable(
  "passkey",
  {
    id: text("id").primaryKey(),
    name: text("name"),
    publicKey: text("public_key").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: integer("backed_up", { mode: "boolean" }).notNull(),
    transports: text("transports"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }),
    aaguid: text("aaguid"),
  },
  (t) => [
    index("passkey_user_id_idx").on(t.userId),
    uniqueIndex("passkey_credential_id_unique").on(t.credentialID),
  ],
);

// Sign in with Sprocket (ADR 0065): Better Auth's OAuth provider plugin. Lists and JSON are text.
export const oauthClient = sqliteTable(
  "oauth_client",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id").notNull().unique(),
    clientSecret: text("client_secret"),
    clientDiscoveryId: text("client_discovery_id"),
    disabled: integer("disabled", { mode: "boolean" }).default(false),
    skipConsent: integer("skip_consent", { mode: "boolean" }),
    enableEndSession: integer("enable_end_session", { mode: "boolean" }),
    subjectType: text("subject_type"),
    scopes: text("scopes"),
    clientCredentialsScopes: text("client_credentials_scopes"),
    /** Who made the app. */
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
    name: text("name"),
    uri: text("uri"),
    icon: text("icon"),
    contacts: text("contacts"),
    tos: text("tos"),
    policy: text("policy"),
    /** The one project whose cloud variables the app can reach. Never changes. */
    softwareId: text("software_id"),
    softwareVersion: text("software_version"),
    softwareStatement: text("software_statement"),
    redirectUris: text("redirect_uris").notNull(),
    postLogoutRedirectUris: text("post_logout_redirect_uris"),
    backchannelLogoutUri: text("backchannel_logout_uri"),
    backchannelLogoutSessionRequired: integer("backchannel_logout_session_required", {
      mode: "boolean",
    }),
    tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
    applicationType: text("application_type"),
    jwks: text("jwks"),
    jwksUri: text("jwks_uri"),
    grantTypes: text("grant_types"),
    responseTypes: text("response_types"),
    requirePKCE: integer("require_pkce", { mode: "boolean" }),
    dpopBoundAccessTokens: integer("dpop_bound_access_tokens", { mode: "boolean" }).default(false),
    referenceId: text("reference_id"),
    metadata: text("metadata"),
  },
  (t) => [
    index("oauth_client_user_id_idx").on(t.userId),
    index("oauth_client_software_id_idx").on(t.softwareId),
  ],
);

// The plugin reads these three when a request names a resource; Sprocket has none.
export const oauthResource = sqliteTable("oauth_resource", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes"),
  customClaims: text("custom_claims"),
  dpopBoundAccessTokensRequired: integer("dpop_bound_access_tokens_required", {
    mode: "boolean",
  }).default(false),
  disabled: integer("disabled", { mode: "boolean" }).default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
  policyVersion: integer("policy_version").default(1),
  metadata: text("metadata"),
});

export const oauthClientResource = sqliteTable(
  "oauth_client_resource",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    resourceId: text("resource_id")
      .notNull()
      .references(() => oauthResource.identifier, { onDelete: "cascade" }),
    metadata: text("metadata"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }),
  },
  (t) => [uniqueIndex("oauth_client_resource_pair_unique").on(t.clientId, t.resourceId)],
);

export const oauthClientAssertion = sqliteTable("oauth_client_assertion", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

export const oauthRefreshToken = sqliteTable(
  "oauth_refresh_token",
  {
    id: text("id").primaryKey(),
    /** A hash, like the access token's. */
    token: text("token").notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    revoked: integer("revoked", { mode: "timestamp_ms" }),
    rotatedAt: integer("rotated_at", { mode: "timestamp_ms" }),
    rotationReplayResponse: text("rotation_replay_response"),
    rotationReplayExpiresAt: integer("rotation_replay_expires_at", { mode: "timestamp_ms" }),
    authTime: integer("auth_time", { mode: "timestamp_ms" }),
    confirmation: text("confirmation"),
    scopes: text("scopes").notNull(),
  },
  (t) => [
    index("oauth_refresh_token_client_user_idx").on(t.clientId, t.userId),
    index("oauth_refresh_token_user_id_idx").on(t.userId),
    index("oauth_refresh_token_session_id_idx").on(t.sessionId),
    index("oauth_refresh_token_code_idx").on(t.authorizationCodeId),
  ],
);

export const oauthAccessToken = sqliteTable(
  "oauth_access_token",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    refreshId: text("refresh_id").references(() => oauthRefreshToken.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    revoked: integer("revoked", { mode: "timestamp_ms" }),
    confirmation: text("confirmation"),
    scopes: text("scopes").notNull(),
  },
  (t) => [
    index("oauth_access_token_client_user_idx").on(t.clientId, t.userId),
    index("oauth_access_token_user_id_idx").on(t.userId),
    index("oauth_access_token_session_id_idx").on(t.sessionId),
    index("oauth_access_token_refresh_id_idx").on(t.refreshId),
    index("oauth_access_token_code_idx").on(t.authorizationCodeId),
  ],
);

export const oauthConsent = sqliteTable(
  "oauth_consent",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    scopes: text("scopes").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    index("oauth_consent_client_user_idx").on(t.clientId, t.userId),
    index("oauth_consent_user_id_idx").on(t.userId),
  ],
);

/** Only for someone who asked: delete the account after this many years without use (ADR 0092). */
export const unusedAccount = sqliteTable("unused_account", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  years: integer("years").notNull(),
  /** The last day they used Sprocket, more or less. */
  usedAt: integer("used_at", { mode: "timestamp_ms" }).notNull(),
  /** When we emailed them. */
  warnedAt: integer("warned_at", { mode: "timestamp_ms" }),
});

// Text that other people would see, waiting for staff (ADR 0086).
export const textReview = sqliteTable(
  "text_review",
  {
    id: text("id").primaryKey(),
    /** `TextKind`: a bio, a shared project's name or tagline, or a comment. */
    kind: text("kind").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** What it belongs to: the shared project's id, or the account's for a bio. */
    targetId: text("target_id").notNull(),
    text: text("text").notNull(),
    /** What the check said, or that it didn't answer. */
    reason: text("reason").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    uniqueIndex("text_review_target_idx").on(t.kind, t.targetId),
    index("text_review_user_id_idx").on(t.userId),
  ],
);

// Counts for one day: checks by the model (ADR 0086), and what one person did (ADRs 0088 to 0090).
export const aiDay = sqliteTable("ai_day", {
  day: text("day").primaryKey(),
  used: integer("used").notNull(),
});

/** Extensions people ask Sprocket to host, which staff review by hand (ADR 0094). */
export const extensionSubmission = sqliteTable(
  "extension_submission",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** The extension's file. */
    url: text("url").notNull(),
    repository: text("repository").notNull(),
    /** What it does, and why it needs its permissions. Only staff read it. */
    notes: text("notes").notNull(),
    /** "waiting", "approved", or "refused". */
    status: text("status").notNull(),
    /** What staff answered. */
    answer: text("answer").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    answeredAt: integer("answered_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("extension_submission_user_idx").on(t.userId),
    index("extension_submission_status_idx").on(t.status, t.createdAt),
  ],
);
