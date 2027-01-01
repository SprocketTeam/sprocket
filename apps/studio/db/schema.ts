import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "void/schema-d1";

// Academy's course (ADR 0036), published from the private lessons repository. Lessons never ship in the code.
export const lesson = sqliteTable("lesson", {
  id: text("id").primaryKey(),
  /** A course's id in the outline, like `games`. */
  course: text("course").notNull(),
  position: integer("position").notNull(),
  title: text("title").notNull(),
  summary: text("summary"),
  group: text("group_name"),
  version: text("version").notNull(),
  published: integer("published", { mode: "boolean" }).notNull().default(true),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

// Every version stays, so a learner mid-lesson keeps the one they started.
export const lessonVersion = sqliteTable(
  "lesson_version",
  {
    lessonId: text("lesson_id").notNull(),
    version: text("version").notNull(),
    /** What learners get: `servedLesson` in @sprocket/course. */
    content: text("content").notNull(),
    /** Checks, answers and the solution (`LessonKey`). Never leaves the server. */
    key: text("key").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.lessonId, t.version] })],
);

export const lessonProgress = sqliteTable(
  "lesson_progress",
  {
    /** The account's id on the site (ADR 0034). */
    userId: text("user_id").notNull(),
    lessonId: text("lesson_id").notNull(),
    version: text("version").notNull(),
    /** Each question's last choice, by step index. */
    answers: text("answers").notNull().default("{}"),
    /** How many wrong choices each question got, by step index. */
    wrong: text("wrong").notNull().default("{}"),
    /** Every check passed on the server's last full run. */
    passed: integer("passed", { mode: "boolean" }).notNull().default(false),
    /** When they first opened it. Null for one from before this was kept. */
    startedAt: integer("started_at", { mode: "timestamp_ms" }),
    /** Times they ran every check. */
    checks: integer("checks").notNull().default(0),
    doneAt: integer("done_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonId] })],
);

// Someone's project in a lesson (ADR 0118). In the database and not in storage, because it's a few
// kilobytes and saves often.
export const lessonProject = sqliteTable(
  "lesson_project",
  {
    /** The account's id on the site (ADR 0034). */
    userId: text("user_id").notNull(),
    lessonId: text("lesson_id").notNull(),
    /** The lesson's version when it was last saved. */
    version: text("version").notNull(),
    /** Bytes of its file. */
    size: integer("size").notNull(),
    /** Names the last save, so trying again after a lost answer isn't taken for another device's. */
    save: text("save").notNull(),
    /** Also the version of the project: a save has to name the one it was made from. */
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    /** The `.sprocket` file in base64. Last, so a sum of the sizes never reads it. */
    file: text("file").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonId] })],
);

export const rateLimit = sqliteTable("rate_limit", {
  key: text("key").primaryKey(),
  window: integer("window").notNull(),
  count: integer("count").notNull(),
});

// A running app's cloud variables, per person and project: the value as JSON (ADR 0043).
export const cloudValue = sqliteTable(
  "cloud_value",
  {
    /** The account's id on the site (ADR 0034). */
    userId: text("user_id").notNull(),
    projectId: text("project_id").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.projectId, t.key] })],
);

const cloudFile = {
  /** Whose space it's in: an account's id on the site (ADR 0034), or a team's (ADR 0106). */
  userId: text("user_id").notNull(),
  projectId: text("project_id").notNull(),
  name: text("name").notNull(),
  size: integer("size").notNull(),
  /** When the project was made, as its file says. Null when it doesn't. */
  madeAt: integer("made_at", { mode: "timestamp_ms" }),
  /** The first upload. Null for one from before this was kept. */
  uploadedAt: integer("uploaded_at", { mode: "timestamp_ms" }),
  uploads: integer("uploads").notNull().default(1),
  /** Also the version: a save has to name the one it was made from. */
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  /** Only in a team: the team's owner, whose storage it uses. */
  ownerId: text("owner_id"),
  /** Only in a team: who put it there. Null after their account is deleted. */
  addedBy: text("added_by"),
  /** `app` or `game`, as its file says. Null for one from before this was kept (ADR 0116). */
  type: text("type"),
};

