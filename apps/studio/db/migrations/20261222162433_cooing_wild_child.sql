CREATE TABLE `share_report` (
	`id` text PRIMARY KEY NOT NULL,
	`share_id` text NOT NULL,
	`version` integer NOT NULL,
	`reason` text NOT NULL,
	`details` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`resolved_at` integer
);
--> statement-breakpoint
CREATE INDEX `share_report_share` ON `share_report` (`share_id`);--> statement-breakpoint
CREATE TABLE `shared_project` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`username` text NOT NULL,
	`size` integer NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`removed_at` integer,
	`removed_reason` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shared_project_owner` ON `shared_project` (`user_id`,`project_id`);