CREATE TABLE `child_request` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password` text NOT NULL,
	`email` text NOT NULL,
	`adult_from` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `child_request_username_unique` ON `child_request` (`username`);--> statement-breakpoint
CREATE UNIQUE INDEX `child_request_token_hash_unique` ON `child_request` (`token_hash`);--> statement-breakpoint
CREATE TABLE `guardian` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`email` text NOT NULL,
	`token_hash` text NOT NULL,
	`notice_version` text NOT NULL,
	`agreed_at` integer NOT NULL,
	`wrong_passwords` integer DEFAULT 0 NOT NULL,
	`locked_until` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `guardian_user_id_unique` ON `guardian` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `guardian_token_hash_unique` ON `guardian` (`token_hash`);--> statement-breakpoint
CREATE INDEX `guardian_email_idx` ON `guardian` (`email`);