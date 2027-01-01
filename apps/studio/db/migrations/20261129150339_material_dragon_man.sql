CREATE TABLE `lesson` (
	`id` text PRIMARY KEY NOT NULL,
	`course` text NOT NULL,
	`position` integer NOT NULL,
	`title` text NOT NULL,
	`summary` text,
	`group_name` text,
	`version` text NOT NULL,
	`published` integer DEFAULT true NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `lesson_progress` (
	`user_id` text NOT NULL,
	`lesson_id` text NOT NULL,
	`version` text NOT NULL,
	`answers` text DEFAULT '{}' NOT NULL,
	`passed` integer DEFAULT false NOT NULL,
	`done_at` integer,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `lesson_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `lesson_version` (
	`lesson_id` text NOT NULL,
	`version` text NOT NULL,
	`content` text NOT NULL,
	`key` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`lesson_id`, `version`)
);
--> statement-breakpoint
CREATE TABLE `rate_limit` (
	`key` text PRIMARY KEY NOT NULL,
	`window` integer NOT NULL,
	`count` integer NOT NULL
);
