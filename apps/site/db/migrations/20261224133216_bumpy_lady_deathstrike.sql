CREATE TABLE `ban` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`username` text NOT NULL,
	`kind` text NOT NULL,
	`reason` text NOT NULL,
	`created_at` integer NOT NULL,
	`until` integer,
	`lifted_at` integer
);
--> statement-breakpoint
CREATE INDEX `ban_user_idx` ON `ban` (`user_id`);--> statement-breakpoint
CREATE TABLE `banned_identity` (
	`id` text PRIMARY KEY NOT NULL,
	`ban_id` text NOT NULL,
	`hash` text NOT NULL,
	FOREIGN KEY (`ban_id`) REFERENCES `ban`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `banned_identity_hash_idx` ON `banned_identity` (`hash`);--> statement-breakpoint
CREATE TABLE `mail_day` (
	`day` text PRIMARY KEY NOT NULL,
	`sent` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `waitlist` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`created_at` integer NOT NULL,
	`invited_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `waitlist_email_unique` ON `waitlist` (`email`);