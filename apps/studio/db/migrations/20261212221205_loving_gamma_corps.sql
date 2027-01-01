-- void:allow-destructive
-- Accounts moved to the site (ADR 0034). Rebuild the tables without their foreign keys first, so dropping `user` cascades into nothing.
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_cloud_project` (
	`user_id` text NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`size` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `project_id`)
);
--> statement-breakpoint
INSERT INTO `__new_cloud_project`("user_id", "project_id", "name", "size", "updated_at") SELECT "user_id", "project_id", "name", "size", "updated_at" FROM `cloud_project`;--> statement-breakpoint
DROP TABLE `cloud_project`;--> statement-breakpoint
ALTER TABLE `__new_cloud_project` RENAME TO `cloud_project`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE TABLE `__new_cloud_value` (
	`user_id` text NOT NULL,
	`project_id` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `project_id`, `key`)
);
--> statement-breakpoint
INSERT INTO `__new_cloud_value`("user_id", "project_id", "key", "value", "updated_at") SELECT "user_id", "project_id", "key", "value", "updated_at" FROM `cloud_value`;--> statement-breakpoint
DROP TABLE `cloud_value`;--> statement-breakpoint
ALTER TABLE `__new_cloud_value` RENAME TO `cloud_value`;--> statement-breakpoint
CREATE TABLE `__new_lesson_progress` (
	`user_id` text NOT NULL,
	`lesson_id` text NOT NULL,
	`version` text NOT NULL,
	`answers` text DEFAULT '{}' NOT NULL,
	`passed` integer DEFAULT false NOT NULL,
	`done_at` integer,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `lesson_id`)
);
--> statement-breakpoint
INSERT INTO `__new_lesson_progress`("user_id", "lesson_id", "version", "answers", "passed", "done_at", "updated_at") SELECT "user_id", "lesson_id", "version", "answers", "passed", "done_at", "updated_at" FROM `lesson_progress`;--> statement-breakpoint
DROP TABLE `lesson_progress`;--> statement-breakpoint
ALTER TABLE `__new_lesson_progress` RENAME TO `lesson_progress`;--> statement-breakpoint
DROP TABLE `account`;--> statement-breakpoint
DROP TABLE `invitation`;--> statement-breakpoint
DROP TABLE `member`;--> statement-breakpoint
DROP TABLE `organization`;--> statement-breakpoint
DROP TABLE `session`;--> statement-breakpoint
DROP TABLE `sso_provider`;--> statement-breakpoint
DROP TABLE `user`;--> statement-breakpoint
DROP TABLE `verification`;