// A project published to Sprocket Cloud: its `.sprocket` file is in storage.
export const cloudProject = sqliteTable(
  "cloud_project",
  {
    ...cloudFile,
    /** Its file's key. Each save writes a new file. Null for one from before this was kept (`fileOf`). */
    file: text("file"),
    /** Names the last save, so trying again after a lost answer isn't taken for someone else's. */
    save: text("save"),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.projectId] }),
    index("cloud_project_owner").on(t.ownerId),
    index("cloud_project_project").on(t.projectId),
  ],
);

// A deleted project, until the daily job deletes it for good (ADR 0107). It still counts toward storage.
export const cloudTrash = sqliteTable(
  "cloud_trash",
  {
    /** Its own, because someone can delete a project, upload it again, and delete it again. */
    id: text("id").primaryKey(),
    ...cloudFile,
    file: text("file").notNull(),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    index("cloud_trash_user").on(t.userId),
    index("cloud_trash_owner").on(t.ownerId),
    index("cloud_trash_deleted").on(t.deletedAt),
  ],
);

/** Files that a save writes or replaces. One that is still here later and that nothing uses is deleted. */
export const cloudLoose = sqliteTable("cloud_loose", {
  file: text("file").primaryKey(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

/** Part of someone's storage that only one of their teams can use. It can't use more than that. */
export const teamReserve = sqliteTable(
  "team_reserve",
  {
    teamId: text("team_id").primaryKey(),
    /** The team's owner, whose storage it is. */
    ownerId: text("owner_id").notNull(),
    bytes: integer("bytes").notNull(),
  },
  (t) => [index("team_reserve_owner").on(t.ownerId)],
);

/** From before each team had a reserve. Nothing reads it. */
export const cloudSplit = sqliteTable("cloud_split", {
  /** The account's id on the site (ADR 0034). */
  userId: text("user_id").primaryKey(),
  teamPercent: integer("team_percent").notNull(),
});

// A project shared by link (ADR 0066): a copy from when it was shared, in storage under the owner's id.
export const sharedProject = sqliteTable(
  "shared_project",
  {
    /** The link's own id, random, so a link can't be guessed. */
    id: text("id").primaryKey(),
    /** The account's id on the site (ADR 0034). */
    userId: text("user_id").notNull(),
    projectId: text("project_id").notNull(),
    name: text("name").notNull(),
    /** Shown to visitors. Never the owner's name or email. */
    username: text("username").notNull(),
    size: integer("size").notNull(),
    /** Goes up each time the owner updates what's shared. */
    version: integer("version").notNull().default(1),
    /** What visitors may do besides play (`ShareAccess`, ADR 0075). */
    blocks: integer("blocks", { mode: "boolean" }).notNull().default(true),
    copies: integer("copies", { mode: "boolean" }).notNull().default(true),
    embeds: integer("embeds", { mode: "boolean" }).notNull().default(true),
    /** Who can open it (`ShareAudience`, ADR 0102). */
    audience: text("audience").notNull().default("link"),
    /** Shown on the owner's profile while it's public (ADR 0077). */
    listed: integer("listed", { mode: "boolean" }).notNull().default(false),
    /** When the project was made, its template, and the shared project it's a copy of, as its file says. */
    madeAt: integer("made_at", { mode: "timestamp_ms" }),
    template: text("template"),
    remixOf: text("remix_of"),
    /** Times someone made a copy, once a day for each visitor. */
    copied: integer("copied").notNull().default(0),
    /** When it was first shared. */
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    /** Set when Sprocket took it down. The row stays, so the owner sees why and can't share it again. */
    removedAt: integer("removed_at", { mode: "timestamp_ms" }),
    removedReason: text("removed_reason"),
    /** Times someone opened it to play, once a day for each visitor. Reports weigh with it too (ADR 0085). */
    views: integer("views").notNull().default(0),
    /** Set when reports hid it until staff look (ADR 0085). */
    hiddenAt: integer("hidden_at", { mode: "timestamp_ms" }),
    /** When staff last got an email about its reports. */
    alertedAt: integer("alerted_at", { mode: "timestamp_ms" }),
    /** A name that waits for staff (ADR 0086). Visitors get `name` until then. */
    pendingName: text("pending_name"),
    /** What its owner says about it, under the project on its page. */
    tagline: text("tagline").notNull().default(""),
    /** A tagline that waits for staff, or empty after they refused it, like `pendingName`. */
    pendingTagline: text("pending_tagline"),
    /** `License` in @sprocket/course: what people may do with the project (ADR 0120). */
    license: text("license").notNull().default("reserved"),
    /** Whether the owner lets people comment. The site keeps the comments (ADR 0090). */
    comments: integer("comments", { mode: "boolean" }).notNull().default(true),
    /** The team whose project it is, so deleting it there ends the link too (ADR 0106). */
    teamId: text("team_id"),
  },
  (t) => [
    uniqueIndex("shared_project_owner").on(t.userId, t.projectId),
    index("shared_project_team").on(t.teamId),
  ],
);

/** Views of a shared project on one day, and nothing about who they were (ADR 0116). */
export const shareDay = sqliteTable(
  "share_day",
  {
    shareId: text("share_id").notNull(),
    /** In UTC, as its number since 1970 (`dayOf`). */
    day: integer("day").notNull(),
    views: integer("views").notNull(),
  },
  (t) => [primaryKey({ columns: [t.shareId, t.day] }), index("share_day_day").on(t.day)],
);

// The numbers of public projects (ADR 0102): 1 is the first one ever. A number is never used again.
export const publicProject = sqliteTable("public_project", {
  number: integer("number").primaryKey({ autoIncrement: true }),
  /** When it was first public. Null for one from before this was kept. */
  publishedAt: integer("published_at", { mode: "timestamp_ms" }),
  shareId: text("share_id").notNull().unique(),
});

// Someone who can't share for now, or at all (ADR 0081). What they shared is hidden until it ends.
export const sharingBan = sqliteTable("sharing_ban", {
  /** The account's id on the site (ADR 0034). */
  userId: text("user_id").primaryKey(),
  /** Null when it doesn't end by itself. */
  until: integer("until", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

/** Someone that only their organization can see for now, so what they shared is hidden (ADR 0109). */
export const sharingPause = sqliteTable("sharing_pause", {
  /** The account's id on the site (ADR 0034). */
  userId: text("user_id").primaryKey(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

// Someone's report of a shared project. It keeps nothing about who sent it.
/** A room that anyone can join from a shared project's page (ADR 0091). The rooms server keeps it fresh. */
export const publicRoom = sqliteTable(
  "public_room",
  {
    code: text("code").primaryKey(),
    shareId: text("share_id").notNull(),
    players: integer("players").notNull(),
    capacity: integer("capacity").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** One that stops answering leaves the list by itself. */
    seenAt: integer("seen_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("public_room_share").on(t.shareId, t.seenAt)],
);

export const shareReport = sqliteTable(
  "share_report",
  {
    id: text("id").primaryKey(),
    shareId: text("share_id").notNull(),
    version: integer("version").notNull(),
    reason: text("reason").notNull(),
    details: text("details").notNull().default(""),
    /** The account that sent it, when it was signed in. Only staff see it. */
    reporterId: text("reporter_id"),
    /** Whether the version it's about is kept for staff until they look (`reportedKey`). */
    kept: integer("kept", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("share_report_share").on(t.shareId)],
);

/** How big the settings file of an account is, for `fitsBudget`. The file itself is in the storage. */
export const syncedSettings = sqliteTable("synced_settings", {
  /** The account's id on the site (ADR 0034). */
  userId: text("user_id").primaryKey(),
  size: integer("size").notNull(),
});

// Someone's GitHub connection for Source Control (ADR 0064). The tokens are encrypted (`src/github/seal.ts`).
export const githubConnection = sqliteTable("github_connection", {
  /** The account's id on the site (ADR 0034). */
  userId: text("user_id").primaryKey(),
  login: text("login").notNull(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token"),
  /** Milliseconds; null when the token doesn't expire. */
  accessExpiresAt: integer("access_expires_at"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});
