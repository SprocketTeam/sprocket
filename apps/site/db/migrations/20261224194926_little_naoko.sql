CREATE TABLE `extension_submission` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	`repository` text NOT NULL,
	`notes` text NOT NULL,
	`status` text NOT NULL,
	`answer` text NOT NULL,
	`created_at` integer NOT NULL,
	`answered_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `extension_submission_user_idx` ON `extension_submission` (`user_id`);--> statement-breakpoint
CREATE INDEX `extension_submission_status_idx` ON `extension_submission` (`status`,`created_at`);