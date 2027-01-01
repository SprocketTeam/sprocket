CREATE TABLE `cloud_loose` (
	`file` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `cloud_split` (
	`user_id` text PRIMARY KEY NOT NULL,
	`team_percent` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `cloud_trash` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`size` integer NOT NULL,
	`made_at` integer,
	`uploaded_at` integer,
	`uploads` integer DEFAULT 1 NOT NULL,
	`updated_at` integer NOT NULL,
	`owner_id` text,
	`added_by` text,
	`file` text NOT NULL,
	`deleted_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `cloud_trash_user` ON `cloud_trash` (`user_id`);--> statement-breakpoint
CREATE INDEX `cloud_trash_owner` ON `cloud_trash` (`owner_id`);--> statement-breakpoint
CREATE INDEX `cloud_trash_deleted` ON `cloud_trash` (`deleted_at`);--> statement-breakpoint
ALTER TABLE `cloud_project` ADD `owner_id` text;--> statement-breakpoint
ALTER TABLE `cloud_project` ADD `added_by` text;--> statement-breakpoint
ALTER TABLE `cloud_project` ADD `file` text;--> statement-breakpoint
ALTER TABLE `cloud_project` ADD `save` text;--> statement-breakpoint
CREATE INDEX `cloud_project_owner` ON `cloud_project` (`owner_id`);--> statement-breakpoint
CREATE INDEX `cloud_project_project` ON `cloud_project` (`project_id`);--> statement-breakpoint
ALTER TABLE `shared_project` ADD `team_id` text;--> statement-breakpoint
CREATE INDEX `shared_project_team` ON `shared_project` (`team_id`);