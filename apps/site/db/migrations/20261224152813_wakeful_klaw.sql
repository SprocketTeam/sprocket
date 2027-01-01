CREATE TABLE `ai_day` (
	`day` text PRIMARY KEY NOT NULL,
	`used` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `text_review` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`user_id` text NOT NULL,
	`target_id` text NOT NULL,
	`text` text NOT NULL,
	`reason` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `text_review_target_idx` ON `text_review` (`kind`,`target_id`);--> statement-breakpoint
CREATE INDEX `text_review_user_id_idx` ON `text_review` (`user_id`);